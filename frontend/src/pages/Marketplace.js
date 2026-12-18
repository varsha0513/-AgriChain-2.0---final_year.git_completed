import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  Package,
  IndianRupee,
  Sprout,
  Star,
  ShieldCheck,
  AlertCircle,
  Filter,
  Mic,
  MicOff,
  Languages,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Navbar from '../components/Navbar';
import { productAPI } from '../services/api';
import { addToCart } from '../utils/cart';

const CATEGORIES = ['All', 'Seeds', 'Fertilizers', 'Pesticides', 'Equipment', 'Other'];

const badgeText = (seller) => {
  if (!seller) return 'Unknown seller';
  if (seller.isVerifiedSeller) return 'Verified Seller';
  if (seller.verificationStatus === 'Pending') return 'Verification pending';
  return 'Unverified';
};

const ProductCard = ({ product, onAddToCart }) => (
  <Card className="h-full flex flex-col">
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-lg font-bold text-gray-900">{product.name}</h2>
      <span className="px-2 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 whitespace-nowrap">
        {product.category}
      </span>
    </div>

    <div
      className={`mt-2 inline-flex items-center gap-1 text-xs font-semibold ${
        product.seller?.isVerifiedSeller ? 'text-green-700' : 'text-amber-600'
      }`}
    >
      <ShieldCheck className="w-4 h-4" />
      {badgeText(product.seller)}
    </div>

    <p className="text-xs font-mono text-gray-500 mt-1">{product.productId}</p>

    <div className="mt-3 space-y-2 text-sm text-gray-700 flex-1">
      <p className="flex items-center gap-2">
        <IndianRupee className="w-4 h-4 text-gray-500" />
        <span className="font-bold text-gray-900">{product.price}</span>
        <span className="text-gray-400">/ {product.unit}</span>
      </p>
      <p className="flex items-center gap-2">
        <Package className="w-4 h-4 text-gray-500" />
        {product.inStock ? `${product.stock} ${product.unit} available` : 'Out of stock'}
      </p>
      <p className="flex items-center gap-2">
        <Star className="w-4 h-4 text-yellow-500" />
        {product.averageRating > 0 ? `${product.averageRating} (${product.ratingCount})` : 'No ratings yet'}
      </p>
      <p className="flex items-center gap-2 text-gray-600">
        <Sprout className="w-4 h-4 text-gray-500" />
        {product.seller?.organization || product.seller?.name || 'Seller'}
      </p>
    </div>

    <div className="mt-4 grid grid-cols-2 gap-2">
      <Link to={`/product/${product.productId}`}>
        <Button variant="primary" className="w-full">View</Button>
      </Link>
      <Button
        variant="outline"
        className="w-full"
        disabled={!product.inStock}
        onClick={() => onAddToCart(product)}
      >
        Add to Cart
      </Button>
    </div>
  </Card>
);

