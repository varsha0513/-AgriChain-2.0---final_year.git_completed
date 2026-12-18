import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Boxes,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileCheck2,
  HelpCircle,
  Leaf,
  Link2,
  MapPin,
  PackageCheck,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Star,
  Truck,
  UserRoundCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { passportAPI } from '../../services/api';
import PassportHeader from './PassportHeader';
import EcoSummary from './EcoSummary';
import {
  getPassportLanguage,
  setPassportLanguage,
  translatePassport,
} from './passportI18n';

const STATE_META = {
  verified: {
    icon: ShieldCheck,
    tone: 'emerald',
    translation: 'verified',
  },
  'partially-verified': {
    icon: ShieldAlert,
    tone: 'amber',
    translation: 'partiallyVerified',
  },
  'historical-unverified': {
    icon: Clock3,
    tone: 'amber',
    translation: 'historicalUnverified',
  },
  'invalid-inconsistent': {
    icon: XCircle,
    tone: 'red',
    translation: 'invalidInconsistent',
  },
  unavailable: {
    icon: RefreshCw,
    tone: 'slate',
    translation: 'unavailable',
  },
  'off-chain': {
    icon: Link2,
    tone: 'gray',
    translation: 'offChain',
  },
};

const TONE_CLASSES = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  red: 'border-red-200 bg-red-50 text-red-900',
  slate: 'border-slate-200 bg-slate-50 text-slate-800',
  gray: 'border-gray-200 bg-gray-50 text-gray-800',
};

const formatDate = (value, language) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

const formatShortDate = (value, language) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const verificationIcon = (verification) => {
  const meta = STATE_META[verification?.state] || STATE_META.unavailable;
  return meta.icon;
};

const SectionTitle = ({ icon: Icon, title, subtitle }) => (
  <div className="flex items-start gap-3 mb-4">
    <span className="mt-0.5 h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
      <Icon className="w-5 h-5" />
    </span>
    <div>
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
    </div>
  </div>
);

const Stat = ({ label, value, icon: Icon }) => (
  <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
      {Icon && <Icon className="w-3.5 h-3.5" />}
      {label}
    </div>
    <p className="mt-1 text-sm font-semibold text-gray-900 break-words">{value || '-'}</p>
  </div>
);

const RatingPicker = ({ value, onChange, label, optionalLabel, compact = false }) => (
  <div>
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <label className="text-sm font-semibold text-gray-800">{label}</label>
      {optionalLabel && <span className="text-[11px] text-gray-500">{optionalLabel}</span>}
    </div>
    <div className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          type="button"
          onClick={() => onChange(value === rating && optionalLabel ? '' : rating)}
          className={`${compact ? 'h-8 w-8' : 'h-10 w-10'} rounded-lg border text-sm font-bold transition ${
            Number(value) === rating
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-gray-200 bg-white text-gray-600 hover:border-emerald-300'
          }`}
          aria-label={`${label}: ${rating}`}
        >
          {rating}
        </button>
      ))}
    </div>
  </div>
);

