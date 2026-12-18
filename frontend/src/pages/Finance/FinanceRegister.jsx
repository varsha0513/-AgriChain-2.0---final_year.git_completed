import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Building2, Loader2, Wallet } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBlockchain } from '../../context/BlockchainContext';

const initialForm = {
  name: '',
  email: '',
  password: '',
  walletAddress: '',
  organizationName: '',
  registrationNumber: '',
  licenseNumber: '',
  contactNumber: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
};

const FinanceRegister = () => {
  const { registerFinance } = useAuth();
  const { account, connected, connectWallet } = useBlockchain();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (field) => (event) =>
    setForm((previous) => ({ ...previous, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    const payload = {
      ...form,
      walletAddress: form.walletAddress || account || '',
      contactNumber: form.contactNumber,
    };
    const result = await registerFinance(payload);
    if (result.success) {
      navigate('/finance/profile');
    } else {
      setError(result.message);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-100 py-10 px-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-4xl mx-auto"
      >
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-950 text-emerald-300 flex items-center justify-center">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Register a lending organization</h1>
              <p className="text-sm text-slate-500">Profiles are reviewed by an administrator.</p>
            </div>
          </div>
          <Link to="/finance/login" className="text-sm font-semibold text-emerald-700 hover:underline">
            Already registered?
          </Link>
        </div>

        <form onSubmit={submit} className="rounded-3xl bg-white shadow-xl border border-slate-200 p-6 sm:p-8 space-y-7">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <section>
            <h2 className="font-semibold text-slate-900 mb-4">Sign-in details</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Contact name" value={form.name} onChange={update('name')} required />
              <Field label="Work email" type="email" value={form.email} onChange={update('email')} required />
              <Field label="Password" type="password" value={form.password} onChange={update('password')} required minLength={6} />
              <div>
                <span className="text-sm font-medium text-slate-700">Organization wallet</span>
                <div className="mt-1.5 flex gap-2">
                  <input
                    required
                    value={form.walletAddress || account || ''}
                    onChange={update('walletAddress')}
                    placeholder="0x..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-100"
                  />
                  <button
                    type="button"
                    onClick={connectWallet}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-medium text-white"
                  >
                    <Wallet className="w-4 h-4" />
                    {connected ? 'Change' : 'Connect'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-semibold text-slate-900 mb-4">Organization profile</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Organization name" value={form.organizationName} onChange={update('organizationName')} required />
              <Field label="Registration number" value={form.registrationNumber} onChange={update('registrationNumber')} />
              <Field label="NBFC / license number" value={form.licenseNumber} onChange={update('licenseNumber')} />
              <Field label="Contact number" value={form.contactNumber} onChange={update('contactNumber')} />
              <Field label="City" value={form.city} onChange={update('city')} />
              <Field label="State" value={form.state} onChange={update('state')} />
              <Field label="PIN code" value={form.pincode} onChange={update('pincode')} />
              <div className="sm:col-span-2">
                <Field label="Registered address" value={form.address} onChange={update('address')} />
              </div>
            </div>
          </section>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600">
            <strong className="text-slate-800">Prototype notice:</strong> this portal uses local
            test-ledger amounts only. Registration creates a <em>pending</em> financier profile;
            no real money or credit is provided.
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
            Submit organization for verification
          </button>
        </form>
      </motion.div>
    </div>
  );
};

const Field = ({ label, ...props }) => (
  <label className="block">
    <span className="text-sm font-medium text-slate-700">{label}</span>
    <input
      {...props}
      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-100"
    />
  </label>
);

export default FinanceRegister;
