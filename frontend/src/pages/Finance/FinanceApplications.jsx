import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Plus, Search } from 'lucide-react';
import { financeApplicationAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, formatPaise, humanize, purposeLabel } from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const FinanceApplications = () => {
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeApplicationAPI.list();
      setApplications(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const statuses = useMemo(
    () => ['All', ...Array.from(new Set(applications.map((application) => application.status)))],
    [applications]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return applications
      .filter((application) => status === 'All' || application.status === status)
      .filter((application) => {
        if (!term) return true;
        return [
          application.applicationId,
          application.farmer?.name,
          application.purpose,
          application.cropSeason,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      });
  }, [applications, status, search]);

  if (loading) return <LoadingBlock label="Loading loan applications..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const isFarmer = user?.role === 'Farmer';

  return (
    <div>
      <PageHeader
        eyebrow={isFarmer ? 'My financing requests' : 'Loan demand'}
        title={isFarmer ? 'My applications' : 'Loan applications'}
        description={
          isFarmer
            ? 'Track every request, share it with verified financiers, and compare offers before accepting.'
            : 'Applications shared with you under an active consent grant. Review the verified profile before making an offer.'
        }
        action={
          isFarmer ? (
            <Link
              to="/finance/farmer/apply"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="w-4 h-4" /> New application
            </Link>
          ) : null
        }
      />

      <div className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search application, farmer, or purpose"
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
              {option === 'All' ? 'All statuses' : humanize(option)}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No applications"
          description={
            isFarmer
              ? 'Submit a financing request to start receiving offers from verified financiers.'
              : 'When a farmer shares an application with you, it will appear here.'
          }
          action={
            isFarmer ? (
              <Link to="/finance/farmer/apply" className="text-sm font-semibold text-emerald-700">
                Request financing
              </Link>
            ) : null
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((application) => (
            <Link
              key={application._id}
              to={`/finance/applications/${application._id}`}
              className="block rounded-2xl bg-white border border-slate-200 p-5 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
            >
              <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-mono text-xs text-slate-400">{application.applicationId}</p>
                    <StatusBadge status={application.status} />
                  </div>
                  <h3 className="mt-2 font-semibold text-slate-900">
                    {isFarmer
                      ? purposeLabel(application.purpose)
                      : application.farmer?.name || 'Farmer'}
                  </h3>
                  <p className="text-sm text-slate-500 mt-1">
                    {purposeLabel(application.purpose)}
                    {application.cropSeason ? ` · ${application.cropSeason}` : ''} ·{' '}
                    {application.durationMonths} months · {humanize(application.repaymentFrequency)}
                  </p>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 text-sm lg:text-right">
                  <div>
                    <p className="text-xs text-slate-500">Requested</p>
                    <p className="font-semibold text-slate-900">
                      {formatPaise(application.requestedAmountPaise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Health score</p>
                    <p className="font-semibold text-slate-900">
                      {application.healthScore?.score ?? 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Submitted</p>
                    <p className="font-semibold text-slate-900">{formatDate(application.createdAt)}</p>
                  </div>
                </div>
              </div>
              {application.latestOffer && (
                <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  Latest offer: {formatPaise(application.latestOffer.amountPaise)} at{' '}
                  {application.latestOffer.annualInterestRateBps / 100}% ·{' '}
                  <StatusBadge status={application.latestOffer.status} />
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default FinanceApplications;
