import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2, ArrowLeft, IndianRupee } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { getCartItems, removeFromCart, updateCartQuantity } from '../utils/cart';

const Cart = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);

  const refresh = () => setItems(getCartItems());

  useEffect(() => {
    refresh();
    window.addEventListener('cart-updated', refresh);
    return () => window.removeEventListener('cart-updated', refresh);
  }, []);

  const total = items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0), 0);

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-4xl mx-auto space-y-6 px-4 pt-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-emerald-600" /> Shopping Cart
          </h1>
          <Button variant="outline" icon={ArrowLeft} onClick={() => navigate('/store')}>Continue Shopping</Button>
        </div>

        {items.length === 0 ? (
          <Card>
            <p className="text-gray-700">Your cart is empty.</p>
            <div className="mt-4">
              <Link to="/store"><Button variant="primary">Browse AgriChain Store</Button></Link>
            </div>
          </Card>
        ) : (
          <>
            <Card>
              <div className="space-y-4">
                {items.map((item) => (
                  <div key={item.productId} className="flex flex-col md:flex-row md:items-center gap-4 border-b border-gray-100 pb-4 last:border-b-0 last:pb-0">
                    <div className="w-20 h-20 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
                      {item.image ? (
                        <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                      ) : (
                        <ShoppingCart className="w-6 h-6 text-gray-400" />
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-gray-900">{item.name}</p>
                      <p className="text-sm text-gray-500">{item.sellerName}</p>
                      <p className="text-sm text-gray-700">INR {item.price} / {item.unit}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-sm text-gray-600">Qty</label>
                      <input
                        type="number"
                        min="1"
                        max={item.stock || undefined}
                        value={item.quantity}
                        onChange={(e) => {
                          updateCartQuantity(item.productId, e.target.value);
                          refresh();
                        }}
                        className="w-20 px-2 py-1 border border-gray-300 rounded"
                      />
                    </div>
                    <div className="text-sm font-semibold text-gray-900 w-28">
                      INR {(Number(item.price) * Number(item.quantity)).toFixed(2)}
                    </div>
                    <button
                      type="button"
                      onClick={() => { removeFromCart(item.productId); refresh(); }}
                      className="text-red-600 hover:text-red-700 p-2"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <IndianRupee className="w-5 h-5" /> Total: INR {total.toFixed(2)}
                </div>
                <Button variant="primary" onClick={() => navigate('/checkout?cart=1')}>
                  Proceed to Checkout
                </Button>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Escrow payment is signed per order in MetaMask. If your cart has items from multiple sellers/products, you will confirm each escrow lock in sequence.
              </p>
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default Cart;
