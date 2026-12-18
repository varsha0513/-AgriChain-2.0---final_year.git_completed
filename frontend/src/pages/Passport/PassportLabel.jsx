import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  ExternalLink,
  Leaf,
  Loader2,
  Printer,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import { passportAPI } from '../../services/api';
import PassportHeader from './PassportHeader';
import { getPassportLanguage, setPassportLanguage } from './passportI18n';

const PassportLabel = () => {
  const { batchId } = useParams();
  const [language, setLanguage] = useState(getPassportLanguage);
  const [label, setLabel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    setPassportLanguage(nextLanguage);
  };

  const loadLabel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await passportAPI.getLabelInfo(batchId);
      setLabel(response.data);
    } catch (loadError) {
      setError(loadError?.message || 'Label information could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [batchId]);

  useEffect(() => {
    loadLabel();
  }, [loadLabel]);

  const downloadLabel = async () => {
    setDownloading(true);
    setError('');
    try {
      const { blob, filename } = await passportAPI.downloadLabelPng(batchId);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadError) {
      setError(downloadError?.message || 'The QR image could not be downloaded.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f7faf7]">
        <PassportHeader language={language} onLanguageChange={changeLanguage} compact />
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <Loader2 className="w-10 h-10 text-emerald-700 mx-auto animate-spin" />
          <p className="mt-3 text-gray-700">Loading printable label...</p>
        </div>
      </div>
    );
  }

  if (error || !label) {
    return (
      <div className="min-h-screen bg-[#f7faf7]">
        <PassportHeader language={language} onLanguageChange={changeLanguage} compact />
        <div className="max-w-2xl mx-auto px-4 py-14">
          <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
            <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-3" />
            <h1 className="text-xl font-bold text-gray-900">Label access unavailable</h1>
            <p className="mt-2 text-sm text-gray-600">{error}</p>
            <p className="mt-2 text-xs text-gray-500">
              Only the authorized farmer, retailer, or an administrator can generate a secure label for this batch.
            </p>
            <Link
              to={`/passport/${encodeURIComponent(batchId)}`}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <ArrowLeft className="w-4 h-4" />
              Open public passport
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7faf7]">
      <PassportHeader language={language} onLanguageChange={changeLanguage} compact />

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link
            to={`/passport/${encodeURIComponent(batchId)}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Public passport
          </Link>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={downloadLabel}
              disabled={downloading}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
            >
              {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download PNG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <Printer className="w-4 h-4" />
              Print label
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-start gap-2 print:hidden">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}

        <section className="mx-auto max-w-md rounded-3xl border-2 border-emerald-800 bg-white p-6 shadow-lg print:shadow-none">
          <div className="flex items-center justify-between gap-3 border-b-2 border-emerald-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-10 w-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
                <Leaf className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-emerald-900">AgriChain</p>
                <p className="text-[10px] uppercase tracking-[0.16em] text-gray-500">Product Passport</p>
              </div>
            </div>
            <QrCode className="w-7 h-7 text-emerald-800" />
          </div>

          <div className="pt-4 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-500">Scan to verify</p>
            <div className="mx-auto mt-3 w-56 max-w-full rounded-2xl border border-gray-200 p-3">
              <img
                src={passportAPI.getQrUrl(batchId)}
                alt={`QR code for batch ${label.batchId}`}
                className="h-auto w-full"
              />
            </div>
            <h1 className="mt-4 text-xl font-bold text-gray-900 break-words">{label.productName}</h1>
            <p className="mt-1 font-mono text-xs text-gray-700 break-all">{label.batchId}</p>
          </div>

          <div className="mt-5 rounded-xl bg-emerald-50 p-3 text-center">
            <p className="text-[11px] font-semibold text-emerald-900">
              Verify origin, custody, quality evidence, and recall status online.
            </p>
            <p className="mt-1 text-[10px] text-emerald-800 break-all">{label.canonicalUrl}</p>
          </div>

          <div className="mt-4 border-t border-dashed border-gray-200 pt-3">
            <p className="text-[10px] leading-relaxed text-gray-600">
              A QR label identifies a record. It cannot by itself prevent copying or prove that a physical product is
              genuine. Always verify the label and packaging before relying on this passport.
            </p>
            <p className="mt-1 text-[9px] text-gray-400">
              Generated {new Date(label.generatedAt).toLocaleString()}
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-4 print:hidden">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-900">Secure label note</p>
              <p className="mt-1 text-sm text-amber-900">{label.labelWarning}</p>
              <a
                href={label.canonicalUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-900 underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open canonical passport
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PassportLabel;
