import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ethers } from 'ethers';
import {
  Truck,
  ShieldCheck,
  AlertCircle,
  Star,
  MapPin,
  Clock,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import DisputeResolutionPanel from '../components/DisputeResolutionPanel';
import { useAuth } from '../context/AuthContext';
import { orderAPI, paymentAPI, shipmentAPI, ratingAPI } from '../services/api';
import { lockEscrow, confirmDeliveryOnChain, releaseEscrow, raiseDisputeOnChain } from '../utils/escrow';

const statusColor = (status) => {
  if (['Completed', 'Payment Released', 'Delivery Confirmed'].includes(status)) return 'bg-green-100 text-green-800';
  if (['Cancelled', 'Disputed', 'Refunded'].includes(status)) return 'bg-red-100 text-red-800';
  if (['Payment Locked', 'Confirmed', 'Shipped', 'In Transit', 'Delivered'].includes(status)) return 'bg-blue-100 text-blue-800';
  return 'bg-gray-100 text-gray-800';
};

const OrderDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [order, setOrder] = useState(null);
  const [payment, setPayment] = useState(null);
  const [shipment, setShipment] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  // forms
  const [amountEth, setAmountEth] = useState('0.001');
  const [issueNotes, setIssueNotes] = useState('');
  const [shipForm, setShipForm] = useState({ vehicleNumber: '', driverName: '', contactNumber: '', trackingReference: '' });
  const [gps, setGps] = useState({ latitude: '', longitude: '', location: '' });
  const [rating, setRating] = useState({ score: 5, comment: '' });

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await orderAPI.getOrderById(id);
      if (!response?.success) throw new Error(response?.message || 'Order not found');
      setOrder(response.data);

      try {
        const payRes = await paymentAPI.getByOrder(response.data._id);
        setPayment(payRes.data || null);
      } catch (e) {
        setPayment(null);
      }

      try {
        const shipRes = await shipmentAPI.getByOrder(response.data._id);
        setShipment(shipRes.data || null);
      } catch (e) {
        setShipment(null);
      }
    } catch (loadError) {
      setError(loadError?.message || 'Failed to load order');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const run = async (label, fn) => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setStatus(label);
      await fn();
      await load();
      setStatus('Done.');
    } catch (runError) {
      setError(String(runError?.message || runError?.reason || runError));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-gray-50 py-6 px-4"><div className="max-w-4xl mx-auto"><Card>Loading order...</Card></div></div>;
  }
  if (error && !order) {
    return (
      <div className="min-h-screen bg-gray-50 py-6 px-4">
        <div className="max-w-4xl mx-auto"><Card><p className="text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</p></Card></div>
      </div>
    );
  }

  const isBuyer = String(order.buyer?._id) === String(user?.id);
  const isSeller = String(order.seller?._id) === String(user?.id);
  const isAdmin = user?.role === 'Admin';
  const isCarrier = shipment?.carrier && String(shipment.carrier?._id || shipment.carrier) === String(user?.id);
  const escrowContract = payment?.contractAddress || order.escrow?.contractAddress;

  const payWithEscrow = () =>
    run('Locking escrow...', async () => {
      const amountWei = ethers.parseEther(String(amountEth || '0')).toString();
      const initRes = await paymentAPI.initiate(order._id, { amountWei });
      if (!initRes?.success) throw new Error(initRes?.message);
      const { txHash } = await lockEscrow({
        contractAddress: initRes.data.contractAddress,
        escrowOrderId: initRes.data.escrowOrderId,
        sellerWallet: initRes.data.sellerWallet,
        amountWei: initRes.data.amountWei || amountWei,
      });
      const lockRes = await paymentAPI.lock(order._id, { txHash, amountWei });
      if (!lockRes?.success) throw new Error(lockRes?.message);
    });

  const confirmReceipt = (receivedOk) =>
    run(receivedOk ? 'Confirming delivery...' : 'Raising dispute...', async () => {
      const escrowOrderId = order.escrow?.escrowOrderId || order.orderId;

      if (receivedOk) {
        if (order.escrow?.txHash && escrowContract) {
          await confirmDeliveryOnChain({ contractAddress: escrowContract, escrowOrderId });
        }
        const res = await orderAPI.confirmDelivery(order._id, { receivedOk: true, notes: issueNotes });
        if (!res?.success) throw new Error(res?.message);
        return;
      }

      // Report an issue: the escrow must be locked and the buyer must sign the
      // on-chain dispute before the backend will accept the report.
      if (!issueNotes.trim()) {
        throw new Error('Please describe the issue before reporting it.');
      }
      if (!order.escrow?.txHash) {
        throw new Error('Only orders paid into escrow can be disputed.');
      }
      if (!escrowContract) {
        throw new Error('Escrow contract address is not configured.');
      }
      const { txHash } = await raiseDisputeOnChain({ contractAddress: escrowContract, escrowOrderId, reason: issueNotes.trim() });
      const res = await orderAPI.confirmDelivery(order._id, { receivedOk: false, notes: issueNotes, disputeTxHash: txHash });
      if (!res?.success) throw new Error(res?.message);
    });

  const releasePayment = () =>
    run('Releasing escrow...', async () => {
      const { txHash } = await releaseEscrow({ contractAddress: escrowContract, escrowOrderId: order.orderId });
      const res = await paymentAPI.release(order._id, { txHash });
      if (!res?.success) throw new Error(res?.message);
    });

  const createShipment = (e) => {
    e.preventDefault();
    run('Creating shipment...', async () => {
      const res = await shipmentAPI.createShipment(order._id, shipForm);
      if (!res?.success) throw new Error(res?.message);
    });
  };

  const updateShipmentStatus = (newStatus) =>
    run('Updating shipment...', async () => {
      const res = await shipmentAPI.updateStatus(shipment._id, { status: newStatus });
      if (!res?.success) throw new Error(res?.message);
    });

  const addTracking = (e) => {
    e.preventDefault();
    run('Recording location...', async () => {
      const res = await shipmentAPI.addTracking(shipment._id, gps);
      if (!res?.success) throw new Error(res?.message);
    });
  };

  const submitRating = (e) => {
    e.preventDefault();
    run('Submitting rating...', async () => {
      const res = await ratingAPI.createRating({ orderId: order._id, score: rating.score, comment: rating.comment });
      if (!res?.success) throw new Error(res?.message);
    });
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-4xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{order.productName || order.product?.name}</h1>
              <p className="text-xs font-mono text-gray-500 mt-1">{order.orderId}</p>
            </div>
            <span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(order.status)}`}>{order.status}</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm mt-4">
            <div><p className="text-gray-500">Quantity</p><p className="font-semibold">{order.quantity} {order.unit}</p></div>
            <div><p className="text-gray-500">Unit Price</p><p className="font-semibold">INR {order.unitPrice}</p></div>
            <div><p className="text-gray-500">Total</p><p className="font-semibold">INR {order.totalAmount}</p></div>
            <div><p className="text-gray-500">Buyer</p><p className="font-semibold">{order.buyer?.name}</p></div>
            <div><p className="text-gray-500">Seller</p><p className="font-semibold">{order.seller?.name}</p></div>
            <div className="col-span-2"><p className="text-gray-500">Ship to</p><p className="font-semibold">{order.shippingAddress?.line1}, {order.shippingAddress?.city}, {order.shippingAddress?.state} - {order.shippingAddress?.pincode}</p></div>
          </div>
        </Card>

        {order.escrow?.txHash && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-600" /> Escrow</h2>
            <p className="text-sm text-gray-700 break-all"><span className="font-semibold">Lock tx:</span> {order.escrow.txHash}</p>
            {order.dispute?.disputeTxHash && <p className="text-sm text-gray-700 break-all mt-1"><span className="font-semibold">Dispute tx:</span> {order.dispute.disputeTxHash}</p>}
            {order.escrow.releaseTxHash && <p className="text-sm text-gray-700 break-all mt-1"><span className="font-semibold">Release tx:</span> {order.escrow.releaseTxHash}</p>}
            {order.escrow.refundTxHash && <p className="text-sm text-gray-700 break-all mt-1"><span className="font-semibold">Refund tx:</span> {order.escrow.refundTxHash}</p>}
            {payment && <p className="text-sm text-gray-700 mt-1"><span className="font-semibold">Payment status:</span> {payment.status}</p>}
          </Card>
        )}

        {(order.dispute?.isOpen || order.dispute?.resolution) && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-center gap-2">
              <AlertCircle className={`w-5 h-5 ${order.dispute?.isOpen ? 'text-red-600' : 'text-emerald-600'}`} /> Dispute
            </h2>
            <p className="text-sm text-gray-700"><span className="font-semibold">Reason:</span> {order.dispute?.reason || 'â€”'}</p>
            {order.dispute?.evidence && <p className="text-sm text-gray-700 break-all mt-1"><span className="font-semibold">Evidence:</span> {order.dispute.evidence}</p>}
            {order.dispute?.raisedAt && <p className="text-xs text-gray-500 mt-1">Raised: {new Date(order.dispute.raisedAt).toLocaleString()}</p>}
            {order.dispute?.isOpen && <p className="text-sm text-red-700 mt-2">Awaiting administrator resolution. Escrow release is blocked.</p>}
            {!order.dispute?.isOpen && order.dispute?.resolution && (
              <div className="mt-2">
                <p className="text-sm text-gray-800"><span className="font-semibold">Resolution:</span> {order.dispute.resolution === 'ReleasedToSeller' ? 'Released to seller' : 'Refunded to buyer'}</p>
                {order.dispute.resolvedAt && <p className="text-xs text-gray-500">Resolved: {new Date(order.dispute.resolvedAt).toLocaleString()}</p>}
                {order.dispute.resolutionNotes && <p className="text-sm text-gray-700 mt-1"><span className="font-semibold">Notes:</span> {order.dispute.resolutionNotes}</p>}
                {order.dispute.resolutionTxHash && <p className="text-sm text-gray-700 break-all mt-1"><span className="font-semibold">Resolution tx:</span> {order.dispute.resolutionTxHash}</p>}
              </div>
            )}
          </Card>
        )}

        {isAdmin && order.status === 'Disputed' && (
          <DisputeResolutionPanel order={order} onResolved={load} />
        )}

        {shipment && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-center gap-2"><Truck className="w-5 h-5 text-blue-600" /> Shipment Tracking</h2>
            <p className="text-sm text-gray-700">Status: <span className="font-semibold">{shipment.status}</span></p>
            {shipment.carrierName && <p className="text-sm text-gray-700">Transporter: {shipment.carrierName} {shipment.vehicleNumber ? `Â· ${shipment.vehicleNumber}` : ''}</p>}
            {shipment.trackingReference && <p className="text-sm text-gray-700">Tracking ref: {shipment.trackingReference}</p>}

            <div className="mt-3 space-y-2">
              {shipment.timeline?.map((t, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <Clock className="w-4 h-4 text-gray-400 mt-0.5" />
                  <div>
                    <p className="font-semibold text-gray-800">{t.status}</p>
                    <p className="text-gray-600">{t.message}</p>
                    <p className="text-xs text-gray-400">{t.timestamp ? new Date(t.timestamp).toLocaleString() : ''}</p>
                  </div>
                </div>
              ))}
            </div>

            {shipment.gpsTracking?.length > 0 && (
              <p className="text-sm text-gray-700 mt-3 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-gray-500" />
                Last location: {Number(shipment.gpsTracking.at(-1).latitude).toFixed(5)}, {Number(shipment.gpsTracking.at(-1).longitude).toFixed(5)}
              </p>
            )}
          </Card>
        )}

        {/* Buyer actions */}
        {isBuyer && order.status === 'Pending' && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Complete Payment</h2>
            <div className="flex items-center gap-2">
              <input type="number" step="0.0001" min="0.0001" value={amountEth} onChange={(e) => setAmountEth(e.target.value)} className="w-40 px-3 py-2 border border-gray-300 rounded-lg" />
              <span className="text-sm text-gray-600">ETH (test)</span>
              <Button variant="primary" onClick={payWithEscrow} disabled={busy}>Pay into Escrow</Button>
            </div>
          </Card>
        )}

        {isBuyer && ['In Transit', 'Delivered'].includes(order.status) && !order.delivery?.confirmedAt && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Confirm Delivery</h2>
            <textarea value={issueNotes} onChange={(e) => setIssueNotes(e.target.value)} placeholder="Notes, or required reason if reporting an issue" className="w-full px-3 py-2 border border-gray-300 rounded-lg mb-2" rows={2} />
            <div className="flex flex-wrap gap-2">
              <Button variant="success" onClick={() => confirmReceipt(true)} disabled={busy}>Confirm Received</Button>
              {order.escrow?.txHash && (
                <Button variant="danger" onClick={() => confirmReceipt(false)} disabled={busy}>Report Issue</Button>
              )}
            </div>
            {order.escrow?.txHash && (
              <p className="text-xs text-gray-500 mt-2">
                Reporting an issue requires a reason and signs an on-chain dispute; escrow release is blocked until an
                administrator resolves it.
              </p>
            )}
          </Card>
        )}

        {isBuyer && order.status === 'Delivery Confirmed' && payment?.status === 'Locked' && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Release Escrow Payment</h2>
            <p className="text-sm text-gray-600 mb-2">Release the escrowed amount to the seller now that you have confirmed delivery.</p>
            <Button variant="primary" onClick={releasePayment} disabled={busy} icon={ShieldCheck}>Release Payment</Button>
          </Card>
        )}

        {/* Seller actions */}
        {(isSeller || isAdmin) && ['Payment Locked', 'Confirmed'].includes(order.status) && !shipment && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Dispatch Order</h2>
            <form onSubmit={createShipment} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input placeholder="Vehicle number" value={shipForm.vehicleNumber} onChange={(e) => setShipForm((s) => ({ ...s, vehicleNumber: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input placeholder="Driver name" value={shipForm.driverName} onChange={(e) => setShipForm((s) => ({ ...s, driverName: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input placeholder="Contact number" value={shipForm.contactNumber} onChange={(e) => setShipForm((s) => ({ ...s, contactNumber: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input placeholder="Tracking reference" value={shipForm.trackingReference} onChange={(e) => setShipForm((s) => ({ ...s, trackingReference: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <div className="md:col-span-2">
                <Button type="submit" variant="primary" disabled={busy}>Create Shipment</Button>
              </div>
            </form>
          </Card>
        )}

        {(isSeller || isCarrier || isAdmin) && shipment && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Update Shipment</h2>
            <div className="flex flex-wrap gap-2">
              {['Dispatched', 'In Transit', 'Out for Delivery', 'Delivered'].map((s) => (
                <Button key={s} variant="outline" onClick={() => updateShipmentStatus(s)} disabled={busy}>{s}</Button>
              ))}
            </div>
          </Card>
        )}

        {isCarrier && shipment && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Post Location</h2>
            <form onSubmit={addTracking} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input placeholder="Latitude" value={gps.latitude} onChange={(e) => setGps((g) => ({ ...g, latitude: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input placeholder="Longitude" value={gps.longitude} onChange={(e) => setGps((g) => ({ ...g, longitude: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input placeholder="Location label" value={gps.location} onChange={(e) => setGps((g) => ({ ...g, location: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
              <div className="md:col-span-3">
                <Button type="submit" variant="primary" disabled={busy}>Record Location</Button>
              </div>
            </form>
          </Card>
        )}

        {(isBuyer || isSeller) && ['Delivered', 'Delivery Confirmed', 'Payment Released', 'Completed'].includes(order.status) && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-center gap-2"><Star className="w-5 h-5 text-yellow-500" /> Rate this Order</h2>
            <form onSubmit={submitRating} className="flex flex-wrap items-center gap-3">
              <select value={rating.score} onChange={(e) => setRating((r) => ({ ...r, score: Number(e.target.value) }))} className="px-3 py-2 border border-gray-300 rounded-lg">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
              </select>
              <input placeholder="Comment (optional)" value={rating.comment} onChange={(e) => setRating((r) => ({ ...r, comment: e.target.value }))} className="flex-1 px-3 py-2 border border-gray-300 rounded-lg" />
              <Button type="submit" variant="primary" disabled={busy}>Submit Rating</Button>
            </form>
          </Card>
        )}

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-2">Order Timeline</h2>
          <div className="space-y-2">
            {order.statusHistory?.map((h, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <Clock className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <p className="font-semibold text-gray-800">{h.status}</p>
                  <p className="text-gray-600">{h.message}</p>
                  <p className="text-xs text-gray-400">{h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}
        {status && !error && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{status}</div>
        )}

        <Button variant="outline" onClick={() => navigate('/orders')}>Back to Orders</Button>
      </div>
    </div>
  );
};

export default OrderDetails;

