import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Send,
  ShieldAlert,
  UserRound,
  XCircle,
} from 'lucide-react';
import {
  financeApplicationAPI,
  financeOfferAPI,
} from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import LoanCalculator from '../../components/finance/LoanCalculator';
import {
  formatDate,
  formatDateTime,
  formatPaise,
  humanize,
  purposeLabel,
} from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const openStatuses = ['Submitted', 'UnderReview', 'OffersReceived'];

const FinanceApplicationDetail = () => {
  const { applicationId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [application, setApplication] = useState(null);
  const [offers, setOffers] = useState([]);
  const [quote, setQuote] = useState(null);
  const [autoRepaymentPercent, setAutoRepaymentPercent] = useState('');
  const [notes] = useState('');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeApplicationAPI.get(applicationId);
      setApplication(payload.data.application);
      setOffers(payload.data.offers || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load this application');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [applicationId]);

  const run = async (key, task) => {
    setBusy(key);
    setActionError('');
    try {
      await task();
    } catch (requestError) {
      setActionError(requestError.message || 'Action failed');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <LoadingBlock label="Loading application..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;
  if (!application) return null;

  const isFarmer = user?.role === 'Farmer';
  const isFinancier = user?.role === 'Financier';
  const verified = user?.financierProfile?.verificationStatus === 'Verified';
  const isOpen = openStatuses.includes(application.status);
  const currentUserId = user?.id || user?._id;
  const myPendingOffer = offers.find(
    (offer) => offer.financier?._id === currentUserId && offer.status === 'Pending'
  );
  const farmerId = application.farmer?._id;
  const latestQuote = quote?.quote;

  const createOffer = () =>
    run('offer', async () => {
      const created = await financeApplicationAPI.createOffer(application._id, {
        amountPaise: latestQuote.principalPaise,
        annualInterestRateBps: latestQuote.annualInterestRateBps,
        durationMonths: latestQuote.durationMonths,
        repaymentFrequency: latestQuote.repaymentFrequency,
        interestMethod: latestQuote.interestMethod,
        autoRepaymentBps: Math.round(Number(autoRepaymentPercent || 0) * 100),
      });
      setOffers((current) => [
        { ...created.data, financier: { _id: currentUserId, name: user?.name } },
        ...current,
      ]);
      await load();
    });

  const acceptOffer = (offerId) =>
    run(offerId, async () => {
      const result = await financeOfferAPI.accept(offerId);
      navigate(`/finance/loans/${result.data.loan._id}`);
    });

  const rejectOffer = (offerId) =>
    run(`reject-${offerId}`, async () => {
      await financeOfferAPI.reject(offerId, 'Declined by farmer');
      await load();
    });

  const withdrawApplication = () =>
    run('withdraw', async () => {
      await financeApplicationAPI.withdraw(application._id, 'Withdrawn by farmer');
      await load();
    });

  return (
    <div>
      <Link
        to="/finance/applications"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800 mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> Back to applications
      </Link>

      <PageHeader
        eyebrow={`Application ${application.applicationId}`}
        title={isFarmer ? 'Review your financing request' : `${application.farmer?.name}'s request`}
        description={`${purposeLabel(application.purpose)} · ${
          application.durationMonths
        } months · ${humanize(application.repaymentFrequency)} repayments`}
        action={<StatusBadge status={application.status} />}
      />

      {actionError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Requested amount"
          value={formatPaise(application.requestedAmountPaise)}
          hint={`Purpose: ${purposeLabel(application.purpose)}`}
          icon={ClipboardList}
          tone="emerald"
        />
        <StatCard
          label="Health at submission"
          value={application.healthScore?.score ?? 'N/A'}
          hint={humanize(application.healthScore?.band || 'InsufficientData')}
          icon={ShieldAlert}
          tone="amber"
        />
        <StatCard
          label="Duration"
          value={`${application.durationMonths} months`}
          hint={humanize(application.repaymentFrequency)}
          icon={CheckCircle2}
          tone="sky"
        />
        <StatCard
          label="Submitted"
          value={formatDate(application.createdAt)}
          hint={application.cropSeason || 'Season not specified'}
          icon={UserRound}
          tone="slate"
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Application details"
          description={application.purposeNotes || 'No additional notes supplied.'}
          className="xl:col-span-2"
        >
          <div className="p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Farmer</p>
                <p className="font-semibold text-slate-900">
                  {isFarmer ? 'You' : application.farmer?.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Farm</p>
                <p className="font-semibold text-slate-900">
                  {[application.farmer?.farmerProfile?.cropType, application.farmer?.farmerProfile?.city]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Expected sale</p>
                <p className="font-semibold text-slate-900">
                  {formatDate(application.expectedSaleDate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Offers received</p>
                <p className="font-semibold text-slate-900">{offers.length}</p>
              </div>
            </div>

            {isFinancier && isOpen && (
              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                {farmerId && (
                  <Link
                    to={`/finance/farmers/${farmerId}`}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View verified financial profile
                  </Link>
                )}
                {application.status !== 'UnderReview' && (
                  <button
                    onClick={() =>
                      run('review', async () => {
                        await financeApplicationAPI.review(
                          application._id,
                          notes || 'Application opened for review'
                        );
                        await load();
                      })
                    }
                    disabled={busy === 'review'}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {busy === 'review' ? 'Marking...' : 'Mark under review'}
                  </button>
                )}
              </div>
            )}

            {isFarmer && isOpen && (
              <div className="pt-3 border-t border-slate-100">
                <button
                  onClick={withdrawApplication}
                  disabled={busy === 'withdraw'}
                  className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  {busy === 'withdraw' ? 'Withdrawing...' : 'Withdraw application'}
                </button>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Timeline">
          <div className="p-5">
            <ol className="space-y-4">
              {(application.timeline || []).map((item, index) => (
                <li key={`${item.action}-${index}`} className="flex gap-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{humanize(item.action)}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(item.at || item.createdAt)}
                    </p>
                    {item.notes && <p className="text-xs text-slate-500 mt-1">{item.notes}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Offers"
        description={
          isFarmer
            ? 'Compare offers and accept only the terms you understand. Acceptance creates a loan awaiting on-chain setup.'
            : 'Offers received for this application'
        }
        className="mt-4"
      >
        {offers.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No offers yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {offers.map((offer) => (
              <div key={offer._id} className="p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-mono text-xs text-slate-400">{offer.offerId}</p>
                    <StatusBadge status={offer.status} />
                  </div>
                  <p className="mt-2 font-semibold text-slate-900">
                    {formatPaise(offer.amountPaise)} at {(offer.annualInterestRateBps / 100).toFixed(2)}%
                    p.a.
                  </p>
                  <p className="text-sm text-slate-500">
                    {offer.durationMonths} months · {humanize(offer.repaymentFrequency)} ·{' '}
                    {humanize(offer.interestMethod)} · Total{' '}
                    {formatPaise(offer.quote?.totalRepaymentPaise)} · Valid until{' '}
                    {formatDate(offer.validUntil)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    From {offer.financier?.name || 'Financier'}
                    {Number(offer.autoRepaymentBps) > 0
                      ? ` · Automatic crop-sale repayment ${(offer.autoRepaymentBps / 100).toFixed(2)}%`
                      : ' · No automatic crop-sale repayment'}
                  </p>
                </div>
                {isFarmer && offer.status === 'Pending' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => acceptOffer(offer._id)}
                      disabled={Boolean(busy)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busy === offer._id ? 'Accepting...' : 'Accept'}
                    </button>
                    <button
                      onClick={() => rejectOffer(offer._id)}
                      disabled={Boolean(busy)}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <XCircle className="w-4 h-4" /> Decline
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {isFinancier && isOpen && (
        <div className="mt-4 space-y-3">
          {!verified && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Your organization is not verified yet. You can review applications, but offers
              require admin verification.
            </div>
          )}
          <LoanCalculator
            initialAmountPaise={application.requestedAmountPaise}
            initialDurationMonths={application.durationMonths}
            maxAmountPaise={application.requestedAmountPaise}
            onQuote={setQuote}
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">
              {myPendingOffer
                ? 'You already have a pending offer for this application.'
                : 'Offers are advisory terms submitted to the farmer. Nothing is auto-approved.'}
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Auto repay from crop sales
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={autoRepaymentPercent}
                onChange={(event) => setAutoRepaymentPercent(event.target.value)}
                className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-right"
                placeholder="0"
              />
              %
            </label>
            <button
              onClick={createOffer}
              disabled={!verified || !latestQuote || Boolean(busy) || Boolean(myPendingOffer)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {busy === 'offer' ? 'Sending offer...' : 'Send offer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FinanceApplicationDetail;
