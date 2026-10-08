import React, { useEffect, useState } from 'react';
import { CreditCard, Mail, Phone, User, Building2, ShieldCheck } from 'lucide-react';
import Modal from './Modal';

const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
};

const PaymentCheckoutModal = ({
  isOpen,
  title,
  stageLabel,
  amount,
  payeeName,
  payeeRole,
  paymentMode = 'Razorpay',
  processing = false,
  initialValues,
  onClose,
  onProceed,
}) => {
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phoneNumber: '',
    organization: '',
    paymentNote: '',
  });

  useEffect(() => {
    if (!isOpen) return;

    setFormData({
      fullName: initialValues?.fullName || '',
      email: initialValues?.email || '',
      phoneNumber: initialValues?.phoneNumber || '',
      organization: initialValues?.organization || '',
      paymentNote: initialValues?.paymentNote || '',
    });
  }, [isOpen, initialValues]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (typeof onProceed === 'function') {
      onProceed(formData);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title || 'Proceed with Payment'} size="lg">
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Payment Review</p>
              <h3 className="mt-1 text-2xl font-bold text-slate-900">{stageLabel || 'Payment Details'}</h3>
              <p className="mt-1 text-sm text-slate-600">
                Fill in your details below, then continue to the secure payment gateway.
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-right border border-emerald-100">
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Amount</p>
              <p className="text-xl font-extrabold text-emerald-700">{formatCurrency(amount)}</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">Pay To</p>
              <p className="mt-1 font-semibold text-slate-900">{payeeName || 'N/A'}</p>
              <p className="text-xs text-slate-500">{payeeRole || 'Recipient'}</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">Gateway</p>
              <p className="mt-1 font-semibold text-slate-900">{paymentMode}</p>
              <p className="text-xs text-slate-500">Secure checkout via Razorpay UI</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">Stage</p>
              <p className="mt-1 font-semibold text-slate-900">{stageLabel || 'Payment'}</p>
              <p className="text-xs text-slate-500">Details are used for payment prefill</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field
              label="Full Name"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              icon={User}
              placeholder="Enter payer name"
              required
            />
            <Field
              label="Email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              icon={Mail}
              placeholder="name@example.com"
              type="email"
              required
            />
            <Field
              label="Phone Number"
              name="phoneNumber"
              value={formData.phoneNumber}
              onChange={handleChange}
              icon={Phone}
              placeholder="10-digit mobile number"
              required
            />
            <Field
              label="Organization"
              name="organization"
              value={formData.organization}
              onChange={handleChange}
              icon={Building2}
              placeholder="Company / farm / business name"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">Payment Note</label>
            <textarea
              name="paymentNote"
              value={formData.paymentNote}
              onChange={handleChange}
              rows={3}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              placeholder="Optional note for this payment"
            />
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0" />
              <p>
                Card, UPI, and netbanking details are entered inside the secure Razorpay checkout. This form only
                collects payer identity and payment context.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={processing}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              <CreditCard className="h-4 w-4" />
              {processing ? 'Opening Payment...' : 'Proceed to Secure Payment'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};

const Field = ({ label, icon: Icon, ...props }) => (
  <div>
    <label className="mb-2 block text-sm font-semibold text-slate-700">{label}</label>
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        {...props}
        className="w-full rounded-xl border border-slate-300 px-10 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </div>
  </div>
);

export default PaymentCheckoutModal;