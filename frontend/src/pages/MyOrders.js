import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, AlertCircle } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { orderAPI } from '../services/api';

const statusColor = (status) => {
  if (['Completed', 'Payment Released', 'Delivery Confirmed'].includes(status)) return 'bg-green-100 text-green-800';
  if (['Cancelled', 'Disputed'].includes(status)) return 'bg-red-100 text-red-800';
  if (['Payment Locked', 'Confirmed', 'Shipped', 'In Transit', 'Delivered'].includes(status)) return 'bg-blue-100 text-blue-800';
  return 'bg-gray-100 text-gray-800';
};

const MyOrders = () => {
  const [role, setRole] = useState('buyer');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await orderAPI.getMyOrders(role);
      if (!response?.success) throw new Error(response?.message || 'Failed to load orders');
      setOrders(response.data || []);
    } catch (loadError) {
      setError(loadError?.message || 'Failed to load orders');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-5xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Package className="w-6 h-6 text-emerald-600" /> My Orders</h1>
            <div className="flex gap-2">
              <Button variant={role === 'buyer' ? 'primary' : 'outline'} onClick={() => setRole('buyer')}>As Buyer</Button>
              <Button variant={role === 'seller' ? 'primary' : 'outline'} onClick={() => setRole('seller')}>As Seller</Button>
            </div>
          </div>
        </Card>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        {loading ? (
          <Card>Loading orders...</Card>
        ) : orders.length === 0 ? (
          <Card>No orders yet.</Card>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <Card key={order._id}>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <p className="font-semibold text-gray-900">{order.productName || order.product?.name}</p>
                    <p className="text-xs font-mono text-gray-500">{order.orderId}</p>
                    <p className="text-sm text-gray-600 mt-1">
                      {order.quantity} {order.unit} · INR {order.totalAmount}
                      {role === 'buyer' ? ` · Seller: ${order.seller?.name || 'N/A'}` : ` · Buyer: ${order.buyer?.name || 'N/A'}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(order.status)}`}>{order.status}</span>
                    <Link to={`/order/${order.orderId}`}>
                      <Button variant="outline">View</Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MyOrders;
