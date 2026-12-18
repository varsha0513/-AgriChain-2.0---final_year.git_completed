import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { financeAdminAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, shortAddress } from '../../utils/financeFormat';

const FinanceAdminVerification = () => {
  const [financiers, setFinanciers] = useState([]);
  const [status, setStatus] = useState('Pending');
  const [notes, setNotes] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeAdminAPI.listFinanciers(
        status === 'All' ? {} : { status }
      );
      setFinanciers(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load financier verification queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const review = async (financier, decision) => {
    setBusy(financier.id || financier._id);
    setError('');
    setMessage('');
    try {
      await financeAdminAPI.review(financier.id || financier._id, {
        status: decision,
        notes: notes[financier.id || financier._id] || '',
      });
      setMessage(`${financier.name} ${decision.toLowerCase()}.`);
      await load();
    } catch (requestError) {
      setError(requestError.message || 'Could not review this financier');
    } finally {
      setBusy('');
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Financier verification"
        description="Review organization details and verify lenders before they can act on farmer applications. Verification is a manual admin decision."
        action={
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
          >
            {['Pending', 'Verified', 'Rejected', 'NotSubmitted', 'All'].map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        }
      />

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}
      {message && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {loading ? (
        <LoadingBlock label="Loading verification queue..." />
      ) : financiers.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Queue is clear"
          description="No financier organizations match this status."
        />
      ) : (
        <div className="space-y-4">
          {financiers.map((financier) => {
            const profile = financier.financierProfile || {};
            const id = financier.id || financier._id;
            return (
              <SectionCard
                key={id}
                title={profile.organizationName || financier.name}
                description={`${financier.email} · Wallet ${shortAddress(financier.walletAddress)}`}
                action={<StatusBadge status={profile.verificationStatus || 'NotSubmitted'} />}
              >
                <div className="p-5">
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Registration</p>
                      <p className="font-semibold">{profile.registrationNumber || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Licence</p>
                      <p className="font-semibold">{profile.licenseNumber || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Contact</p>
                      <p className="font-semibold">{profile.contactNumber || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Completion</p>
                      <p className="font-semibold">{profile.completionPercentage || 0}%</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-slate-500">Address</p>
                      <p className="font-semibold">
                        {[profile.address, profile.city, profile.state, profile.pincode]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Registered</p>
                      <p className="font-semibold">{formatDate(financier.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Reviewed</p>
                      <p className="font-semibold">{formatDate(profile.verifiedAt)}</p>
                    </div>
                  </div>

                  {profile.verificationNotes && (
                    <p className="mt-4 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-slate-600">
                      Current notes: {profile.verificationNotes}
                    </p>
                  )}

                  <div className="mt-4 flex flex-col lg:flex-row gap-3 lg:items-end">
                    <label className="flex-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Reviewer notes
                      </span>
                      <input
                        value={notes[id] || ''}
                        onChange={(event) =>
                          setNotes((current) => ({ ...current, [id]: event.target.value }))
                        }
                        placeholder="Optional notes for the financier"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => review(financier, 'Verified')}
                        disabled={Boolean(busy)}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Verify
                      </button>
                      <button
                        onClick={() => review(financier, 'Rejected')}
                        disabled={Boolean(busy)}
                        className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        <XCircle className="w-4 h-4" /> Reject
                      </button>
                    </div>
                  </div>
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default FinanceAdminVerification;