const PassportPage = () => {
  const { batchId } = useParams();
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const recordedRef = useRef(false);

  const [language, setLanguage] = useState(() => {
    const queryLanguage = searchParams.get('lang');
    if (queryLanguage === 'ta' || queryLanguage === 'en') {
      setPassportLanguage(queryLanguage);
      return queryLanguage;
    }
    return getPassportLanguage();
  });
  const [passport, setPassport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [scanWarnings, setScanWarnings] = useState([]);
  const [imageFailed, setImageFailed] = useState(false);

  const [rating, setRating] = useState(5);
  const [freshnessRating, setFreshnessRating] = useState('');
  const [packagingRating, setPackagingRating] = useState('');
  const [issueType, setIssueType] = useState('none');
  const [comment, setComment] = useState('');
  const [orderId, setOrderId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  const t = useCallback((key, fallback) => translatePassport(language, key, fallback), [language]);

  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    setPassportLanguage(nextLanguage);
  };

  const loadPassport = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotFound(false);
    setImageFailed(false);
    try {
      const response = await passportAPI.getPassport(batchId);
      setPassport(response.data.passport);
    } catch (loadError) {
      const message = loadError?.message || t('loadError');
      if (/not found/i.test(message)) {
        setNotFound(true);
      } else {
        setError(message);
      }
      setPassport(null);
    } finally {
      setLoading(false);
    }
  }, [batchId, t]);

  useEffect(() => {
    loadPassport();
  }, [loadPassport]);

  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    const source = ['camera', 'upload', 'manual', 'direct'].includes(searchParams.get('source'))
      ? searchParams.get('source')
      : 'direct';
    const payload = `${window.location.origin}/passport/${encodeURIComponent(batchId)}`;
    passportAPI
      .recordScan(batchId, { source, language, payload })
      .then((response) => setScanWarnings(response?.data?.warnings || []))
      .catch((scanError) => {
        const warnings = scanError?.data?.warnings;
        if (Array.isArray(warnings)) setScanWarnings(warnings);
      });
  }, [batchId, language, searchParams]);

  const stateMeta = STATE_META[passport?.verification?.state] || STATE_META.unavailable;
  const VerificationIcon = verificationIcon(passport?.verification);
  const toneClass = TONE_CLASSES[stateMeta.tone] || TONE_CLASSES.slate;
  const stateLabel = t(stateMeta.translation);

  const timelineCount = passport?.timeline?.length || 0;
  const qualityCount = passport?.quality?.documents?.length || 0;
  const feedbackSummary = passport?.feedback || {};
  const activeRecall = passport?.recall?.active;

  const groupedOwnership = useMemo(() => {
    if (!passport) return '';
    const role = passport.ownership?.currentRole || passport.ownership?.custodyRole;
    return role || t('unknown');
  }, [passport, t]);

  const submitFeedback = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFeedbackError('');
    setFeedbackMessage('');
    try {
      const response = await passportAPI.submitFeedback(batchId, {
        rating,
        freshnessRating: freshnessRating || undefined,
        packagingRating: packagingRating || undefined,
        issueType,
        comment,
        orderId: orderId || undefined,
      });
      setFeedbackMessage(response?.data?.message || t('feedbackPending'));
      setRating(5);
      setFreshnessRating('');
      setPackagingRating('');
      setIssueType('none');
      setComment('');
      setOrderId('');
    } catch (submitError) {
      setFeedbackError(submitError?.message || t('feedbackError'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f7faf7]">
        <PassportHeader language={language} onLanguageChange={changeLanguage} />
        <div className="max-w-3xl mx-auto px-4 py-16">
          <div className="rounded-2xl border border-emerald-100 bg-white p-10 text-center shadow-sm">
            <RefreshCw className="w-9 h-9 text-emerald-600 mx-auto mb-3 animate-spin" />
            <p className="text-gray-700 font-medium">{t('loading')}</p>
          </div>
        </div>
      </div>
    );
  }

  if (notFound || (!passport && !error)) {
    return (
      <div className="min-h-screen bg-[#f7faf7]">
        <PassportHeader language={language} onLanguageChange={changeLanguage} />
        <div className="max-w-3xl mx-auto px-4 py-14">
          <div className="rounded-2xl border border-amber-200 bg-white p-8 md:p-10 text-center shadow-sm">
            <HelpCircle className="w-14 h-14 text-amber-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-gray-900">{t('notFound')}</h1>
            <p className="text-gray-600 mt-2 max-w-xl mx-auto">{t('notFoundBody')}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link
                to="/scan"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <QrCode className="w-4 h-4" />
                {t('backToScan')}
              </Link>
              <Link
                to="/store"
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <ShoppingBag className="w-4 h-4" />
                {t('store')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#f7faf7]">
        <PassportHeader language={language} onLanguageChange={changeLanguage} />
        <div className="max-w-3xl mx-auto px-4 py-14">
          <div className="rounded-2xl border border-red-200 bg-white p-8 md:p-10 text-center shadow-sm">
            <AlertTriangle className="w-14 h-14 text-red-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-gray-900">{t('loadError')}</h1>
            <p className="text-gray-600 mt-2">{error}</p>
            <button
              type="button"
              onClick={loadPassport}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <RefreshCw className="w-4 h-4" />
              {t('retry')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7faf7] pb-16">
      <PassportHeader language={language} onLanguageChange={changeLanguage} />

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-4">
        <div className="flex items-center justify-between gap-3 text-xs">
          <Link to="/scan" className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:text-emerald-900">
            <ArrowLeft className="w-4 h-4" />
            {t('backToScan')}
          </Link>
          <span className="text-gray-500">{formatDate(passport.generatedAt, language)}</span>
        </div>

        {activeRecall && (
          <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 shadow-sm" role="alert">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-red-700 flex-shrink-0 mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-red-900">{t('activeRecall')}</h2>
                  <span className="rounded-full bg-red-700 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    {passport.recall.severity}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-red-900">{passport.recall.message}</p>
                <p className="mt-1 text-xs text-red-800">
                  {t('recallIssued')}: {formatDate(passport.recall.issuedAt, language)}
                </p>
              </div>
            </div>
          </div>
        )}

        {scanWarnings.length > 0 && !activeRecall && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-900">{t('trust')}</p>
                <ul className="mt-1 space-y-1 text-sm text-amber-900">
                  {scanWarnings.map((warning) => (
                    <li key={warning.code}>{warning.message}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <section className="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-sm">
          <div className="relative bg-gradient-to-br from-emerald-800 via-emerald-700 to-lime-700 p-5 md:p-7 text-white">
            <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10" />
            <div className="absolute -bottom-16 right-10 h-40 w-40 rounded-full bg-lime-300/10" />
            <div className="relative flex flex-col sm:flex-row sm:items-start gap-4">
              <div className="h-20 w-20 md:h-24 md:w-24 rounded-2xl bg-white/15 border border-white/20 overflow-hidden flex items-center justify-center flex-shrink-0">
                {passport.batch.imageUrl && !imageFailed ? (
                  <img
                    src={passport.batch.imageUrl}
                    alt={t('productImageAlt')}
                    className="h-full w-full object-cover"
                    onError={() => setImageFailed(true)}
                  />
                ) : (
                  <Sprout className="w-10 h-10 text-lime-200" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-[0.18em] text-lime-200 font-semibold">
                  {t('passport')}
                </p>
                <h1 className="mt-1 text-2xl md:text-3xl font-bold leading-tight break-words">
                  {passport.batch.productName || t('product')}
                </h1>
                <p className="mt-1 text-sm text-emerald-100 font-mono break-all">{passport.batch.batchId}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
                    {passport.batch.quantity} {passport.batch.unit}
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
                    {passport.batch.status || t('unknown')}
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
                    {groupedOwnership}
                  </span>
                </div>
              </div>
              <div className="sm:text-right">
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${toneClass}`}>
                  <VerificationIcon className={`w-4 h-4 ${passport.verification?.state === 'unavailable' ? 'animate-spin' : ''}`} />
                  {stateLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 bg-white">
            <Stat label={t('producer')} value={passport.producer.displayName || t('registeredProducer')} icon={Leaf} />
            <Stat label={t('origin')} value={passport.batch.origin || t('unknown')} icon={MapPin} />
            <Stat label={t('freshness')} value={passport.freshness.label} icon={CalendarDays} />
            <Stat label={t('quality')} value={`${qualityCount}`} icon={FileCheck2} />
          </div>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <SectionTitle icon={BadgeCheck} title={t('verification')} subtitle={t('checkedAt') + ': ' + formatDate(passport.verification.checkedAt, language)} />
          <div className={`rounded-xl border p-4 ${toneClass}`}>
            <div className="flex items-start gap-3">
              <VerificationIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">{stateLabel}</p>
                <p className="mt-1 text-sm">{passport.verification.message}</p>
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Stat label={t('contract')} value={passport.verification.contractAddress || t('unknown')} icon={Link2} />
            <Stat label="Chain ID" value={passport.verification.chainId || t('unknown')} icon={Boxes} />
          </div>
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('transactionRefs')}</p>
            {passport.verification.transactionHashes?.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {passport.verification.transactionHashes.map((hash) => (
                  <span key={hash} title={hash} className="rounded-md bg-gray-100 px-2 py-1 font-mono text-[11px] text-gray-700">
                    {hash.slice(0, 12)}...{hash.slice(-8)}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-gray-500">{t('noTxRefs')}</p>
            )}
          </div>
          <p className="mt-3 text-xs text-gray-500">{t('verificationDisclaimer')}</p>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <SectionTitle icon={CalendarDays} title={t('freshness')} />
            <div className="rounded-xl bg-emerald-50 p-4">
              <p className="text-xl font-bold text-emerald-900">{passport.freshness.label}</p>
              <p className="text-sm text-emerald-800 mt-1">
                {t('harvestDate')}: {formatShortDate(passport.freshness.harvestDate, language)}
              </p>
              {passport.freshness.elapsedDays !== null && (
                <p className="text-sm text-emerald-800">
                  {t('elapsedDays')}: {passport.freshness.elapsedDays}
                </p>
              )}
            </div>
            <p className="mt-3 text-xs text-gray-500">{t('freshnessNote')}</p>
          </section>

          <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <SectionTitle icon={Truck} title={t('journey')} subtitle={`${timelineCount} events`} />
            <div className="space-y-2 text-sm">
              <p><span className="font-semibold text-gray-800">{t('ownership')}:</span> {passport.ownership.currentRole || t('unknown')}</p>
              <p><span className="font-semibold text-gray-800">{t('custody')}:</span> {passport.ownership.custodyRole || t('unknown')}</p>
              <p><span className="font-semibold text-gray-800">{t('location')}:</span> {passport.shipment.currentLocation || t('unknown')}</p>
              {passport.shipment.transportCompany && (
                <p><span className="font-semibold text-gray-800">{t('custody')}:</span> {passport.shipment.transportCompany}</p>
              )}
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <SectionTitle icon={PackageCheck} title={t('quality')} subtitle={passport.quality.qualityGrade || ''} />
          {qualityCount === 0 ? (
            <p className="text-sm text-gray-500">{t('noQuality')}</p>
          ) : (
            <div className="space-y-2">
              {passport.quality.documents.map((document, index) => (
                <div key={`${document.title}-${index}`} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 break-words">{document.title}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {document.recordedAt ? formatDate(document.recordedAt, language) : t('unknown')}
                      </p>
                    </div>
                    <span className="rounded-full bg-white border border-gray-200 px-2 py-1 text-[11px] font-semibold text-gray-700">
                      {document.verificationStatus}
                    </span>
                  </div>
                  {document.verificationBasis && <p className="mt-2 text-xs text-gray-600">{document.verificationBasis}</p>}
                  {document.ipfsHash && (
                    <p className="mt-1 font-mono text-[11px] text-gray-500 break-all">
                      {document.storageStatus}: {document.ipfsHash}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-gray-500">{t('qualityDisclaimer')}</p>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <SectionTitle icon={Clock3} title={t('journey')} subtitle={`${timelineCount} events`} />
          {timelineCount === 0 ? (
            <p className="text-sm text-gray-500">{t('noTimeline')}</p>
          ) : (
            <ol className="relative border-l border-emerald-200 ml-2 space-y-4">
              {passport.timeline.map((event, index) => {
                const verified = event.verification === 'verified-on-chain';
                return (
                  <li key={`${event.timestamp}-${index}`} className="ml-5">
                    <span className={`absolute -left-[7px] mt-1 h-3 w-3 rounded-full border-2 border-white ${verified ? 'bg-emerald-600' : 'bg-gray-400'}`} />
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-gray-900">{event.label || event.status}</p>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                        {event.type === 'ownership' ? t('ownership') : event.type === 'custody' ? t('custody') : event.type === 'quality' ? t('qualityEvent') : t('statusEvent')}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">{formatDate(event.timestamp, language)}</p>
                    <p className="text-xs text-gray-600 mt-1">
                      {[event.actor?.role, event.actor?.organization].filter(Boolean).join(' · ') || t('unknown')}
                      {event.location ? ` · ${event.location}` : ''}
                    </p>
                    <p className={`mt-1 text-[11px] font-semibold ${verified ? 'text-emerald-700' : 'text-gray-500'}`}>
                      {verified ? t('verifiedOnChain') : event.verification === 'transaction-recorded-not-verified-here' ? t('txRecordedNotVerified') : t('offChainRecord')}
                    </p>
                    {event.txHash && (
                      <p className="mt-1 font-mono text-[10px] text-gray-400 break-all">{event.txHash}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm" id="feedback">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <SectionTitle icon={Star} title={t('feedback')} />
            <div className="text-right">
              <p className="text-2xl font-bold text-emerald-800">
                {feedbackSummary.averageRating ?? '-'}
                <span className="text-sm text-gray-500"> / 5</span>
              </p>
              <p className="text-xs text-gray-500">
                {feedbackSummary.count || 0} {t('reviews')}
              </p>
            </div>
          </div>

          {feedbackSummary.recent?.length ? (
            <div className="space-y-2 mb-5">
              {feedbackSummary.recent.map((entry, index) => (
                <div key={`${entry.createdAt}-${index}`} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: 5 }).map((_, starIndex) => (
                        <Star key={starIndex} className={`w-3.5 h-3.5 ${starIndex < entry.rating ? 'fill-current' : 'text-gray-300'}`} />
                      ))}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                      {entry.verifiedPurchase ? <UserRoundCheck className="w-3.5 h-3.5" /> : <HelpCircle className="w-3.5 h-3.5" />}
                      {entry.verifiedPurchase ? t('verifiedBuyer') : t('anonymousConsumer')}
                    </span>
                  </div>
                  {entry.comment && <p className="mt-2 text-sm text-gray-700">{entry.comment}</p>}
                  <p className="mt-1 text-[11px] text-gray-500">
                    {entry.issueType && entry.issueType !== 'none' ? `${t('issueType')}: ${entry.issueType}` : t('issueNone')}
                    {entry.createdAt ? ` · ${formatShortDate(entry.createdAt, language)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500 mb-5">{t('noFeedback')}</p>
          )}

          <form onSubmit={submitFeedback} className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3">
            <h3 className="font-bold text-gray-900">{t('shareFeedback')}</h3>
            <RatingPicker value={rating} onChange={setRating} label={t('overallRating')} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <RatingPicker value={freshnessRating} onChange={setFreshnessRating} label={t('freshnessRating')} optionalLabel={t('optional')} compact />
              <RatingPicker value={packagingRating} onChange={setPackagingRating} label={t('packagingRating')} optionalLabel={t('optional')} compact />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-800 block mb-1">{t('issueType')}</label>
              <select
                value={issueType}
                onChange={(event) => setIssueType(event.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="none">{t('issueNone')}</option>
                <option value="freshness">{t('issueFreshness')}</option>
                <option value="packaging">{t('issuePackaging')}</option>
                <option value="authenticity">{t('issueAuthenticity')}</option>
                <option value="recall">{t('issueRecall')}</option>
                <option value="other">{t('issueOther')}</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-800 block mb-1">{t('comment')}</label>
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder={t('commentPlaceholder')}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {isAuthenticated && (
              <div>
                <label className="text-sm font-semibold text-gray-800 block mb-1">{t('orderId')}</label>
                <input
                  value={orderId}
                  onChange={(event) => setOrderId(event.target.value)}
                  placeholder="ORD-..."
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="mt-1 text-[11px] text-gray-500">{t('orderIdHelp')}</p>
              </div>
            )}
            {!isAuthenticated && (
              <p className="text-xs text-gray-600">
                <Link to="/login" className="font-semibold text-emerald-800 underline">
                  {t('loginForVerified')}
                </Link>
              </p>
            )}
            {feedbackMessage && (
              <div className="rounded-lg border border-emerald-200 bg-white p-3 text-sm text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {feedbackMessage}
              </div>
            )}
            {feedbackError && (
              <div className="rounded-lg border border-red-200 bg-white p-3 text-sm text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {feedbackError}
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Star className="w-4 h-4" />}
              {t('submitFeedback')}
            </button>
          </form>
        </section>

        {passport.recall?.records?.length > 0 && (
          <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <SectionTitle icon={ShieldAlert} title={t('activeRecall')} subtitle={t('recallResolutionNote')} />
            <div className="space-y-2">
              {passport.recall.records.map((record) => (
                <div key={record.id} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${record.status === 'Active' ? 'bg-red-100 text-red-800' : 'bg-gray-200 text-gray-700'}`}>
                      {record.status}
                    </span>
                    <span className="text-[11px] font-semibold text-gray-600">{record.severity}</span>
                    <span className="text-[11px] text-gray-500">{formatDate(record.issuedAt, language)}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-gray-900">{record.reason}</p>
                  <p className="text-sm text-gray-600">{record.consumerMessage}</p>
                  {record.resolution && <p className="mt-1 text-xs text-gray-600">{t('recallResolution')}: {record.resolution}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        <EcoSummary sustainability={passport.sustainability} language={language} />

        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-slate-700 flex-shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-slate-900">{t('trust')}</h2>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                {passport.disclaimers.map((disclaimer) => (
                  <li key={disclaimer}>{disclaimer}</li>
                ))}
                <li>{t('publicDataNote')}</li>
              </ul>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 print:hidden">
          <Link to="/scan" className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800">
            <QrCode className="w-4 h-4" />
            {t('scanAnother')}
          </Link>
          <a href="#feedback" className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
            <AlertTriangle className="w-4 h-4" />
            {t('reportIssue')}
          </a>
        </div>
      </main>
    </div>
  );
};

export default PassportPage;
