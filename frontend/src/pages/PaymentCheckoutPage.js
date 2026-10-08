import React, { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, CreditCard, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { batchAPI } from '../services/api';

const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
};

const PaymentCheckoutPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const payload = location.state || {};
  const batchId = payload.batchId || '';
  const stage = payload.stage || '';
  const amount = Number(payload.amount || 0);
  const payeeName = payload.payeeName || 'Recipient';
  const payeeRole = payload.payeeRole || 'Partner';
  const returnPath = payload.returnPath || `/dashboard/${String(user?.role || '').toLowerCase()}`;

  const stageLabel = useMemo(() => {
    if (!stage) return 'Payment';
    return `${stage.charAt(0).toUpperCase()}${stage.slice(1)} Payment`;
  }, [stage]);

  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [formData, setFormData] = useState({
    fullName: user?.name || '',
    email: user?.email || '',
    phoneNumber: user?.phoneNumber || '',
    organization: user?.organization || '',
    paymentNote: batchId ? `Payment for batch ${batchId}` : '',
  });

  if (!batchId || !stage || !Number.isFinite(amount) || amount <= 0) {
    return <Navigate to={returnPath || '/login'} replace />;
  }

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    setErrorMessage('');
  };

  const navigateToSuccess = (payment) => {
    navigate('/payment/success', {
      replace: true,
      state: {
        batchId,
        stage,
        amount,
        paymentId: payment?.paymentId,
        paymentMethod: payment?.paymentMethod,
        paidAt: payment?.paidAt,
        returnPath,
      },
    });
  };

  const handleProceed = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    try {
      setProcessing(true);
      const orderResponse = await batchAPI.createPaymentOrder(batchId, stage, amount, formData);
      if (!orderResponse?.success) {
        throw new Error(orderResponse?.message || 'Unable to create payment order');
      }

      const orderData = orderResponse.data;
      const useMockPayment = Boolean(
        orderData?.isMockOrder ||
          orderData?.key === 'rzp_test_mock' ||
          String(orderData?.order?.id || '').startsWith('order_mock_')
      );

      if (useMockPayment) {
        const verifyResponse = await batchAPI.verifyPayment({
          batchId,
          stage,
          razorpay_order_id: orderData.order.id,
        });

        navigateToSuccess(verifyResponse?.data?.payment || {});
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Secure payment gateway could not be loaded');
      }

      await new Promise((resolve, reject) => {
        const razorpay = new window.Razorpay({
          key: orderData.key,
          amount: orderData.order.amount,
          currency: orderData.order.currency,
          name: 'AgriChain Payments',
          description: `${stageLabel} for ${batchId}`,
          order_id: orderData.order.id,
          prefill: {
            name: formData.fullName,
            email: formData.email,
            contact: formData.phoneNumber,
          },
          notes: {
            batchId,
            stage,
            payerName: formData.fullName,
            payerEmail: formData.email,
            payerPhone: formData.phoneNumber,
            payerOrganization: formData.organization,
            paymentNote: formData.paymentNote,
          },
          handler: async (response) => {
            try {
              const verifyResponse = await batchAPI.verifyPayment({
                batchId,
                stage,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              navigateToSuccess(verifyResponse?.data?.payment || {});
              resolve();
            } catch (error) {
              reject(error);
            }
          },
        });

        razorpay.on('payment.failed', (eventData) => {
          reject(new Error(eventData?.error?.description || 'Payment failed'));
        });

        razorpay.open();
      });

    } catch (error) {
      setErrorMessage(error?.message || 'Failed to complete payment');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => navigate(returnPath)}
          className="mb-5 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Secure Checkout</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">{stageLabel}</h1>
            <p className="mt-2 text-sm text-slate-600">
              Enter payment details to continue to secure gateway checkout.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1.2fr_0.8fr]">
            <form onSubmit={handleProceed} className="space-y-5 p-6">
              {errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {errorMessage}
                </div>
              )}

              <InputField
                label="Full Name"
                name="fullName"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="Enter payer name"
                icon={User}
                required
              />

              <InputField
                label="Email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="name@example.com"
                icon={Mail}
                type="email"
                required
              />

              <InputField
                label="Phone Number"
                name="phoneNumber"
                value={formData.phoneNumber}
                onChange={handleChange}
                placeholder="10-digit mobile number"
                icon={Phone}
                required
              />

              <InputField
                label="Organization"
                name="organization"
                value={formData.organization}
                onChange={handleChange}
                placeholder="Company / farm / business"
                icon={Building2}
              />

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Payment Note</label>
                <textarea
                  name="paymentNote"
                  value={formData.paymentNote}
                  onChange={handleChange}
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  placeholder="Optional note"
                />
              </div>

              <button
                type="submit"
                disabled={processing}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                <CreditCard className="h-4 w-4" />
                {processing ? 'Processing...' : 'Proceed to Payment Gateway'}
              </button>
            </form>

            <aside className="border-t border-slate-100 bg-slate-50 p-6 lg:border-l lg:border-t-0">
              <h2 className="text-lg font-bold text-slate-900">Payment Summary</h2>

              <div className="mt-4 space-y-3 text-sm">
                <SummaryRow label="Batch ID" value={batchId} mono />
                <SummaryRow label="Stage" value={stageLabel} />
                <SummaryRow label="Pay To" value={payeeName} />
                <SummaryRow label="Recipient Role" value={payeeRole} />
                <SummaryRow label="Amount" value={formatCurrency(amount)} strong />
              </div>

              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
                  <p>
                    Card and UPI details are captured inside the Razorpay secure checkout. This page only collects
                    payer identity and payment context.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
};

const InputField = ({ label, icon: Icon, ...props }) => (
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

const SummaryRow = ({ label, value, mono = false, strong = false }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className={`mt-1 text-sm ${mono ? 'font-mono' : 'font-semibold'} ${strong ? 'text-emerald-700 font-bold' : 'text-slate-900'}`}>
      {value || 'N/A'}
    </p>
  </div>
);

export default PaymentCheckoutPage;