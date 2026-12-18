import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, UserCheck } from 'lucide-react';
import { financeConsentAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, humanize, shortAddress } from '../../utils/financeFormat';

const scopes = ['FinancialProfile', 'HealthScore', 'Applications', 'LoanServicing'];

const scopeHelp = {
  FinancialProfile: 'Verified revenue, expenses, and farm profile',
  HealthScore: 'Prototype health estimate and factor breakdown',
  Applications: 'Loan applications and offer decisions',
  LoanServicing: 'Loan schedule, repayments, and servicing updates',
};

const FarmerConsents = () => {
  const [consents, setConsents] = useState([]);
  const [financiers, setFinanciers] = useState([]);
  const [form, setForm] = useState({
    financierId: '',
    scopes,
    expiresAt: '',
    notes: '',
  });
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [consentPayload, financierPayload] = await Promise.all([
        financeConsentAPI.list(),
        financeConsentAPI.verifiedFinanciers(),
      ]);
      setConsents(consentPayload.data || []);
      setFinanciers(financierPayload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load consent settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleScope = (scope) => {
    setForm((current) => ({
      ...current,
      scopes: current.scopes.includes(scope)
        ? current.scopes.filter((item) => item !== scope)
        : [...current.scopes, scope],
    }));
  };

  const grant = async (event) => {
    event.preventDefault();
    setBusy('grant');
    setFormError('');
    try {
      await financeConsentAPI.grant({
        financierId: form.financierId,
        scopes: form.scopes,
        expiresAt: form.expiresAt || undefined,
        notes: form.notes,
      });
      setForm({ financierId: '', scopes, expiresAt: '', notes: '' });
      await load();
    } catch (requestError) {
      setFormError(requestError.message || 'Could not grant consent');
    } finally {
      setBusy('');
    }
  };

  const revoke = async (consent) => {
    const financierId = consent.financier?._id || consent.financier;
    setBusy(financierId);
    setFormError('');
    try {
      await financeConsentAPI.revoke(financierId);
      await load();
    } catch (requestError) {
      setFormError(requestError.message || 'Could not revoke consent');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <LoadingBlock label="Loading consent settings..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader
        eyebrow="Data sharing"
        title="Consent controls"
        description="You decide which verified financiers can see your financial profile. Revoking consent immediately removes access."
      />

      {formError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {formError}
        </div>
      )}

      <div className="grid xl:grid-cols-3 gap-4">
        <SectionCard title="Grant access" description="Only verified financiers are listed.">
          <form onSubmit={grant} className="p-5 space-y-3">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Verified financier
              </span>
              <select
                required
                value={form.financierId}
                onChange={(event) => setForm((current) => ({ ...current, financierId: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="">Select an organization</option>
                {financiers.map((financier) => (
                  <option key={financier._id} value={financier._id}>
                    {financier.financierProfile?.organizationName ||
                      financier.organization ||
                      financier.name}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Data scopes
              </span>
              <div className="mt-2 space-y-2">
                {scopes.map((scope) => (
                  <label key={scope} className="flex items-start gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.scopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                      className="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>
                      <span className="font-medium">{humanize(scope)}</span>
                      <span className="block text-xs text-slate-500">{scopeHelp[scope]}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Expires on (optional)
              </span>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busy === 'grant' || form.scopes.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              <UserCheck className="w-4 h-4" />
              {busy === 'grant' ? 'Granting...' : 'Grant consent'}
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Consent history"
          description="Active and revoked grants"
          className="xl:col-span-2"
        >
          {consents.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={ShieldCheck}
                title="No consent records"
                description="Share your profile only when you are ready to explore financing."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {consents.map((consent) => {
                const financier = consent.financier || {};
                const name =
                  financier.financierProfile?.organizationName ||
                  financier.organization ||
                  financier.name ||
                  'Financier';
                const isActive = consent.status === 'Active';
                return (
                  <div key={consent._id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isActive ? <ShieldCheck className="w-5 h-5" /> : <ShieldOff className="w-5 h-5" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-slate-900">{name}</p>
                        <StatusBadge status={consent.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Granted {formatDate(consent.grantedAt)}
                        {consent.expiresAt ? ` · Expires ${formatDate(consent.expiresAt)}` : ''}
                        {consent.revokedAt ? ` · Revoked ${formatDate(consent.revokedAt)}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Scopes: {(consent.scopes || []).map(humanize).join(', ') || 'None'}
                      </p>
                      <p className="text-xs font-mono text-slate-400 mt-1">
                        {shortAddress(financier.walletAddress)}
                      </p>
                    </div>
                    {isActive && (
                      <button
                        onClick={() => revoke(consent)}
                        disabled={Boolean(busy)}
                        className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        {busy === String(financier._id || consent.financier) ? 'Revoking...' : 'Revoke'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export default FarmerConsents;