const Marketplace = () => {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('newest');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  const [voiceLanguage, setVoiceLanguage] = useState('en-US');
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [voiceResult, setVoiceResult] = useState(null);
  const recognitionRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = { sort, page, limit: 12, inStock: inStockOnly };
      if (search.trim()) params.search = search.trim();
      if (category !== 'All') params.category = category;
      if (minPrice !== '') params.minPrice = minPrice;
      if (maxPrice !== '') params.maxPrice = maxPrice;

      const response = await productAPI.getProducts(params);
      if (!response?.success) throw new Error(response?.message || 'Failed to load products');
      setProducts(response.data || []);
      setPages(response.pages || 1);
    } catch (loadError) {
      setError(loadError?.message || 'Failed to load products');
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [search, category, sort, minPrice, maxPrice, inStockOnly, page]);

  useEffect(() => {
    load();
  }, [load]);

  const onSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    load();
  };

  const handleAddToCart = (product) => {
    addToCart(product, 1);
    setNotice(`${product.name} added to cart.`);
    window.setTimeout(() => setNotice(''), 1500);
  };

  const applyVoiceResult = () => {
    const query = voiceResult?.query;
    if (!query) return;
    const filters = query.filters || {};
    setSearch(filters.text || '');
    if (filters.category) {
      setCategory(CATEGORIES.includes(filters.category) ? filters.category : 'All');
    } else {
      setCategory('All');
    }
    setMinPrice(filters.minPrice !== null && filters.minPrice !== undefined ? String(filters.minPrice) : '');
    setMaxPrice(filters.maxPrice !== null && filters.maxPrice !== undefined ? String(filters.maxPrice) : '');
    if (query.sort === 'price_asc') setSort('price_asc');
    else if (query.sort === 'newest') setSort('newest');
    else if (query.sort === 'rating') setSort('rating');
    else setSort('newest');
    setPage(1);
    setNotice(
      'Voice filters applied. Review the products below; voice search never places orders or completes payments.'
    );
    window.setTimeout(() => setNotice(''), 4000);
  };

  const startVoiceSearch = async () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus('Voice search is not supported in this browser. You can type your search instead.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    setVoiceStatus('Listening...');
    setVoiceResult(null);
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = voiceLanguage;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = async (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setVoiceStatus(`Heard: "${transcript}"`);
      try {
        const response = await productAPI.voiceParse({ transcript, language: voiceLanguage });
        if (!response?.success) throw new Error(response?.message || 'Unable to parse voice query');
        setVoiceResult(response.data);
        setVoiceStatus('Transcript parsed. Review the filters, then choose Apply.');
      } catch (voiceError) {
        setVoiceStatus(voiceError?.message || 'Unable to parse voice query');
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceStatus(
        event?.error === 'not-allowed'
          ? 'Microphone permission was denied. Allow microphone access to use voice search.'
          : `Voice recognition error: ${event?.error || 'unknown'}`
      );
    };
    recognition.onend = () => setListening(false);

    try {
      recognition.start();
      setListening(true);
    } catch (voiceError) {
      setListening(false);
      setVoiceStatus(voiceError?.message || 'Unable to start voice recognition.');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <Navbar />
      <div className="max-w-6xl mx-auto space-y-6 px-4 pt-6">
        <Card>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                <Sprout className="w-7 h-7 text-emerald-600" />
                AgriChain Store
              </h1>
              <p className="text-gray-600 mt-1">
                Buy seeds, fertilizers, pesticides, and farming equipment from verified sellers.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate('/cart')}>Cart</Button>
              <Button variant="outline" onClick={() => navigate('/orders')}>My Orders</Button>
            </div>
          </div>

          <form onSubmit={onSubmit} className="mt-4 space-y-3">
            <div className="flex gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
              />
              <Button type="submit" variant="primary" icon={Search}>Search</Button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 border border-gray-300 rounded-lg">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className="px-3 py-2 border border-gray-300 rounded-lg">
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
              </select>
              <input value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Min price" type="number" min="0" className="px-3 py-2 border border-gray-300 rounded-lg" />
              <input value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Max price" type="number" min="0" className="px-3 py-2 border border-gray-300 rounded-lg" />
              <label className="flex items-center gap-2 text-sm text-gray-700 px-1">
                <input type="checkbox" checked={inStockOnly} onChange={(e) => { setInStockOnly(e.target.checked); setPage(1); }} />
                In stock only
              </label>
            </div>
            <Button type="submit" variant="outline" icon={Filter}>Apply Filters</Button>
          </form>

          <div className="mt-4 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                <Languages className="h-4 w-4" />
                Voice search (English / Tamil)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={voiceLanguage}
                  onChange={(event) => setVoiceLanguage(event.target.value)}
                  disabled={listening}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="en-US">English</option>
                  <option value="ta-IN">தமிழ் (Tamil)</option>
                </select>
                <Button
                  type="button"
                  variant={listening ? 'primary' : 'outline'}
                  onClick={startVoiceSearch}
                  icon={listening ? MicOff : Mic}
                >
                  {listening ? 'Stop listening' : 'Speak a search'}
                </Button>
                {voiceResult && (
                  <Button type="button" variant="primary" onClick={applyVoiceResult}>
                    Apply parsed filters
                  </Button>
                )}
              </div>
            </div>

            {voiceStatus && <p className="mt-2 text-xs text-emerald-900">{voiceStatus}</p>}

            {voiceResult?.query && (
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-emerald-900">
                <span className="rounded-full bg-white px-2 py-1">
                  Language: {voiceResult.query.language}
                </span>
                {voiceResult.query.filters?.category && (
                  <span className="rounded-full bg-white px-2 py-1">Category: {voiceResult.query.filters.category}</span>
                )}
                {voiceResult.query.filters?.organic && (
                  <span className="rounded-full bg-white px-2 py-1">Organic preferred</span>
                )}
                {voiceResult.query.filters?.maxPrice !== null &&
                  voiceResult.query.filters?.maxPrice !== undefined && (
                    <span className="rounded-full bg-white px-2 py-1">
                      Max price: Rs. {voiceResult.query.filters.maxPrice}
                    </span>
                  )}
                {voiceResult.query.filters?.minPrice !== null &&
                  voiceResult.query.filters?.minPrice !== undefined && (
                    <span className="rounded-full bg-white px-2 py-1">
                      Min price: Rs. {voiceResult.query.filters.minPrice}
                    </span>
                  )}
                {voiceResult.query.filters?.unit && (
                  <span className="rounded-full bg-white px-2 py-1">Unit: {voiceResult.query.filters.unit}</span>
                )}
              </div>
            )}

            <p className="mt-2 text-xs text-gray-500">
              {voiceResult?.disclaimer ||
                'Speech is converted in your browser and parsed with deterministic rules. Nothing is ordered, paid, or confirmed without your explicit action.'}
            </p>
          </div>
        </Card>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}
        {notice && !error && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {loading ? (
          <Card><p className="text-gray-700">Loading products...</p></Card>
        ) : products.length === 0 ? (
          <Card><p className="text-gray-700">No products match your search. Try different filters.</p></Card>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products.map((product, index) => (
                <motion.div key={product.productId} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.03 }}>
                  <ProductCard product={product} onAddToCart={handleAddToCart} />
                </motion.div>
              ))}
            </div>

            {pages > 1 && (
              <div className="flex items-center justify-center gap-3">
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                <span className="text-sm text-gray-700">Page {page} of {pages}</span>
                <Button variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Marketplace;

