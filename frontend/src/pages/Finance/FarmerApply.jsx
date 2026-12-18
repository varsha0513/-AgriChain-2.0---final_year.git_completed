import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Info, Send, Sprout } from 'lucide-react';
import {
  financeApplicationAPI,
  financeConsentAPI,
  financeFarmerAPI,
} from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
} from '../../components/finance/FinanceUI';
import LoanCalculator from '../../components/finance/LoanCalculator';
import { formatPaise, humanize } from '../../utils/financeFormat';

const purposes = [
  'SeedsAndInputs',
  'Equipment',
  'Irrigation',
  'Labour',
  'Storage',
  'Transport',
  'Other',
];
const frequencies = ['Monthly', 'Quarterly', 'Seasonal', 'Harvest'];

const purposeLabels = {
  SeedsAndInputs: 'Seeds & inputs',
  Equipment: 'Equipment',
  Irrigation: 'Irrigation',
  Labour: 'Labour',
  Storage: 'Storage',
  Transport: 'Transport',
  Other: 'Other',
};

const FarmerApply = () => {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);
  const [financiers, setFinanciers] = useState([]);
  const [form, setForm] = useState({
    amountRupees: '',
    purpose: 'SeedsAndInputs',
    purposeNotes: '',
    cropSeason: '',
    expectedSaleDate: '',
    durationMonths: '12',
    repaymentFrequency: 'Monthly',
    financierId: '',
  });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [dashboardPayload, financiersPayload] = await Promise.all([
          financeFarmerAPI.farmerDashboard(),
          financeConsentAPI.verifiedFinanciers(),
        ]);
        setDashboard(dashboardPayload.data);
        setFinanciers(financiersPayload.data || []);
      } catch (requestError) {
        setError(requestError.message || 'Could not prepare the application form');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const blockedReason = useMemo(() => {
    if (!dashboard) return '';
    if (dashboard.summary?.activeLoan) {
      return `You already have an in-progress loan (${dashboard.summary.activeLoan.loanId}).`;
    }
    if (dashboard.summary?.pendingApplications > 0) {
      return 'You already have an open application. Finish or withdraw it before applying again.';
    }
    return '';
  }, [dashboard]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setSubmitError('');
    setBusy(true);
    try {
      const payload = await financeApplicationAPI.create({
        requestedAmountPaise: Math.round(Number(form.amountRupees) * 100),
        purpose: form.purpose,
        purposeNotes: form.purposeNotes,
        cropSeason: form.cropSeason,
        expectedSaleDate: form.expectedSaleDate || undefined,
        durationMonths: Number(form.durationMonths),
        repaymentFrequency: form.repaymentFrequency,
        financierId: form.financierId || undefined,
      });
      navigate(`/finance/applications/${payload.data._id}`);
    } catch (requestError) {
      setSubmitError(requestError.message || 'Could not submit the application');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingBlock label="Preparing application form..." />;
  if (error) return <ErrorBlock message={error} />;

  const amountPaise = Math.round(Number(form.amountRupees) * 100);

  return (
    <div>
      <PageHeader
        eyebrow="Request financing"
        title="Apply for agricultural credit"
        description="Submit a request using your verified on-platform financial profile. You control who sees your data and which offer to accept."
      />

      {blockedReason && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-3">
          <Info className="w-5 h-5 mt-0.5 shrink-0" />
          <p>{blockedReason}</p>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4 mb-4">
        <StatCard
          label="Health estimate"
          value={dashboard?.currentScore?.score ?? 'N/A'}
          hint={humanize(dashboard?.currentScore?.band || 'InsufficientData')}
          icon={Sprout}
          tone="emerald"
        />
        <StatCard
          label="Recommended ceiling"
          value={formatPaise(
            dashboard?.currentScore?.eligibility?.recommendedMaxPrincipalPaise || 0
          )}
          hint="Prototype guideline only"
          icon={Info}
          tone="sky"
        />
        <StatCard
          label="Verified financiers"
          value={financiers.length}
          hint="You may share with one now"
          icon={Sprout}
          tone="slate"
        />
      </div>

      <form onSubmit={submit} className="grid xl:grid-cols-3 gap-4">
        <SectionCard title="Request details" className="xl:col-span-2">
          <div className="p-5 grid sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Amount (INR) *
              </span>
              <input
                type="number"
                min="1"
                max="500000"
                required
                value={form.amountRupees}
                onChange={(event) => set('amountRupees', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="50000"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Purpose *
              </span>
              <select
                value={form.purpose}
                onChange={(event) => set('purpose', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {purposes.map((purpose) => (
                  <option key={purpose} value={purpose}>
                    {purposeLabels[purpose]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Duration (months) *
              </span>
              <input
                type="number"
                min="1"
                max="120"
                required
                value={form.durationMonths}
                onChange={(event) => set('durationMonths', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Repayment frequency
              </span>
              <select
                value={form.repaymentFrequency}
                onChange={(event) => set('repaymentFrequency', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {frequencies.map((frequency) => (
                  <option key={frequency} value={frequency}>
                    {frequency}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Crop season
              </span>
              <input
                value={form.cropSeason}
                onChange={(event) => set('cropSeason', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Kharif 2026"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Expected sale date
              </span>
              <input
                type="date"
                value={form.expectedSaleDate}
                onChange={(event) => set('expectedSaleDate', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Notes for lenders
              </span>
              <textarea
                rows={3}
                value={form.purposeNotes}
                onChange={(event) => set('purposeNotes', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Explain how the funds will be used and how you plan to repay."
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Share with a verified financier
              </span>
              <select
                value={form.financierId}
                onChange={(event) => set('financierId', event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="">Do not share yet</option>
                {financiers.map((financier) => (
                  <option key={financier._id} value={financier._id}>
                    {financier.financierProfile?.organizationName ||
                      financier.organization ||
                      financier.name}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs text-slate-500">
                Sharing grants the financier access to your verified financial profile for this
                application. You can revoke it from Data sharing.
              </p>
            </label>
          </div>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Indicative repayment">
            <div className="p-5">
              <LoanCalculator
                compact
                initialAmountPaise={amountPaise}
                initialDurationMonths={Number(form.durationMonths) || 12}
                onQuote={setQuote}
              />
            </div>
          </SectionCard>
          {submitError && <ErrorBlock message={submitError} />}
          <button
            type="submit"
            disabled={busy || Boolean(blockedReason)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {busy ? 'Submitting...' : 'Submit application'}
          </button>
          {quote && (
            <p className="text-xs text-slate-500 text-center">
              Indicative quote only. A financier must make an offer using their own terms, which you
              can accept or decline.
            </p>
          )}
        </div>
      </form>
    </div>
  );
};

export default FarmerApply;
