import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Sprout, Users } from 'lucide-react';
import { financeFarmerAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDate, shortAddress } from '../../utils/financeFormat';

const bandTone = {
  Excellent: 'emerald',
  Good: 'sky',
  Fair: 'amber',
  'Needs Attention': 'rose',
};

const FinanceFarmers = () => {
  const [farmers, setFarmers] = useState([]);
  const [search, setSearch] = useState('');
  const [band, setBand] = useState('All');
  const [sort, setSort] = useState('score');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeFarmerAPI.list();
      setFarmers(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load farmers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return farmers
      .filter((farmer) => {
        if (!term) return true;
        return [farmer.name, farmer.farm?.state, farmer.farm?.cropType, farmer.walletAddress]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .filter((farmer) => band === 'All' || farmer.health?.band === band)
      .sort((a, b) => {
        if (sort === 'name') return String(a.name).localeCompare(String(b.name));
        if (sort === 'loans') return b.activeLoans - a.activeLoans;
        return (b.health?.score ?? -1) - (a.health?.score ?? -1);
      });
  }, [farmers, search, band, sort]);

  if (loading) return <LoadingBlock label="Loading consenting farmers..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader
        eyebrow="Farmer discovery"
        title="Farmers who shared financial data"
        description="Only farmers with an active consent grant appear here. The health estimate is a transparent prototype score, not a credit-bureau rating."
      />

      <div className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, state, crop, or wallet"
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <select
          value={band}
          onChange={(event) => setBand(event.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          {['All', 'Excellent', 'Good', 'Fair', 'Needs Attention'].map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          <option value="score">Sort: Health score</option>
          <option value="name">Sort: Name</option>
          <option value="loans">Sort: Active loans</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No farmers match"
          description="Farmers appear once they grant you financial-data consent from their finance profile."
        />
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((farmer) => (
            <Link
              key={farmer.id}
              to={`/finance/farmers/${farmer.id}`}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Sprout className="w-5 h-5" />
                </div>
                {farmer.health ? (
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold border ${
                      bandTone[farmer.health.band] === 'emerald'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : bandTone[farmer.health.band] === 'sky'
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : bandTone[farmer.health.band] === 'amber'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {farmer.health.score} · {farmer.health.band}
                  </span>
                ) : (
                  <StatusBadge status="No score" />
                )}
              </div>
              <h3 className="mt-4 font-semibold text-slate-900">{farmer.name}</h3>
              <p className="text-sm text-slate-500">
                {[farmer.farm?.cropType, farmer.farm?.city, farmer.farm?.state]
                  .filter(Boolean)
                  .join(' · ') || 'Farm details unavailable'}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">Active loans</p>
                  <p className="font-semibold text-slate-900">{farmer.activeLoans}</p>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">Consent since</p>
                  <p className="font-semibold text-slate-900">{formatDate(farmer.consent?.grantedAt)}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-400 font-mono">
                {shortAddress(farmer.walletAddress)}
              </p>
            </Link>
          ))}
        </div>
      )}

      <SectionCard title="Why consent matters" className="mt-4">
        <div className="p-5 flex items-start gap-3 text-sm text-slate-600">
          <Users className="w-5 h-5 text-emerald-600 mt-0.5" />
          <p>
            Financial profiles are masked and only accessible while a farmer's consent grant is
            active. Revoking consent removes the farmer from this list.
          </p>
        </div>
      </SectionCard>
    </div>
  );
};

export default FinanceFarmers;
