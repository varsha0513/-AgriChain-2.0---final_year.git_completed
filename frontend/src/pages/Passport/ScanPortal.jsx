import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Upload,
  QrCode,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sprout,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import PassportHeader from './PassportHeader';
import {
  getPassportLanguage,
  setPassportLanguage,
  translatePassport,
} from './passportI18n';

const BATCH_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,63}$/;
const isValidBatchId = (value) => BATCH_ID_PATTERN.test(String(value || '').trim());

const parseBatchId = (payload) => {
  if (payload && typeof payload === 'object') {
    return String(payload.batchId || payload.id || '').trim();
  }

  const text = String(payload || '').trim();
  if (!text) return '';

  if (text.startsWith('{')) {
    try {
      const json = JSON.parse(text);
      return String(json?.batchId || json?.id || '').trim();
    } catch (error) {
      return '';
    }
  }

  if (text.startsWith('http://') || text.startsWith('https://')) {
    try {
      const url = new URL(text);
      const match = url.pathname.match(/\/(?:passport|batch)\/([^/]+)/i);
      if (match) return decodeURIComponent(match[1].trim());
      const queryId = url.searchParams.get('batchId') || url.searchParams.get('id');
      if (queryId) return decodeURIComponent(queryId.trim());
    } catch (error) {
      return '';
    }
    return '';
  }

  if (text.startsWith('/passport/') || text.startsWith('/batch/')) {
    const match = text.match(/\/(?:passport|batch)\/([^/?#]+)/i);
    if (match) return decodeURIComponent(match[1].trim());
  }

  if (isValidBatchId(text)) return text;
  return '';
};

const ScanPortal = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const fileInputRef = useRef(null);

  const [language, setLanguage] = useState(getPassportLanguage);
  const [manualBatchId, setManualBatchId] = useState('');
  const [error, setError] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [readingImage, setReadingImage] = useState(false);

  const t = useCallback((key, fallback) => translatePassport(language, key, fallback), [language]);

  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    setPassportLanguage(nextLanguage);
  };

  const stopScanner = useCallback(() => {
    if (scannerRef.current) {
      scannerRef.current.stop();
      scannerRef.current.destroy();
      scannerRef.current = null;
    }
    setIsScanning(false);
  }, []);

  useEffect(() => () => stopScanner(), [stopScanner]);

  const openPassport = useCallback(
    (batchId, source) => {
      stopScanner();
      navigate(`/passport/${encodeURIComponent(batchId)}?source=${source}&lang=${language}`);
    },
    [language, navigate, stopScanner]
  );

  const handleDecoded = useCallback(
    (result) => {
      const raw = typeof result === 'string' ? result : result?.data || result?.rawData || '';
      const batchId = parseBatchId(raw);
      if (!batchId || !isValidBatchId(batchId)) {
        setError(t('invalidBatch'));
        return;
      }
      setError('');
      openPassport(batchId, 'camera');
    },
    [openPassport, t]
  );

  const startCamera = async () => {
    setError('');
    setStartingCamera(true);
    try {
      if (!videoRef.current) return;
      stopScanner();
      scannerRef.current = new QrScanner(videoRef.current, handleDecoded, {
        preferredCamera: 'environment',
        highlightCodeOutline: true,
        highlightScanRegion: true,
        maxScansPerSecond: 6,
      });
      await scannerRef.current.start();
      setIsScanning(true);
    } catch (cameraError) {
      console.error('QR camera error:', cameraError);
      setError(t('cameraError'));
      setIsScanning(false);
    } finally {
      setStartingCamera(false);
    }
  };

  const handleManualLookup = (event) => {
    event.preventDefault();
    const batchId = parseBatchId(manualBatchId);
    if (!batchId || !isValidBatchId(batchId)) {
      setError(t('invalidBatch'));
      return;
    }
    setError('');
    openPassport(batchId, 'manual');
  };

  const handleUploadload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setReadingImage(true);
    setError('');
    try {
      const result = await QrScanner.scanImage(file, { alsoTryWithoutScanRegion: true });
      const raw = typeof result === 'string' ? result : result?.data || '';
      const batchId = parseBatchId(raw);
      if (!batchId || !isValidBatchId(batchId)) {
        setError(t('invalidBatch'));
        return;
      }
      openPassport(batchId, 'upload');
    } catch (imageError) {
      console.error('QR image scan error:', imageError);
      setError(t('imageError'));
    } finally {
      setReadingImage(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7faf7]">
      <PassportHeader language={language} onLanguageChange={changeLanguage} />

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-5">
        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-lime-700 text-white shadow-lg">
          <div className="relative p-6 md:p-9">
            <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" />
            <div className="absolute -left-12 -bottom-20 h-52 w-52 rounded-full bg-lime-200/10" />
            <div className="relative max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-lime-100">
                <ShieldCheck className="w-4 h-4" />
                {t('appName')}
              </div>
              <h1 className="mt-4 text-3xl md:text-4xl font-bold leading-tight">{t('scanPageTitle')}</h1>
              <p className="mt-2 text-emerald-100 text-sm md:text-base">{t('scanPageBody')}</p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <ScanLine className="w-5 h-5 text-emerald-700" />
              <h2 className="font-bold text-gray-900">{t('startCamera')}</h2>
            </div>
            <div className="relative rounded-xl overflow-hidden bg-black border border-gray-800 min-h-[250px]">
              <video ref={videoRef} className="w-full min-h-[250px] object-cover" muted playsInline />
              {!isScanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 bg-black/50 px-5 text-center">
                  <QrCode className="w-12 h-12 text-lime-300 mb-2" />
                  <p className="text-sm">{t('scanHint')}</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-lime-300/70" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {!isScanning ? (
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={startingCamera}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Camera className="w-4 h-4" />
                  {startingCamera ? t('scanning') : t('startCamera')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopScanner}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-700 px-3 py-2.5 text-sm font-bold text-white hover:bg-gray-800"
                >
                  <CameraOff className="w-4 h-4" />
                  {t('stopCamera')}
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={readingImage}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                {t('uploadLabel')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadload}
              />
            </div>
          </section>

          <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Search className="w-5 h-5 text-emerald-700" />
              <h2 className="font-bold text-gray-900">{t('manualTitle')}</h2>
            </div>
            <form onSubmit={handleManualLookup} className="space-y-3">
              <input
                value={manualBatchId}
                onChange={(event) => setManualBatchId(event.target.value)}
                placeholder={t('batchPlaceholder')}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
              >
                <Search className="w-4 h-4" />
                {t('lookup')}
              </button>
            </form>

            {error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-start gap-2" role="alert">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}

            <div className="mt-5 rounded-xl border border-gray-100 bg-gray-50 p-4">
              <div className="flex items-start gap-2">
                <Sprout className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-gray-900">{t('howItWorks')}</p>
                  <p className="mt-1 text-xs text-gray-600">{t('howItWorksBody')}</p>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Link to="/store" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50">
                <ShoppingBag className="w-4 h-4" />
                {t('store')}
              </Link>
              {!isAuthenticated ? (
                <Link to="/login" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50">
                  {t('login')}
                </Link>
              ) : (
                <Link
                  to={
                    user?.role === 'Admin'
                      ? '/dashboard/admin/passport'
                      : `/dashboard/${String(user?.role || '').toLowerCase()}`
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Dashboard
                </Link>
              )}
            </div>
          </section>
        </div>

        <p className="text-center text-xs text-gray-500 max-w-2xl mx-auto">
          A QR code identifies a record. It cannot by itself prevent copying or prove that a physical product is genuine.
          Public passports hide farmer contact details, wallet addresses, and finance data.
        </p>
      </main>
    </div>
  );
};

export default ScanPortal;
