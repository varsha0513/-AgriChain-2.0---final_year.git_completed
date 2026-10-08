import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Hash, Receipt } from 'lucide-react';
import Navbar from '../components/Navbar';

const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
};

const PaymentSuccessPage = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const state = location.state || {};
  const {
    batchId,
    stage,
    amount,
    paymentId,
    paymentMethod,
    paidAt,
    returnPath,
  } = state;

  if (!batchId || !stage) {
    return <Navigate to="/login" replace />;
  }

  const stageLabel = `${String(stage).charAt(0).toUpperCase()}${String(stage).slice(1)} Payment`;

  return (
    <div className="min-h-screen bg-emerald-50">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <section className="rounded-2xl border border-emerald-200 bg-white shadow-sm">
          <div className="border-b border-emerald-100 p-8 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle2 className="h-9 w-9 text-emerald-700" />
            </div>
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Payment Completed</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">{stageLabel} Successful</h1>
            <p className="mt-2 text-sm text-slate-600">Your transaction has been verified and recorded successfully.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
            <InfoCard label="Batch ID" value={batchId} mono />
            <InfoCard label="Amount Paid" value={formatCurrency(amount)} strong />
            <InfoCard label="Payment Method" value={paymentMethod || 'Razorpay / Mock Payment'} />
            <InfoCard label="Paid At" value={paidAt ? new Date(paidAt).toLocaleString('en-IN') : 'N/A'} />
            <InfoCard label="Transaction / Payment ID" value={paymentId || 'N/A'} mono icon={Hash} />
            <InfoCard label="Stage" value={stageLabel} icon={Receipt} />
          </div>

          <div className="flex justify-center border-t border-slate-100 p-6">
            <button
              type="button"
              onClick={() => navigate(returnPath || '/login', { state: { refreshAt: Date.now() } })}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Continue to Dashboard
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};

const InfoCard = ({ label, value, mono = false, strong = false, icon: Icon }) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className={`flex items-center gap-2 text-sm ${mono ? 'font-mono' : 'font-semibold'} ${strong ? 'text-emerald-700 font-bold' : 'text-slate-900'}`}>
      {Icon ? <Icon className="h-4 w-4 text-slate-400" /> : null}
      {value || 'N/A'}
    </p>
  </div>
);

export default PaymentSuccessPage;