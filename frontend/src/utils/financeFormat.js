export const formatPaise = (value, options = {}) => {
  const paise = Number(value);
  if (!Number.isFinite(paise)) return '—';
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: options.maximumFractionDigits ?? 0,
  }).format(rupees);
};

export const formatNumber = (value) =>
  Number.isFinite(Number(value))
    ? new Intl.NumberFormat('en-IN').format(Number(value))
    : '—';

export const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const shortAddress = (value) =>
  value ? `${String(value).slice(0, 6)}...${String(value).slice(-4)}` : '—';

export const statusTone = (status = '') => {
  const normalized = String(status).toLowerCase();
  if (['active', 'completed', 'verified', 'paid', 'eligible', 'accepted'].includes(normalized)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (['rejected', 'defaulted', 'overdue', 'cancelled', 'insufficientdata', 'failed'].includes(normalized)) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (['pending', 'underreview', 'awaitingonchain', 'offeredonchain', 'acceptedonchain'].includes(normalized)) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (['funded', 'offered', 'offerreceived', 'offersreceived', 'submitted'].includes(normalized)) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-slate-50 text-slate-600 border-slate-200';
};

export const humanize = (value = '') =>
  String(value)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());

export const loanStatusLabel = (status) =>
  ({
    AwaitingOnChain: 'Awaiting chain setup',
    OfferedOnChain: 'Accept on wallet',
    AcceptedOnChain: 'Awaiting funding',
    Funded: 'Awaiting disbursement',
    Active: 'Repaying',
    Completed: 'Completed',
    Cancelled: 'Cancelled',
    Defaulted: 'Defaulted',
  }[status] || humanize(status));

export const purposeLabel = (purpose) =>
  ({
    SeedsAndInputs: 'Seeds & inputs',
    Equipment: 'Equipment',
    Irrigation: 'Irrigation',
    Labour: 'Labour',
    Storage: 'Storage',
    Transport: 'Transport',
    Other: 'Other',
  }[purpose] || humanize(purpose));
