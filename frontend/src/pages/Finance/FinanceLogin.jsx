import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Landmark, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const FinanceLogin = () => {
  const { user, loginFinance } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user?.role === 'Financier' || user?.role === 'Admin') navigate('/finance', { replace: true });
    else if (user?.role === 'Farmer') navigate('/finance/farmer', { replace: true });
  }, [user, navigate]);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    const result = await loginFinance(form.email, form.password);
    if (result.success) {
      navigate(result.user.role === 'Farmer' ? '/finance/farmer' : '/finance');
    } else {
      setError(result.message);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(16,185,129,0.22),transparent_35%),radial-gradient(circle_at_85%_70%,rgba(56,189,248,0.14),transparent_35%)]" />
      <div className="relative grid lg:grid-cols-2 min-h-screen">
        <div className="hidden lg:flex flex-col justify-between p-12 xl:p-16">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-400 text-slate-950 flex items-center justify-center text-2xl font-black">
              A
            </div>
            <div>
              <p className="text-xl font-bold">AgriChain Finance</p>
              <p className="text-xs uppercase tracking-[0.22em] text-emerald-300">
                Agricultural credit infrastructure
              </p>
            </div>
          </div>

          <div className="max-w-xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="w-4 h-4" /> Local test ledger — no real funds
            </p>
            <h1 className="mt-7 text-5xl xl:text-6xl font-black leading-[1.05]">
              Finance the next harvest with verifiable cash flows.
            </h1>
            <p className="mt-5 text-lg text-slate-300 leading-relaxed">
              Evaluate farmer financial health using on-chain crop-sale evidence,
              transparent repayment math, and a microloan lifecycle recorded on a local
              Hardhat chain.
            </p>
            <div className="mt-10 grid sm:grid-cols-3 gap-4">
              {[
                ['30%', 'Revenue consistency'],
                ['25%', 'Profitability'],
                ['20%', 'Repayment record'],
              ].map(([value, label]) => (
                <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-2xl font-bold text-emerald-300">{value}</p>
                  <p className="text-xs text-slate-400 mt-1">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="text-sm text-slate-500">
            Prototype scoring is deterministic and advisory. It is not a credit-bureau score.
          </p>
        </div>

        <div className="flex items-center justify-center px-5 py-12 lg:bg-white lg:text-slate-900">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md"
          >
            <div className="lg:hidden flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-2xl bg-emerald-400 text-slate-950 flex items-center justify-center font-black text-xl">
                A
              </div>
              <div>
                <p className="font-bold text-lg">AgriChain Finance</p>
                <p className="text-xs text-emerald-700">Independent credit portal</p>
              </div>
            </div>

            <div className="rounded-[2rem] bg-white text-slate-900 shadow-2xl shadow-black/20 p-7 sm:p-9">
              <div className="w-12 h-12 rounded-2xl bg-slate-900 text-emerald-300 flex items-center justify-center">
                <Landmark className="w-6 h-6" />
              </div>
              <h2 className="mt-5 text-3xl font-bold">Finance portal sign in</h2>
              <p className="mt-2 text-sm text-slate-500">
                Verified financiers and administrators only. Farmers should sign in from the
                main AgriChain app.
              </p>

              {error && (
                <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {error}
                </div>
              )}

              <form onSubmit={submit} className="mt-6 space-y-4">
                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Email</span>
                  <div className="relative mt-1.5">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(event) => setForm({ ...form, email: event.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-100"
                      placeholder="finance@organization.in"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Password</span>
                  <div className="relative mt-1.5">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={form.password}
                      onChange={(event) => setForm({ ...form, password: event.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-100"
                      placeholder="••••••••"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
                  Enter finance workspace
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-500">
                New lending partner?{' '}
                <Link to="/finance/register" className="font-semibold text-emerald-700 hover:underline">
                  Register your organization
                </Link>
              </p>
            </div>

            <p className="mt-5 text-center text-xs text-slate-400 lg:text-slate-500">
              <Link to="/login" className="hover:text-emerald-600">
                AgriChain main app
              </Link>{' '}
              · Local Hardhat chain · Test ledger only
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default FinanceLogin;
