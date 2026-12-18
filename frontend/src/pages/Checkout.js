import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ethers } from 'ethers';
import { ShieldCheck, AlertCircle, IndianRupee, Lock } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { productAPI, orderAPI, paymentAPI } from '../services/api';
import { lockEscrow } from '../utils/escrow';
import { clearCart, getCartItems, removeFromCart } from '../utils/cart';

const emptyAddress = { name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India' };
const CHECKOUT_SESSION_KEY = 'agrichain_checkout_session';

const makeId = () => (window.crypto && window.crypto.randomUUID)
  ? window.crypto.randomUUID()
  : `${Date.now()}-${Math.random()}`;

const readCheckoutSession = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CHECKOUT_SESSION_KEY) || 'null');
    if (parsed && parsed.id && parsed.items) return parsed;
  } catch {
    // Fall through to a new session.
  }
  const session = { id: makeId(), items: {} };
  localStorage.setItem(CHECKOUT_SESSION_KEY, JSON.stringify(session));
  return session;
};

const saveCheckoutSession = (session) => {
  localStorage.setItem(CHECKOUT_SESSION_KEY, JSON.stringify(session));
};

const clearCheckoutSession = () => {
  localStorage.removeItem(CHECKOUT_SESSION_KEY);
};

const isAlreadyLocked = (message) => String(message || '').toLowerCase().includes('already locked');

