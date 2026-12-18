import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gauge, Landmark, Sprout, TrendingUp } from 'lucide-react';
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
import { TrendLine } from '../../components/finance/FinanceCharts';
import { formatDate, formatPaise, humanize } from '../../utils/financeFormat';

const pct = (value) => (value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`);

const FarmerProfile = () => {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeFarmerAPI.myFinancialProfile();
      setProfile(payload.data || null);
    } catch (requestError) {
      setError(requestError.message || 'Could not load your financial profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingBlock label="Building your financial profile..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;
  if (!profile) {
    return <EmptyState title="No profile yet" description="Record sales and expenses to build your profile." />;
  }

  const { financials = {}, activity = {}, health = {}, dataQuality = {}, identity = {}, farm = {} } = profile;
  const factors = health.factors || (health.factors === undefined ? health.factorBreakdown || [] : []);
  const revenueSeries = (profile.monthlyRevenue || []).map((row) => ({
    month: row.month,
    value: row.revenuePaise,
  }));

  return (
    <div>
      <PageHeader
        eyebrow="My financial profile"
        title={profile.displayName || profile.name || 'Farmer profile'}
        description="This is the verified view financiers see when you grant consent. Only blockchain-released sales count toward revenue."
        action={
          <div className="flex items-center gap-2">
            <StatusBadge status={identity.verificationStatus || 'Pending'} />
            <StatusBadge status={health.band || health.status || 'InsufficientData'} />
          </div>
        }
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
        <StatCard label="Health score" value={health.score ?? '—'} hint={health.band || 'Prototype estimate'} icon={Gauge} tone="emerald" />
        <StatCard label="Verified revenue" value={formatPaise(financials.verifiedRevenuePaise)} hint={`Growth ${pct(financials.annualRevenueGrowthPct)}`} icon={TrendingUp} tone="sky" />
        <StatCard label="Net income" value={formatPaise(financials.netIncomePaise)} hint={`Margin ${pct(financials.profitMarginPct)}`} icon={Landmark} tone={financials.netIncomePaise < 0 ? 'rose' : 'slate'} />
        <StatCard label="Outstanding debt" value={formatPaise(financials.totalOutstandingPaise)} hint={`DTI ${pct(financials.debtToIncomePct)}`} icon={Landmark} tone="amber" />
      </div>

      <div className="grid xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 space-y-4">
          <SectionCard title="Revenue trend" description="Verified releases across the current window">
            <div className="h-72 p-5">
              {dataQuality.hasVerifiedSales ? (
                <TrendLine series={revenueSeries} label="Verified revenue" />
              ) : (
                <EmptyState
                  title="No verified sales yet"
                  description="Revenue appears after sales settle on-chain and release payment."
                />
              )}
            </div>
          </SectionCard>

          <SectionCard title="Health factors" description="Prototype, deterministic weighting">
            <div className="p-5 space-y-3">
              {factors.length === 0 ? (
                <EmptyState title="Not enough data" description="Add expenses and sales to generate a factor breakdown." />
              ) : (
                factors.map((factor) => {
                  const score =
                    factor.normalizedScore === null || factor.normalizedScore === undefined
                      ? null
                      : Number(factor.normalizedScore);
                  return (
                    <div key={factor.key}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-700">
                          {factor.label || humanize(factor.key)}
                        </span>
                        <span className="text-slate-500">
                          {score === null ? 'Not enough data' : `${Math.round(score)} / 100`}
                        </span>
                      </div>
                      <ProgressBar value={score ?? 0} tone="emerald" />
                      <p className="text-xs text-slate-500 mt-1">
                        {humanize(factor.status || '')}
                        {factor.explanation ? ` · ${factor.explanation}` : ''}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </SectionCard>

          <SectionCard title="Recent expenses" action={<Link to="/finance/farmer/expenses" className="text-sm font-semibold text-emerald-700">Manage</Link>}>
            {profile.expenses?.length ? (
              <div className="divide-y divide-slate-100">
                {profile.expenses.slice(0, 6).map((expense) => (
                  <div key={expense.id || expense._id} className="px-5 py-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-slate-700">{expense.description}</p>
                      <p className="text-xs text-slate-500">
                        {humanize(expense.category)} · {formatDate(expense.expenseDate)}
                      </p>
                    </div>
                    <span className="font-semibold">{formatPaise(expense.amountPaise)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5">
                <EmptyState
                  title="No expenses recorded"
                  description="Record farm expenses to improve profitability coverage."
                  action={<Link to="/finance/farmer/expenses" className="text-sm font-semibold text-emerald-700">Add expenses</Link>}
                />
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Farm details">
            <div className="p-5 space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Location</span><span className="font-medium">{farm.location || '—'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Land area</span><span className="font-medium">{farm.landArea || '—'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Crop type</span><span className="font-medium">{farm.cropType || '—'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Profile complete</span><span className="font-medium">{pct(identity.profileCompletion)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Member since</span><span className="font-medium">{formatDate(profile.memberSince)}</span></div>
            </div>
          </SectionCard>

          <SectionCard title="Data quality">
            <div className="p-5 space-y-3 text-sm">
              {[
                ['Verified sales', dataQuality.hasVerifiedSales],
                ['Expenses recorded', dataQuality.hasExpenses],
                ['Repayment history', dataQuality.hasRepaymentHistory],
                ['Delivery history', dataQuality.hasDeliveryHistory],
              ].map(([label, ok]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-slate-500">{label}</span>
                  <StatusBadge status={ok ? 'Verified' : 'Pending'} />
                </div>
              ))}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Expense source</span>
                <span className="font-medium">{humanize(dataQuality.expenseSource || 'Unavailable')}</span>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Activity">
            <div className="p-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">Released sales</p>
                <p className="font-semibold">{activity.releasedSalesCount ?? 0}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">Months active</p>
                <p className="font-semibold">{activity.monthsActive ?? 0}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">Delivery rate</p>
                <p className="font-semibold">{pct(activity.deliveryCompletionRate)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">Repayment rate</p>
                <p className="font-semibold">{pct(activity.repayment?.repaymentRatePct)}</p>
              </div>
            </div>
          </SectionCard>

          <div className="rounded-2xl bg-slate-950 text-slate-100 p-5">
            <Sprout className="w-6 h-6 text-emerald-400 mb-2" />
            <p className="text-sm text-slate-300">
              Your health score is a transparent prototype estimate, not a credit-bureau score.
            </p>
            <Link to="/finance/farmer/consents" className="mt-3 inline-flex text-sm font-semibold text-emerald-400">
              Manage data sharing
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FarmerProfile;
