import React from 'react';
import { CalendarDays, Info, Leaf, Link2, ListChecks } from 'lucide-react';

const en = {
  title: 'Environmental footprint',
  subtitle: 'Record-based estimate. Not a certification or a full life-cycle assessment.',
  unavailable: 'No finalized sustainability assessment is available for this batch.',
  total: 'Recorded emissions total',
  intensity: 'Intensity',
  coverage: 'Data coverage',
  quality: 'Data quality',
  boundary: 'Calculation boundary',
  excluded: 'Not included',
  breakdown: 'Breakdown by category',
  records: 'records',
  recommendations: 'Suggested next steps',
  blockchain: 'Blockchain evidence',
  hash: 'Assessment hash',
  computedAt: 'Computed',
  confidence: 'confidence',
  disclaimer: 'Read this before trusting the numbers',
  originMix: 'Data origin mix',
  notAnchored: 'Off-chain only',
  noIntensity: 'Not enough data',
};

const ta = {
  title: 'சுற்றுச்சூழல் தடம்',
  subtitle: 'பதிவுகளை அடிப்படையாகக் கொண்ட மதிப்பீடு. இது சான்றிதழ் அல்ல, முழு வாழ்க்கைச் சுழற்சி மதிப்பீடும் அல்ல.',
  unavailable: 'இந்த தொகுப்புக்கு இறுதி செய்யப்பட்ட சுற்றுச்சூழல் மதிப்பீடு இல்லை.',
  total: 'பதிவு செய்யப்பட்ட மொத்த உமிழ்வு',
  intensity: 'தீவிரம்',
  coverage: 'தரவு பரப்பு',
  quality: 'தரவு தரம்',
  boundary: 'கணக்கீட்டு எல்லை',
  excluded: 'சேர்க்கப்படவில்லை',
  breakdown: 'வகை வாரியான பிரிவு',
  records: 'பதிவுகள்',
  recommendations: 'பரிந்துரைக்கப்பட்ட அடுத்த படிகள்',
  blockchain: 'பிளாக்செயின் ஆதாரம்',
  hash: 'மதிப்பீட்டு ஹாஷ்',
  computedAt: 'கணக்கிடப்பட்டது',
  confidence: 'நம்பிக்கை',
  disclaimer: 'எண்களை நம்பும் முன் இதைப் படியுங்கள்',
  originMix: 'தரவு மூல கலவை',
  notAnchored: 'ஆஃப்-செயின் மட்டும்',
  noIntensity: 'போதுமான தரவு இல்லை',
};

const dictionaries = { en, ta };

const formatNumber = (value, language) => {
  if (value === null || value === undefined) return '-';
  const number = Number(value);
  if (!Number.isFinite(number)) return '-';
  return number.toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    maximumFractionDigits: 3,
  });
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

const EcoSummary = ({ sustainability, language = 'en' }) => {
  const t = (key, fallback) => dictionaries[language]?.[key] || dictionaries.en[key] || fallback || key;
  const data = sustainability || { available: false };

  if (!data.available) {
    return (
      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <SectionTitle icon={Leaf} title={t('title')} subtitle={t('subtitle')} />
        <p className="text-sm text-gray-600">{data.message || t('unavailable')}</p>
        {data.disclaimer && <p className="mt-2 text-xs text-gray-500">{data.disclaimer}</p>}
      </section>
    );
  }

  const blockchain = data.blockchain || {};
  const originMix = data.dataQuality?.originBreakdown || {};

  return (
    <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
      <SectionTitle icon={Leaf} title={t('title')} subtitle={t('subtitle')} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-emerald-50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">{t('total')}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {formatNumber(data.totals?.kgCo2e, language)}
            <span className="ml-1 text-sm font-semibold text-emerald-800">kg CO2e</span>
          </p>
          <p className="text-xs text-emerald-800">
            {formatNumber(data.totals?.tCo2e, language)} t CO2e
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('intensity')}</p>
          <p className="mt-1 text-sm font-semibold text-gray-900 break-words">
            {data.intensity?.value === null || data.intensity?.value === undefined
              ? t('noIntensity')
              : `${formatNumber(data.intensity.value, language)} ${data.intensity.unit || ''}`.trim()}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('coverage')}</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">
            {formatNumber(data.coverage?.percent, language)}%
          </p>
          <p className="text-xs text-gray-500">
            {data.coverage?.accountedRecords || 0}/{data.coverage?.recordCount || 0} {t('records')}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('quality')}</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">
            {formatNumber(data.dataQuality?.score, language)}/100 ({data.dataQuality?.confidence || 'low'} {t('confidence')})
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {t('originMix')}:{' '}
            {Object.entries(originMix).length
              ? Object.entries(originMix)
                  .map(([origin, count]) => `${origin} ${count}`)
                  .join(' · ')
              : '-'}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('boundary')}</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">{data.boundary?.label}</p>
          {Array.isArray(data.boundary?.excluded) && data.boundary.excluded.length > 0 && (
            <p className="mt-1 text-xs text-gray-500">
              {t('excluded')}: {data.boundary.excluded.join(', ')}
            </p>
          )}
        </div>
      </div>

      {Array.isArray(data.breakdown) && data.breakdown.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('breakdown')}</p>
          <div className="mt-2 space-y-1.5">
            {data.breakdown.map((entry) => (
              <div key={entry.category} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2">
                <span className="text-sm capitalize text-gray-700">{entry.category}</span>
                <span className="text-sm font-semibold text-gray-900">
                  {formatNumber(entry.emissionsKgCo2e, language)} kg CO2e
                  <span className="ml-1 text-xs font-normal text-gray-500">
                    ({entry.recordCount} {t('records')})
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {Array.isArray(data.recommendations) && data.recommendations.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <ListChecks className="w-3.5 h-3.5" />
            {t('recommendations')}
          </div>
          <ul className="mt-2 space-y-1.5 text-sm text-gray-700 list-disc pl-5">
            {data.recommendations.map((recommendation, index) => (
              <li key={index}>{recommendation}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <Link2 className="w-3.5 h-3.5" />
          {t('blockchain')}
        </div>
        <p className="mt-1 text-sm text-slate-800">{blockchain.message || t('notAnchored')}</p>
        {blockchain.note && <p className="mt-1 text-xs text-slate-600">{blockchain.note}</p>}
        {Array.isArray(blockchain.relatedBatchTxHashes) && blockchain.relatedBatchTxHashes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {blockchain.relatedBatchTxHashes.map((hash) => (
              <span key={hash} title={hash} className="rounded-md bg-white border border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-600">
                {hash.slice(0, 12)}...{hash.slice(-8)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="w-3.5 h-3.5" />
          {t('computedAt')}: {formatDate(data.computedAt, language)}
        </span>
        {data.assessmentHash && (
          <span className="font-mono break-all">
            {t('hash')}: {data.assessmentHash.slice(0, 24)}...
          </span>
        )}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <Info className="w-4 h-4 text-amber-700 mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-xs font-semibold text-amber-900">{t('disclaimer')}</p>
          {(data.disclaimers || [data.disclaimer]).filter(Boolean).map((disclaimer) => (
            <p key={disclaimer} className="mt-1 text-xs text-amber-900">
              {disclaimer}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
};

export default EcoSummary;
