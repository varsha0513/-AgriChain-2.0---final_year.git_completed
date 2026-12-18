import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Coins, XCircle } from 'lucide-react';
import { financeOfferAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, formatPaise, humanize } from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const FinanceOffers = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [offers, setOffers] = useState([]);
  const [status, setStatus] = useState('All');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeOfferAPI.list();
      setOffers(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load offers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const statuses = useMemo(
    () => ['All', ...Array.from(new Set(offers.map((offer) => offer.status)))],
    [offers]
  );
  const visible = offers.filter((offer) => status === 'All' || offer.status === status);

  const run = async (key, task) => {
    setBusy(key);
    setActionError('');
    try {
      await task();
      await load();
    } catch (requestError) {
      setActionError(requestError.message || 'Action failed');
    } finally {
      setBusy('');
    }
  };

  const accept = (offer) =>
    run(offer._id, async () => {
      const result = await financeOfferAPI.accept(offer._id);
      navigate(`/finance/loans/${result.data.loan._id}`);
    });
  const reject = (offer) =>
    run(`reject-${offer._id}`, () =>
      financeOfferAPI.reject(offer._id, 'Declined by farmer')
    );
  const withdraw = (offer) =>
    run(`withdraw-${offer._id}`, () =>
      financeOfferAPI.withdraw(offer._id, 'Withdrawn by financier')
    );

  if (loading) return <LoadingBlock label="Loading offers..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const isFarmer = user?.role === 'Farmer';

  return (
    <div>
      <PageHeader
        eyebrow={isFarmer ? 'Offer inbox' : 'Sent offers'}
        title={isFarmer ? 'Loan offers' : 'Your loan offers'}
        description={
          isFarmer
            ? 'Every offer shows the full deterministic repayment quote. Compare terms and accept only when you are satisfied.'
            : 'Track the status of offers you sent to consenting farmers. You may withdraw an offer while it is pending.'
        }
        action={
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white"
          >
            {statuses.map((option) => (
              <option key={option} value={option}>
                {option === 'All' ? 'All statuses' : humanize(option)}
              </option>
            ))}
          </select>
        }
      />

      {actionError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title="No offers"
          description={
            isFarmer
              ? 'When a verified financier sends an offer, it will appear here.'
              : 'Review shared applications and send an offer from the application detail page.'
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((offer) => (
            <div
              key={offer._id}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm"
            >
              <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Coins className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-mono text-xs text-slate-400">{offer.offerId}</p>
                    <StatusBadge status={offer.status} />
                  </div>
                  <p className="mt-1 font-semibold text-slate-900">
                    {formatPaise(offer.amountPaise)} at{' '}
                    {(offer.annualInterestRateBps / 100).toFixed(2)}% p.a.
                  </p>
                  <p className="text-sm text-slate-500">
                    {isFarmer ? offer.financier?.name || 'Financier' : offer.farmer?.name || 'Farmer'}{' '}
                    · {offer.durationMonths} months · {humanize(offer.repaymentFrequency)} ·{' '}
                    {humanize(offer.interestMethod)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Total {formatPaise(offer.quote?.totalRepaymentPaise)} · Valid until{' '}
                    {formatDate(offer.validUntil)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {Number(offer.autoRepaymentBps) > 0
                      ? `Automatic crop-sale repayment: ${(offer.autoRepaymentBps / 100).toFixed(2)}%`
                      : 'No automatic crop-sale repayment'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/finance/applications/${offer.application?._id || offer.application}`}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Application
                  </Link>
                  {isFarmer && offer.status === 'Pending' && (
                    <>
                      <button
                        onClick={() => accept(offer)}
                        disabled={Boolean(busy)}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Accept
                      </button>
                      <button
                        onClick={() => reject(offer)}
                        disabled={Boolean(busy)}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        <XCircle className="w-4 h-4" /> Decline
                      </button>
                    </>
                  )}
                  {!isFarmer && offer.status === 'Pending' && (
                    <button
                      onClick={() => withdraw(offer)}
                      disabled={Boolean(busy)}
                      className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      Withdraw
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FinanceOffers;
