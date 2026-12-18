import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, WalletCards } from 'lucide-react';
import { financeLoanAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import {
  formatDate,
  formatPaise,
  humanize,
  loanStatusLabel,
} from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const FinanceLoans = () => {
  const { user } = useAuth();
  const [loans, setLoans] = useState([]);
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeLoanAPI.list();
      setLoans(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load the loan book');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const statuses = useMemo(
    () => ['All', ...Array.from(new Set(loans.map((loan) => loan.status)))],
    [loans]
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return loans
      .filter((loan) => status === 'All' || loan.status === status)
      .filter((loan) => {
        if (!term) return true;
        return [loan.loanId, loan.farmer?.name, loan.financier?.name]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      });
  }, [loans, status, search]);

  if (loading) return <LoadingBlock label="Loading loan book..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const isFarmer = user?.role === 'Farmer';

  return (
    <div>
      <PageHeader
        eyebrow={isFarmer ? 'My facilities' : 'Loan book'}
        title={isFarmer ? 'My loans' : 'Active & historical loans'}
        description="Every loan is created from an accepted offer and progresses through explicit on-chain states. Nothing is disbursed automatically."
      />

      <div className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search loan id or counterparty"
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          {statuses.map((option) => (
            <option key={option} value={option}>
              {option === 'All' ? 'All statuses' : loanStatusLabel(option)}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={WalletCards}
          title="No loans yet"
          description={
            isFarmer
              ? 'Accept a financing offer to create your first facility.'
              : 'Loans appear after a farmer accepts one of your offers.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((loan) => {
            const outstanding =
              Number(loan.balance?.principalOutstandingPaise || 0) +
              Number(loan.balance?.interestOutstandingPaise || 0);
            const repaid = Number(loan.balance?.totalRepaidPaise || 0);
            const total = Number(loan.totalRepaymentPaise || 0);
            const progress = total > 0 ? Math.min(100, (repaid / total) * 100) : 0;
            return (
              <Link
                key={loan._id}
                to={`/finance/loans/${loan._id}`}
                className="block rounded-2xl bg-white border border-slate-200 p-5 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-mono text-xs text-slate-400">{loan.loanId}</p>
                      <StatusBadge status={loanStatusLabel(loan.status)} />
                    </div>
                    <h3 className="mt-2 font-semibold text-slate-900">
                      {isFarmer ? loan.financier?.name || 'Financier' : loan.farmer?.name || 'Farmer'}
                    </h3>
                    <p className="text-sm text-slate-500">
                      {formatPaise(loan.principalPaise)} · {loan.durationMonths} months ·{' '}
                      {humanize(loan.repaymentFrequency)} · {humanize(loan.interestMethod)}
                    </p>
                    <div className="mt-3 h-1.5 rounded-full bg-slate-100 overflow-hidden max-w-md">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-5 text-sm lg:text-right">
                    <div>
                      <p className="text-xs text-slate-500">Outstanding</p>
                      <p className="font-semibold text-slate-900">{formatPaise(outstanding)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Repaid</p>
                      <p className="font-semibold text-slate-900">{formatPaise(repaid)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Next due</p>
                      <p className="font-semibold text-slate-900">
                        {formatDate(loan.balance?.nextDueDate)}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default FinanceLoans;