const Checkout = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const productId = searchParams.get('productId');
  const initialQty = Number(searchParams.get('qty')) || 1;
  const isCartCheckout = searchParams.get('cart') === '1';

  const [items, setItems] = useState([]);
  const [address, setAddress] = useState(emptyAddress);
  const [amountEth, setAmountEth] = useState('0.001');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError('');

        if (isCartCheckout) {
          const cartItems = getCartItems();
          if (cartItems.length === 0) {
            setItems([]);
            return;
          }
          const hydrated = [];
          for (const item of cartItems) {
            const response = await productAPI.getProductById(item.productId);
            if (!response?.success || !response.data) throw new Error(`Product not found: ${item.name || item.productId}`);
            hydrated.push({
              ...response.data,
              quantity: Math.max(1, Math.min(Number(response.data.stock) || 1, Number(item.quantity) || 1)),
            });
          }
          setItems(hydrated);
        } else {
          if (!productId) throw new Error('Missing product.');
          const response = await productAPI.getProductById(productId);
          if (!response?.success) throw new Error(response?.message || 'Product not found');
          setItems([{ ...response.data, quantity: initialQty }]);
        }

        setAddress((a) => ({ ...a, name: user?.name || '', phone: user?.phoneNumber || '' }));
      } catch (loadError) {
        setError(loadError?.message || 'Failed to load checkout');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [productId, initialQty, isCartCheckout, user]);

  const total = items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);

  const updateQuantity = (id, value) => {
    setItems((prev) => prev.map((item) => item.id === id ? {
      ...item,
      quantity: Math.max(1, Math.min(Number(item.stock) || 1, Number(value) || 1)),
    } : item));
  };

  const placeOrderAndPay = async (e) => {
    e.preventDefault();
    setError('');
    setStatus('');
    setBusy(true);

    try {
      const required = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];
      const missing = required.filter((f) => !String(address[f] || '').trim());
      if (missing.length) throw new Error(`Please fill: ${missing.join(', ')}`);
      if (items.length === 0) throw new Error('No items to checkout.');

      const requestedAmountWei = ethers.parseEther(String(amountEth || '0')).toString();
      const createdOrderIds = [];
      const checkoutSession = readCheckoutSession();

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const itemKey = item.productId || item.id;
        const progress = checkoutSession.items[itemKey] || {};
        const label = items.length > 1 ? `(${i + 1}/${items.length}) ${item.name}: ` : '';

        setStatus(`${label}Creating or resuming order...`);
        const orderRes = await orderAPI.createOrder({
          productId: item.id,
          quantity: item.quantity,
          shippingAddress: address,
          clientRequestId: `${checkoutSession.id}:${itemKey}`,
        });
        if (!orderRes?.success) throw new Error(orderRes?.message || `Failed to create order for ${item.name}`);
        const order = orderRes.data;

        progress.orderId = order._id;
        checkoutSession.items[itemKey] = progress;
        saveCheckoutSession(checkoutSession);

        let paid = ['Payment Locked', 'Completed'].includes(order.status) || Boolean(order.escrow?.txHash);
        const verifiedAmountWei = progress.amountWei || requestedAmountWei;

        if (!paid && progress.txHash) {
          setStatus(`${label}Resuming verification of the previous escrow transaction...`);
          try {
            const lockRes = await paymentAPI.lock(order._id, {
              txHash: progress.txHash,
              amountWei: verifiedAmountWei,
            });
            paid = Boolean(lockRes?.success);
          } catch (resumeError) {
            if (!isAlreadyLocked(resumeError?.message)) throw resumeError;
            paid = true;
          }
        }

        if (!paid) {
          setStatus(`${label}Preparing escrow payment...`);
          const initRes = await paymentAPI.initiate(order._id, { amountWei: requestedAmountWei });
          if (!initRes?.success) throw new Error(initRes?.message || 'Escrow is not available');

          const onChainAmountWei = initRes.data.amountWei || requestedAmountWei;
          setStatus(`${label}Confirm the escrow payment in MetaMask...`);
          const { txHash } = await lockEscrow({
            contractAddress: initRes.data.contractAddress,
            escrowOrderId: initRes.data.escrowOrderId,
            sellerWallet: initRes.data.sellerWallet,
            amountWei: onChainAmountWei,
          });

          progress.txHash = txHash;
          progress.amountWei = onChainAmountWei;
          checkoutSession.items[itemKey] = progress;
          saveCheckoutSession(checkoutSession);

          setStatus(`${label}Verifying transaction on-chain...`);
          try {
            const lockRes = await paymentAPI.lock(order._id, { txHash, amountWei: onChainAmountWei });
            if (!lockRes?.success) throw new Error(lockRes?.message || 'Failed to verify escrow lock');
          } catch (lockError) {
            if (!isAlreadyLocked(lockError?.message)) throw lockError;
          }
        }

        createdOrderIds.push(order.orderId);
        if (isCartCheckout) removeFromCart(itemKey);
      }

      if (isCartCheckout) clearCart();
      clearCheckoutSession();
      setStatus('Payment locked in escrow. Redirecting...');
      navigate(createdOrderIds.length === 1 ? `/order/${createdOrderIds[0]}` : '/orders');
    } catch (payError) {
      console.error('Checkout error:', payError);
      const msg = payError?.message || payError?.reason || 'Checkout failed';
      setError(String(msg));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-gray-50 pb-6"><Navbar /><div className="max-w-3xl mx-auto px-4 pt-6"><Card>Loading checkout...</Card></div></div>;
  }

  if (!items.length) {
    return (
      <div className="min-h-screen bg-gray-50 pb-6">
        <Navbar />
        <div className="max-w-3xl mx-auto px-4 pt-6">
          <Card><p className="text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error || 'No items to checkout.'}</p></Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-3xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <h1 className="text-2xl font-bold text-gray-900">Checkout</h1>
          <p className="text-sm text-gray-600 mt-1">
            Payment is held in a smart-contract escrow and released to the seller only after you confirm delivery.
          </p>
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Order Summary</h2>
          <div className="space-y-3">
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 text-sm border-b border-gray-100 pb-3 last:border-b-0 last:pb-0">
                <div>
                  <p className="font-semibold">{item.name}</p>
                  <p className="text-gray-500">INR {item.price} / {item.unit}</p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-gray-600">Qty</label>
                  <input
                    type="number"
                    min="1"
                    max={item.stock}
                    value={item.quantity}
                    onChange={(e) => updateQuantity(item.id, e.target.value)}
                    className="w-20 px-2 py-1 border border-gray-300 rounded"
                    disabled={busy}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2 text-lg font-bold">
            <IndianRupee className="w-5 h-5" /> Total: INR {total.toFixed(2)}
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Shipping Address</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {['name', 'phone', 'line1', 'line2', 'city', 'state', 'pincode'].map((field) => (
              <input
                key={field}
                placeholder={field.charAt(0).toUpperCase() + field.slice(1)}
                value={address[field]}
                onChange={(e) => setAddress((a) => ({ ...a, [field]: e.target.value }))}
                className={`px-3 py-2 border border-gray-300 rounded-lg ${field === 'line1' || field === 'line2' ? 'md:col-span-2' : ''}`}
                disabled={busy}
              />
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-gray-900 mb-3 flex items-center gap-2"><Lock className="w-5 h-5 text-emerald-600" /> Escrow Payment (Test ETH)</h2>
          <p className="text-sm text-gray-600 mb-3">
            Enter the escrow amount in test ETH per order. Do not use real funds. Each order is locked separately and released only after delivery confirmation.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              value={amountEth}
              onChange={(e) => setAmountEth(e.target.value)}
              className="w-40 px-3 py-2 border border-gray-300 rounded-lg"
              disabled={busy}
            />
            <span className="text-sm text-gray-600">ETH per order</span>
          </div>
        </Card>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}
        {status && !error && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> {status}
          </div>
        )}

        <Button variant="primary" onClick={placeOrderAndPay} disabled={busy} className="w-full" icon={Lock}>
          {busy ? 'Processing...' : `Place ${items.length > 1 ? `${items.length} Orders` : 'Order'} & Pay into Escrow`}
        </Button>
      </div>
    </div>
  );
};

export default Checkout;
