import React, { useCallback, useEffect, useState } from 'react';
import {
  Store,
  ShieldCheck,
  ShieldAlert,
  AlertCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { sellerAPI, productAPI } from '../services/api';

const CATEGORIES = ['Seeds', 'Fertilizers', 'Pesticides', 'Equipment', 'Other'];

const readFileAsDataUrl = (file, maxBytes = 1_500_000) =>
  new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (file.size > maxBytes) return reject(new Error(`${file.name} is larger than 1.5MB`));
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, fileType: file.type, fileData: reader.result });
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

const emptyVerification = {
  businessName: '', businessType: '', gstNumber: '', panNumber: '', licenseNumber: '',
  address: '', city: '', state: '', pincode: '', contactNumber: '',
};

const emptyProduct = { name: '', category: 'Seeds', description: '', price: '', unit: 'kg', stock: '' };

const statusColor = (status) => {
  if (status === 'Verified') return 'bg-green-100 text-green-800';
  if (status === 'Rejected') return 'bg-red-100 text-red-800';
  if (status === 'Pending') return 'bg-amber-100 text-amber-800';
  return 'bg-gray-100 text-gray-800';
};

const SellerDashboard = () => {
  const { user } = useAuth();
  const [verification, setVerification] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [verifyForm, setVerifyForm] = useState(emptyVerification);
  const [verifyDoc, setVerifyDoc] = useState(null);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [productImage, setProductImage] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const vRes = await sellerAPI.getMyVerification();
      setVerification(vRes.data);

      if (vRes.data?.sellerProfile) {
        const p = vRes.data.sellerProfile;
        setVerifyForm({
          businessName: p.businessName || '', businessType: p.businessType || '', gstNumber: p.gstNumber || '',
          panNumber: p.panNumber || '', licenseNumber: p.licenseNumber || '', address: p.address || '',
          city: p.city || '', state: p.state || '', pincode: p.pincode || '', contactNumber: p.contactNumber || '',
        });
      }

      const pRes = await productAPI.getMyProducts();
      setProducts(pRes.data || []);
    } catch (loadError) {
      setError(loadError?.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const verified = verification?.verified === true || verification?.sellerProfile?.verificationStatus === 'Verified';
  const verificationStatus = verification?.sellerProfile?.verificationStatus || 'NotSubmitted';

  const submitVerification = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      let documents = [];
      if (verifyDoc) {
        const doc = await readFileAsDataUrl(verifyDoc);
        documents = [{ docType: 'License', ...doc }];
      }
      const payload = { ...verifyForm, documents };
      const res = await sellerAPI.submitVerification(payload);
      if (!res?.success) throw new Error(res?.message);
      setNotice(res.message || 'Verification submitted');
      await load();
    } catch (submitError) {
      setError(submitError?.message || 'Failed to submit verification');
    } finally {
      setBusy(false);
    }
  };

  const createProduct = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      let images = [];
      if (productImage) {
        const img = await readFileAsDataUrl(productImage);
        images = [img];
      }
      const res = await productAPI.createProduct({ ...productForm, images });
      if (!res?.success) throw new Error(res?.message);
      setNotice('Product created');
      setProductForm(emptyProduct);
      setProductImage(null);
      await load();
    } catch (createError) {
      setError(createError?.message || 'Failed to create product');
    } finally {
      setBusy(false);
    }
  };

  const updateStock = async (product, value) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await productAPI.updateStock(product.id, { stock: Number(value) });
      if (!res?.success) throw new Error(res?.message);
      await load();
    } catch (stockError) {
      setError(stockError?.message || 'Failed to update stock');
    } finally {
      setBusy(false);
    }
  };

  const removeProduct = async (product) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await productAPI.removeProduct(product.id);
      if (!res?.success) throw new Error(res?.message);
      setNotice('Product unpublished');
      await load();
    } catch (removeError) {
      setError(removeError?.message || 'Failed to remove product');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-gray-50 py-6 px-4"><div className="max-w-5xl mx-auto"><Card>Loading seller dashboard...</Card></div></div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-5xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Store className="w-6 h-6 text-emerald-600" /> Seller Dashboard</h1>
              <p className="text-sm text-gray-600 mt-1">{user?.name} · {user?.email}</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 ${statusColor(verificationStatus)}`}>
              {verified ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
              {verificationStatus}
            </span>
          </div>
        </Card>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
        {notice && !error && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

        {!verified && (
          <Card>
            <h2 className="text-lg font-bold text-gray-900 mb-1">Seller Verification</h2>
            <p className="text-sm text-gray-600 mb-3">
              Submit your business details for administrator review. Once verified you can list products on the AgriChain Store.
            </p>
            {verificationStatus === 'Pending' && <p className="text-sm text-amber-700 mb-3">Your application is pending review. You may update and resubmit.</p>}
            {verificationStatus === 'Rejected' && verification?.sellerProfile?.verificationNotes && (
              <p className="text-sm text-red-700 mb-3">Rejected: {verification.sellerProfile.verificationNotes}</p>
            )}
            <form onSubmit={submitVerification} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.keys(emptyVerification).map((field) => (
                <input
                  key={field}
                  placeholder={field.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                  value={verifyForm[field]}
                  onChange={(e) => setVerifyForm((f) => ({ ...f, [field]: e.target.value }))}
                  className={`px-3 py-2 border border-gray-300 rounded-lg ${field === 'address' ? 'md:col-span-2' : ''}`}
                />
              ))}
              <div className="md:col-span-2">
                <label className="block text-sm text-gray-700 mb-1">License / GST document (optional if GST number provided)</label>
                <input type="file" accept="image/*,application/pdf" onChange={(e) => setVerifyDoc(e.target.files?.[0] || null)} className="text-sm" />
              </div>
              <div className="md:col-span-2">
                <Button type="submit" variant="primary" disabled={busy}>Submit Verification</Button>
              </div>
            </form>
          </Card>
        )}

        {verified && (
          <>
            <Card>
              <h2 className="text-lg font-bold text-gray-900 mb-3 flex items-center gap-2"><Plus className="w-5 h-5" /> Add Product</h2>
              <form onSubmit={createProduct} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input placeholder="Product name" value={productForm.name} onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" required />
                <select value={productForm.category} onChange={(e) => setProductForm((f) => ({ ...f, category: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" min="0" step="0.01" placeholder="Price" value={productForm.price} onChange={(e) => setProductForm((f) => ({ ...f, price: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" required />
                <input placeholder="Unit (kg, litre, piece)" value={productForm.unit} onChange={(e) => setProductForm((f) => ({ ...f, unit: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" />
                <input type="number" min="0" placeholder="Stock" value={productForm.stock} onChange={(e) => setProductForm((f) => ({ ...f, stock: e.target.value }))} className="px-3 py-2 border border-gray-300 rounded-lg" required />
                <input type="file" accept="image/*" onChange={(e) => setProductImage(e.target.files?.[0] || null)} className="text-sm" />
                <textarea placeholder="Description" value={productForm.description} onChange={(e) => setProductForm((f) => ({ ...f, description: e.target.value }))} className="md:col-span-2 px-3 py-2 border border-gray-300 rounded-lg" rows={2} />
                <div className="md:col-span-2">
                  <Button type="submit" variant="primary" disabled={busy}>Create Product</Button>
                </div>
              </form>
            </Card>

            <Card>
              <h2 className="text-lg font-bold text-gray-900 mb-3">My Products ({products.length})</h2>
              {products.length === 0 ? (
                <p className="text-sm text-gray-600">No products yet.</p>
              ) : (
                <div className="space-y-3">
                  {products.map((product) => (
                    <div key={product.id} className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-gray-100 pb-3">
                      <div>
                        <p className="font-semibold text-gray-900">{product.name}</p>
                        <p className="text-xs font-mono text-gray-500">{product.productId}</p>
                        <p className="text-sm text-gray-600">INR {product.price} / {product.unit} · {product.isActive ? 'Published' : 'Unpublished'}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          defaultValue={product.stock}
                          onBlur={(e) => { if (Number(e.target.value) !== product.stock) updateStock(product, e.target.value); }}
                          className="w-24 px-2 py-1 border border-gray-300 rounded"
                        />
                        <Button variant="outline" onClick={() => removeProduct(product)} disabled={busy} icon={Trash2}>Unpublish</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default SellerDashboard;
