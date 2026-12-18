import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  FileText,
  Gauge,
  Plus,
  Sprout,
  WalletCards,
} from 'lucide-react';
import { financeFarmerAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import {
  formatDate,
  formatPaise,
  humanize,
  loanStatusLabel,
  purposeLabel,
} from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const FarmerFinanceDashboard = () => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeFarmerAPI.farmerDashboard();
      setData(payload.data);
    } catch (requestError) {
      setError(requestError.message || 'Could not load your finance dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingBlock label="Loading your credit profile..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const score = data?.currentScore;
  const summary = data?.summary || {};
  const active = summary.activeLoan;
  const outstanding =
    Number(active?.principalOutstandingPaise || 0) + Number(active?.interestOutstandingPaise || 0);

  return (
    <div>
      <PageHeader
        eyebrow="Farmer credit desk"
        title={`Welcome, ${user?.name?.split(' ')[0] || 'farmer'}`}
        description="Your verified financial profile, applications, offers, and loan repayments in one place."
        action={
          <Link
            to="/finance/farmer/apply"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="w-4 h-4" /> Apply for credit
          </Link>
        }
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Health estimate"
          value={score?.score ?? 'N/A'}
          hint={score ? `${humanize(score.band)} · ${score.confidence} confidence` : 'Add verified sales and expenses'}
          icon={Gauge}
          tone="emerald"
        />
        <StatCard
          label="Open applications"
          value={summary.pendingApplications || 0}
          hint="Awaiting offers or review"
          icon={FileText}
          tone="sky"
        />
        <StatCard
          label="Active loan outstanding"
          value={formatPaise(outstanding)}
          hint={active ? active.loanId : 'No active loan'}
          icon={WalletCards}
          tone="slate"
        />
        <StatCard
          label="Next repayment"
          value={formatDate(active?.nextDueDate)}
          hint={`${data?.upcomingInstallments?.length || 0} upcoming installments`}
          icon={CalendarClock}
          tone="amber"
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Financial health"
          description="Deterministic estimate from verified on-platform activity. Not a credit-bureau score."
          className="xl:col-span-1"
        >
          <div className="p-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white flex flex-col items-center justify-center">
                <span className="text-xl font-bold">{score?.score ?? '—'}</span>
                <span className="text-[9px] uppercase tracking-wider text-slate-400">of 100</span>
              </div>
              <div className="flex-1">
                <StatusBadge status={score?.band || 'InsufficientData'} />
                <div className="mt-2">
                  <ProgressBar value={score?.score || 0} tone={score?.score >= 65 ? 'emerald' : 'amber'} />
                </div>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              {score?.eligibility?.reasons?.[0] ||
                'Complete your profile, record farm expenses, and sell through the marketplace to strengthen your profile.'}
            </p>
            <Link
              to="/finance/farmer/profile"
              className="mt-4 inline-flex text-sm font-semibold text-emerald-700"
            >
              View full financial profile
            </Link>
          </div>
        </SectionCard>

        <SectionCard
          title="Recent applications"
          description="Your latest financing requests"
          className="xl:col-span-2"
          action={<Link to="/finance/applications" className="text-sm font-semibold text-emerald-700">All</Link>}
        >
          {data?.applications?.length ? (
            <div className="divide-y divide-slate-100">
              {data.applications.slice(0, 5).map((application) => (
                <Link
                  key={application._id}
                  to={`/finance/applications/${application._id}`}
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div>
                    <p className="font-mono text-xs text-slate-400">{application.applicationId}</p>
                    <p className="font-semibold text-slate-900">
                      {purposeLabel(application.purpose)} · {formatPaise(application.requestedAmountPaise)}
                    </p>
                    <p className="text-xs text-slate-500">{formatDate(application.createdAt)}</p>
                  </div>
                  <StatusBadge status={application.status} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                title="No applications yet"
                description="Apply for financing to start receiving offers from verified lenders."
                action={
                  <Link to="/finance/farmer/apply" className="text-sm font-semibold text-emerald-700">
                    Request financing
                  </Link>
                }
              />
            </div>
          )}
        </SectionCard>
      </div>

      <div className="grid xl:grid-cols-2 gap-4 mt-4">
        <SectionCard title="Your loans" action={<Link to="/finance/farmer/loans" className="text-sm font-semibold text-emerald-700">Loan book</Link>}>
          {data?.loans?.length ? (
            <div className="divide-y divide-slate-100">
              {data.loans.slice(0, 5).map((loan) => (
                <Link
                  key={loan._id}
                  to={`/finance/loans/${loan._id}`}
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div>
                    <p className="font-mono text-xs text-slate-400">{loan.loanId}</p>
                    <p className="font-semibold text-slate-900">{formatPaise(loan.principalPaise)}</p>
                  </div>
                  <StatusBadge status={loanStatusLabel(loan.status)} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="p-5 text-sm text-slate-500">No loans yet.</div>
          )}
        </SectionCard>

        <SectionCard title="Upcoming repayments">
          {data?.upcomingInstallments?.length ? (
            <div className="divide-y divide-slate-100">
              {data.upcomingInstallments.slice(0, 5).map((installment) => (
                <div key={installment._id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900">
                      Installment {installment.installmentNumber}
                    </p>
                    <p className="text-xs text-slate-500">Due {formatDate(installment.dueDate)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatPaise(installment.amountPaise)}</p>
                    <StatusBadge status={installment.status} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5 flex items-center gap-3 text-sm text-slate-500">
              <Sprout className="w-5 h-5 text-slate-300" /> No upcoming repayments.
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export default FarmerFinanceDashboard;
