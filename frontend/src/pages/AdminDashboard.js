import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users, Package, ShoppingCart, CheckCircle, AlertCircle, XCircle, QrCode, Leaf } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import DisputeResolutionPanel from '../components/DisputeResolutionPanel';
import { adminAPI } from '../services/api';

const StatCard = ({ icon: Icon, label, value, color = 'text-emerald-600' }) => (
  <Card>
    <div className="flex items-center gap-3">
      <Icon className={`w-8 h-8 ${color}`} />
      <div>
        <p className="text-2xl font-bold text-gray-900">{value ?? '-'}</p>
        <p className="text-sm text-gray-600">{label}</p>
      </div>
    </div>
  </Card>
);

const statusColor = (status) => {
  if (['Completed', 'Payment Released', 'Delivery Confirmed'].includes(status)) return 'bg-green-100 text-green-800';
  if (['Cancelled', 'Disputed', 'Refunded'].includes(status)) return 'bg-red-100 text-red-800';
  if (status === 'Pending') return 'bg-amber-100 text-amber-800';
  return 'bg-blue-100 text-blue-800';
};

const AdminDashboard = () => {
  const [stats, setStats] = useState(null);
  const [sellers, setSellers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [filter, setFilter] = useState('Pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [statsRes, sellersRes, ordersRes, disputesRes] = await Promise.all([
        adminAPI.getStats(),
        adminAPI.listSellers(filter),
        adminAPI.listOrders(),
        adminAPI.listDisputes(),
      ]);
      setStats(statsRes.data);
      setSellers(sellersRes.data || []);
      setOrders(ordersRes.data || []);
      setDisputes(disputesRes.data || []);
    } catch (loadError) {
      setError(loadError?.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const review = async (sellerId, status) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await adminAPI.reviewSeller(sellerId, { status });
      if (!res?.success) throw new Error(res?.message);
      setNotice(`Seller ${status}`);
      await load();
    } catch (reviewError) {
      setError(reviewError?.message || 'Failed to review seller');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-6xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><ShieldCheck className="w-6 h-6 text-emerald-600" /> Admin Dashboard</h1>
              <p className="text-sm text-gray-600 mt-1">Approve sellers and oversee AgriChain Store activity.</p>
            </div>
            <Link
              to="/dashboard/admin/passport"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <QrCode className="w-4 h-4" />
              Passport operations
            </Link>
            <Link
              to="/sustainability"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              <Leaf className="w-4 h-4" />
              Sustainability workspace
            </Link>
          </div>
        </Card>

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatCard icon={Users} label="Pending Sellers" value={stats.pendingSellers} color="text-amber-600" />
            <StatCard icon={ShieldCheck} label="Verified Sellers" value={stats.verifiedSellers} />
            <StatCard icon={Package} label="Active Products" value={stats.productCount} />
            <StatCard icon={ShoppingCart} label="Total Orders" value={stats.orderCount} />
            <StatCard icon={CheckCircle} label="Completed" value={stats.completedOrders} />
            <StatCard icon={AlertCircle} label="Open Disputes" value={disputes.length} color="text-red-600" />
          </div>
        )}

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
        {notice && !error && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-gray-900">Seller Applications</h2>
            <div className="flex gap-2">
              {['Pending', 'Verified', 'Rejected', 'All'].map((s) => (
                <Button key={s} variant={filter === s ? 'primary' : 'outline'} onClick={() => setFilter(s)}>{s}</Button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-gray-600">Loading...</p>
          ) : sellers.length === 0 ? (
            <p className="text-sm text-gray-600">No sellers found for this filter.</p>
          ) : (
            <div className="space-y-3">
              {sellers.map((seller) => (
                <div key={seller._id} className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-gray-100 pb-3">
                  <div>
                    <p className="font-semibold text-gray-900">{seller.sellerProfile?.businessName || seller.name}</p>
                    <p className="text-sm text-gray-600">{seller.name} · {seller.email}</p>
                    <p className="text-xs text-gray-500">License: {seller.sellerProfile?.licenseNumber || 'N/A'} · GST: {seller.sellerProfile?.gstNumber || 'N/A'}</p>
                    <p className="text-xs text-gray-500">Wallet: {seller.walletAddress || 'N/A'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-800`}>{seller.sellerProfile?.verificationStatus || 'NotSubmitted'}</span>
                    <Button variant="success" disabled={busy} onClick={() => review(seller._id, 'Verified')} icon={CheckCircle}>Approve</Button>
                    <Button variant="danger" disabled={busy} onClick={() => review(seller._id, 'Rejected')} icon={XCircle}>Reject</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-3 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-red-600" /> Pending Disputes ({disputes.length})
          </h2>
          {loading ? (
            <p className="text-sm text-gray-600">Loading...</p>
          ) : disputes.length === 0 ? (
            <p className="text-sm text-gray-600">No open disputes.</p>
          ) : (
            <div className="space-y-4">
              {disputes.map((order) => (
                <div key={order._id} className="border-b border-gray-100 pb-4">
                  <div className="mb-2">
                    <p className="font-semibold text-gray-900">
                      {order.productName || order.product?.name} <span className="font-mono text-xs text-gray-500">({order.orderId})</span>
                    </p>
                    <p className="text-sm text-gray-600">
                      Buyer: {order.buyer?.name} · Seller: {order.seller?.name} · INR {order.totalAmount}
                    </p>
                    <p className="text-sm text-red-700 mt-1">Reason: {order.dispute?.reason || order.delivery?.disputeReason || '—'}</p>
                  </div>
                  <DisputeResolutionPanel order={order} onResolved={load} showLink />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Recent Orders ({orders.length})</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-gray-600">No orders yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-200">
                    <th className="py-2 pr-4">Order</th>
                    <th className="py-2 pr-4">Product</th>
                    <th className="py-2 pr-4">Buyer</th>
                    <th className="py-2 pr-4">Seller</th>
                    <th className="py-2 pr-4">Total</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order._id} className="border-b border-gray-100">
                      <td className="py-2 pr-4 font-mono text-xs">{order.orderId}</td>
                      <td className="py-2 pr-4">{order.productName || order.product?.name}</td>
                      <td className="py-2 pr-4">{order.buyer?.name}</td>
                      <td className="py-2 pr-4">{order.seller?.name}</td>
                      <td className="py-2 pr-4">INR {order.totalAmount}</td>
                      <td className="py-2"><span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(order.status)}`}>{order.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdminDashboard;
