import React, { useEffect, useState } from 'react';
import { BadgeCheck, Building2, Save, Send, ShieldAlert } from 'lucide-react';
import { financeProfileAPI } from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, shortAddress } from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const fields = [
  { name: 'organizationName', label: 'Organization name', required: true },
  { name: 'registrationNumber', label: 'Registration number', required: true },
  { name: 'licenseNumber', label: 'Lending licence number' },
  { name: 'contactNumber', label: 'Contact number', required: true },
  { name: 'address', label: 'Registered address', required: true, full: true },
  { name: 'city', label: 'City', required: true },
  { name: 'state', label: 'State', required: true },
  { name: 'pincode', label: 'Pincode', required: true },
];

const FinanceProfile = () => {
  const { token, applyAuth } = useAuth();
  const [form, setForm] = useState({});
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const applyUser = (user) => {
    setMeta({ user, stats: meta?.stats });
    setForm({
      organizationName: user.financierProfile?.organizationName || '',
      registrationNumber: user.financierProfile?.registrationNumber || '',
      licenseNumber: user.financierProfile?.licenseNumber || '',
      contactNumber: user.financierProfile?.contactNumber || '',
      address: user.financierProfile?.address || '',
      city: user.financierProfile?.city || '',
      state: user.financierProfile?.state || '',
      pincode: user.financierProfile?.pincode || '',
    });
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeProfileAPI.get();
      setMeta(payload.data);
      const user = payload.data.user;
      setForm({
        organizationName: user.financierProfile?.organizationName || '',
        registrationNumber: user.financierProfile?.registrationNumber || '',
        licenseNumber: user.financierProfile?.licenseNumber || '',
        contactNumber: user.financierProfile?.contactNumber || '',
        address: user.financierProfile?.address || '',
        city: user.financierProfile?.city || '',
        state: user.financierProfile?.state || '',
        pincode: user.financierProfile?.pincode || '',
      });
    } catch (requestError) {
      setError(requestError.message || 'Could not load organization profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (submitForVerification = false) => {
    setBusy(submitForVerification ? 'submit' : 'save');
    setError('');
    setMessage('');
    try {
      const payload = await financeProfileAPI.update({ ...form, submitForVerification });
      const updatedUser = payload.data.user;
      applyUser(updatedUser);
      if (token) applyAuth(token, { ...updatedUser, id: updatedUser.id || updatedUser._id });
      setMessage(
        submitForVerification
          ? 'Profile submitted for administrator verification.'
          : 'Organization profile saved.'
      );
    } catch (requestError) {
      setError(requestError.message || 'Could not save organization profile');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <LoadingBlock label="Loading organization profile..." />;
  if (error && !meta) return <ErrorBlock message={error} onRetry={load} />;

  const user = meta?.user || {};
  const profile = user.financierProfile || {};
  const completion = profile.completionPercentage || 0;

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title={profile.organizationName || user.name || 'Financier profile'}
        description="Your organization must be verified by an administrator before you can send loan offers."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => save(false)}
              disabled={Boolean(busy)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {busy === 'save' ? 'Saving...' : 'Save'}
            </button>
            <button
              onClick={() => save(true)}
              disabled={Boolean(busy)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {busy === 'submit' ? 'Submitting...' : 'Submit for verification'}
            </button>
          </div>
        }
      />

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}
      {message && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Verification"
          value={profile.verificationStatus || 'NotSubmitted'}
          hint={profile.verifiedAt ? `Reviewed ${formatDate(profile.verifiedAt)}` : 'Awaiting review'}
          icon={BadgeCheck}
          tone={profile.verificationStatus === 'Verified' ? 'emerald' : 'amber'}
        />
        <StatCard
          label="Profile completion"
          value={`${completion}%`}
          hint="Complete all required fields"
          icon={Building2}
          tone="sky"
        />
        <StatCard
          label="Loans created"
          value={meta?.stats?.loanCount || 0}
          hint="Across your organization"
          icon={Building2}
          tone="slate"
        />
        <StatCard
          label="Wallet"
          value={shortAddress(user.walletAddress)}
          hint={user.email}
          icon={ShieldAlert}
          tone="emerald"
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Organization details"
          description="These details are shown to farmers considering your offers."
          className="xl:col-span-2"
        >
          <div className="p-5 grid sm:grid-cols-2 gap-4">
            {fields.map((field) => (
              <label key={field.name} className={field.full ? 'sm:col-span-2' : ''}>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {field.label}
                  {field.required && <span className="text-rose-500"> *</span>}
                </span>
                <input
                  value={form[field.name] || ''}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>
            ))}
          </div>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Verification status">
            <div className="p-5 space-y-3 text-sm">
              <StatusBadge status={profile.verificationStatus || 'NotSubmitted'} />
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span>Profile completion</span>
                  <span>{completion}%</span>
                </div>
                <ProgressBar value={completion} tone={completion >= 70 ? 'emerald' : 'amber'} />
              </div>
              {profile.verificationNotes && (
                <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {profile.verificationNotes}
                </p>
              )}
              <p className="text-xs text-slate-500">
                Changing the registration number or licence resets verification to Pending.
              </p>
            </div>
          </SectionCard>

          <SectionCard title="Account">
            <div className="p-5 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Name</span>
                <span className="font-semibold">{user.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Email</span>
                <span className="font-semibold">{user.email}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Wallet</span>
                <span className="font-mono text-xs">{shortAddress(user.walletAddress)}</span>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
};

export default FinanceProfile;
