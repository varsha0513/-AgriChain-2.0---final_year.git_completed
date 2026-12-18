import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CircleDollarSign,
  RefreshCw,
  Sprout,
  Users,
} from 'lucide-react';
import { financeDashboardAPI } from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { TrendLine, ComparisonBars, StatusDoughnut } from '../../components/finance/FinanceCharts';
import { formatDate, formatPaise, humanize, loanStatusLabel } from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const FinanceDashboard = () => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeDashboardAPI.financier();
      setData(payload.data);
    } catch (requestError) {
      setError(requestError.message || 'Could not load the finance dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const kpis = data?.kpis || {};
  const portfolio = data?.portfolio || {};
  const recentLoans = data?.recentLoans || [];
  const recentRequests = data?.recentRequests || [];
  const notifications = data?.notifications || [];

  return (
    <div>
      <PageHeader
        eyebrow="Portfolio command centre"
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name?.split(' ')[0] || 'lender'}`}
        description="Monitor verified farmer demand, capital deployed, upcoming repayments, and loan-book health. All values are test-ledger INR paise."
        action={
          <button
            onClick={load}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        }
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Capital deployed"
          value={formatPaise(kpis.totalDisbursedPaise)}
          hint={`${kpis.totalLoans || 0} loans in book`}
          icon={Banknote}
          tone="slate"
        />
        <StatCard
          label="Outstanding principal"
          value={formatPaise(kpis.outstandingPrincipalPaise)}
          hint={`${kpis.activeLoans || 0} active loans`}
          icon={CircleDollarSign}
          tone="emerald"
        />
        <StatCard
          label="Open applications"
          value={kpis.pendingRequests || 0}
          hint="From farmers who shared data"
          icon={Sprout}
          tone="sky"
        />
        <StatCard
          label="Overdue installments"
          value={kpis.overdueInstallments || 0}
          hint={
            kpis.repaymentRatePct === null
              ? 'No repayment history yet'
              : `${kpis.repaymentRatePct}% on-time repayment`
          }
          icon={CalendarClock}
          tone={kpis.overdueInstallments ? 'rose' : 'amber'}
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard title="Disbursement trend" description="Principal deployed over 12 months" className="xl:col-span-2">
          <div className="h-72 p-5">
            <TrendLine series={portfolio.disbursementSeries || []} label="Disbursed" />
          </div>
        </SectionCard>
        <SectionCard title="Loan book status" description="Distribution by lifecycle stage">
          <div className="h-72 p-5">
            {portfolio.statusDistribution?.length ? (
              <StatusDoughnut rows={portfolio.statusDistribution} />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No loans yet
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Recent loan applications"
          description="Farmers who granted you data access"
          className="xl:col-span-2"
          action={
            <Link to="/finance/applications" className="text-sm font-semibold text-emerald-700">
              View all
            </Link>
          }
        >
          {recentRequests.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No open applications right now.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentRequests.map((application) => (
                <Link
                  key={application._id}
                  to={`/finance/applications/${application._id}`}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 truncate">
                      {application.farmer?.name || 'Farmer'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {humanize(application.purpose)} · {application.durationMonths} months ·{' '}
                      {formatDate(application.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-slate-900">
                      {formatPaise(application.requestedAmountPaise)}
                    </p>
                    <StatusBadge status={application.status} />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Repayment inflow" description="Installments paid over 12 months">
          <div className="h-64 p-5">
            <ComparisonBars
              series={portfolio.repaymentSeries || []}
              label="Repaid"
              color="#0ea5e9"
            />
          </div>
        </SectionCard>
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Loan book"
          description="Most recent facilities"
          className="xl:col-span-2"
          action={
            <Link to="/finance/loans" className="text-sm font-semibold text-emerald-700">
              Open loan book
            </Link>
          }
        >
          {recentLoans.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No loans created yet. Accept an application and send an offer to begin.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Loan</th>
                    <th className="text-left px-5 py-3 font-medium">Farmer</th>
                    <th className="text-right px-5 py-3 font-medium">Principal</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentLoans.map((loan) => (
                    <tr key={loan._id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <Link
                          to={`/finance/loans/${loan._id}`}
                          className="font-semibold text-emerald-700"
                        >
                          {loan.loanId}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {loan.repaymentFrequency} · {loan.interestMethod}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-slate-700">{loan.farmer?.name || '—'}</td>
                      <td className="px-5 py-3 text-right font-medium">
                        {formatPaise(loan.principalPaise)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={loanStatusLabel(loan.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Latest alerts"
          description="Unread finance notifications"
          action={<Link to="/finance/notifications" className="text-sm font-semibold text-emerald-700">All</Link>}
        >
          {notifications.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No unread notifications.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((notification) => (
                <div key={notification._id} className="px-5 py-4">
                  <p className="font-semibold text-slate-800">{notification.title}</p>
                  <p className="text-xs text-slate-500 mt-1">{notification.message}</p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export default FinanceDashboard;
