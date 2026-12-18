import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  ShieldAlert,
  Package,
  IndianRupee,
  Star,
  QrCode,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { productAPI, ratingAPI } from '../services/api';
import { addToCart } from '../utils/cart';

const ProductDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [ratings, setRatings] = useState(null);
  const [qr, setQr] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const response = await productAPI.getProductById(id);
        if (!response?.success) throw new Error(response?.message || 'Product not found');
        setProduct(response.data);

        try {
          const ratingRes = await ratingAPI.getProductRatings(response.data.id);
          setRatings(ratingRes);
        } catch (e) {
          setRatings(null);
        }

        try {
          const qrRes = await productAPI.getProductQR(response.data.id);
          setQr(qrRes.data);
        } catch (e) {
          setQr(null);
        }
      } catch (loadError) {
        setError(loadError?.message || 'Failed to load product');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  if (loading) {
    return <div className="min-h-screen bg-gray-50 pb-6"><Navbar /><div className="max-w-4xl mx-auto px-4 pt-6"><Card>Loading product...</Card></div></div>;
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-gray-50 pb-6">
        <Navbar />
        <div className="max-w-4xl mx-auto space-y-4 px-4 pt-6">
          <Button variant="outline" icon={ArrowLeft} onClick={() => navigate('/store')}>Back to AgriChain Store</Button>
          <Card>
            <p className="text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error || 'Product not found'}</p>
          </Card>
        </div>
      </div>
    );
  }

  const verified = product.seller?.isVerifiedSeller;
  const image = product.images?.[0];

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-4xl mx-auto space-y-6 px-4 pt-6">
        <Button variant="outline" icon={ArrowLeft} onClick={() => navigate('/store')}>Back to AgriChain Store</Button>

        <Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              {image && (image.data || image.url) ? (
                <img
                  src={image.data || image.url}
                  alt={product.name}
                  className="w-full h-64 object-cover rounded-lg border border-gray-200"
                />
              ) : (
                <div className="w-full h-64 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400">
                  <Package className="w-12 h-12" />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h1 className="text-2xl font-bold text-gray-900">{product.name}</h1>
                <span className="px-2 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{product.category}</span>
              </div>
              <p className="text-xs font-mono text-gray-500">{product.productId}</p>

              <div className={`inline-flex items-center gap-1 text-sm font-semibold ${verified ? 'text-green-700' : 'text-amber-600'}`}>
                {verified ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                {verified ? 'Verified Seller' : product.seller?.verificationStatus === 'Pending' ? 'Verification pending' : 'Unverified seller'}
                {product.seller?.organization ? ` · ${product.seller.organization}` : ''}
              </div>

              <p className="flex items-center gap-2 text-lg">
                <IndianRupee className="w-5 h-5 text-gray-500" />
                <span className="font-bold">{product.price}</span>
                <span className="text-gray-400 text-sm">/ {product.unit}</span>
              </p>

              <p className="flex items-center gap-2 text-sm text-gray-700">
                <Package className="w-4 h-4 text-gray-500" />
                {product.inStock ? `${product.stock} ${product.unit} available` : 'Out of stock'}
              </p>

              <p className="flex items-center gap-2 text-sm text-gray-700">
                <Star className="w-4 h-4 text-yellow-500" />
                {product.averageRating > 0 ? `${product.averageRating} out of 5 (${product.ratingCount} ratings)` : 'No ratings yet'}
              </p>

              <p className="text-sm text-gray-700 whitespace-pre-wrap">{product.description || 'No description provided.'}</p>

              {product.inStock && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-3">
                    <label className="text-sm text-gray-700">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      max={product.stock}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Math.min(product.stock, Number(e.target.value) || 1)))}
                      className="w-24 px-3 py-2 border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        addToCart(product, quantity);
                        setNotice('Added to cart.');
                      }}
                    >
                      Add to Cart
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => navigate(`/checkout?productId=${encodeURIComponent(product.productId)}&qty=${quantity}`)}
                    >
                      Buy Now
                    </Button>
                  </div>
                  {notice && <p className="text-sm text-emerald-700">{notice}</p>}
                </div>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="text-xl font-bold text-gray-900 mb-3">Blockchain & Provenance</h2>
          {product.blockchain?.txHash ? (
            <div className="text-sm text-gray-700 space-y-1">
              <p><span className="font-semibold">Transaction:</span> <span className="font-mono break-all">{product.blockchain.txHash}</span></p>
              {product.blockchain.contractAddress && (
                <p><span className="font-semibold">Contract:</span> <span className="font-mono break-all">{product.blockchain.contractAddress}</span></p>
              )}
            </div>
          ) : (
            <p className="text-sm text-amber-700">
              This product record is not yet anchored on-chain. A QR code or database entry alone is not proof of authenticity.
            </p>
          )}
        </Card>

        {qr && (
          <Card>
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2"><QrCode className="w-5 h-5" /> Product QR Code</h2>
            <div className="flex flex-col md:flex-row items-start gap-4">
              <img src={qr.qrCode} alt="Product QR" className="w-40 h-40 border border-gray-200 rounded" />
              <div className="text-sm text-gray-600">
                <p>{qr.note}</p>
                <p className="mt-2 break-all text-xs font-mono">{JSON.stringify(qr.payload)}</p>
              </div>
            </div>
          </Card>
        )}

        {ratings && ratings.count > 0 && (
          <Card>
            <h2 className="text-xl font-bold text-gray-900 mb-3">Ratings</h2>
            <div className="space-y-2">
              {ratings.data.map((r) => (
                <div key={r._id} className="text-sm border-b border-gray-100 pb-2">
                  <p className="font-semibold">{r.rater?.name || 'User'} · {r.score}/5</p>
                  {r.comment && <p className="text-gray-600">{r.comment}</p>}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};

export default ProductDetails;
