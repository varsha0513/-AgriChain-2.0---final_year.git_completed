import React from 'react';
import { Loader2 } from 'lucide-react';
import { humanize, statusTone } from '../../utils/financeFormat';

export const PageHeader = ({ eyebrow, title, description, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
    <div>
      {eyebrow && (
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
          {eyebrow}
        </p>
      )}
      <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">{title}</h1>
      {description && <p className="mt-2 text-sm text-slate-500 max-w-3xl">{description}</p>}
    </div>
    {action}
  </div>
);

export const StatCard = ({ label, value, hint, icon: Icon, tone = 'emerald' }) => {
  const tones = {
    emerald: 'bg-emerald-500 text-slate-950',
    slate: 'bg-slate-900 text-white',
    sky: 'bg-sky-500 text-white',
    amber: 'bg-amber-400 text-slate-950',
    rose: 'bg-rose-500 text-white',
  };
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 break-words">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        {Icon && (
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tones[tone] || tones.emerald}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
};

export const SectionCard = ({ title, description, action, children, className = '' }) => (
  <section className={`rounded-2xl bg-white border border-slate-200 shadow-sm ${className}`}>
    {(title || action) && (
      <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
        <div>
          {title && <h2 className="font-semibold text-slate-900">{title}</h2>}
          {description && <p className="text-sm text-slate-500 mt-1">{description}</p>}
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

export const StatusBadge = ({ status }) => (
  <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(status)}`}>
    {humanize(status || 'Unknown')}
  </span>
);

export const EmptyState = ({ title, description, action }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
    <p className="font-semibold text-slate-700">{title}</p>
    {description && <p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingBlock = ({ label = 'Loading finance data...' }) => (
  <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-slate-500">
    <Loader2 className="w-5 h-5 animate-spin" />
    <span className="text-sm">{label}</span>
  </div>
);

export const ErrorBlock = ({ message, onRetry }) => (
  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
    <p className="font-semibold">Something went wrong</p>
    <p className="mt-1">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="mt-3 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white"
      >
        Try again
      </button>
    )}
  </div>
);

export const ProgressBar = ({ value = 0, tone = 'emerald' }) => {
  const tones = {
    emerald: 'bg-emerald-500',
    sky: 'bg-sky-500',
    amber: 'bg-amber-400',
    rose: 'bg-rose-500',
  };
  return (
    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
      <div
        className={`h-full rounded-full ${tones[tone] || tones.emerald}`}
        style={{ width: `${Math.max(0, Math.min(100, Number(value) || 0))}%` }}
      />
    </div>
  );
};
