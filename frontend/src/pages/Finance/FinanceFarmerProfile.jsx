import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Gauge,
  Landmark,
  ShieldCheck,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { financeFarmerAPI } from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { TrendLine } from '../../components/finance/FinanceCharts';
import {
  formatDate,
  formatNumber,
  formatPaise,
  humanize,
  shortAddress,
} from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';

const pct = (value) =>
  value === null || value === undefined || Number.isNaN(Number(value))
    ? '—'
    : `${Number(value).toFixed(2)}%`;

const FinanceFarmerProfile = () => {
  const { farmerId } = useParams();
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeFarmerAPI.profile(farmerId);
      setProfile(payload.data);
    } catch (requestError) {
      setError(requestError.message || 'Could not load the financial profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [farmerId]);

  if (loading) return <LoadingBlock label="Building verified financial profile..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;
  if (!profile) return null;

  const { financials = {}, activity = {}, health = {}, dataQuality = {} } = profile;
  const factors = health?.factors || [];
  const revenueSeries = (profile.monthlyRevenue || []).map((row) => ({
    month: row.month,
    value: row.revenuePaise,
  }));
  const isFarmer = user?.role === 'Farmer';

  return (
    <div>
      <Link
        to={isFarmer ? '/finance/farmer/profile' : '/finance/farmers'}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800 mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <PageHeader
        eyebrow="Financial profile"
        title={profile.name}
        description={`${profile.farm?.cropType || 'Crop profile unavailable'} · ${
          profile.farm?.location || 'Location unavailable'
        } · Member since ${formatDate(profile.memberSince)}`}
        action={
          isFarmer ? (
            <Link
              to="/finance/farmer/apply"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Landmark className="w-4 h-4" /> Request financing
            </Link>
          ) : (
            <Link
              to="/finance/applications"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Landmark className="w-4 h-4" /> Open applications
            </Link>
          )
        }
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Verified revenue"
          value={formatPaise(financials.verifiedRevenuePaise)}
          hint={`${financials.period?.months || 12} months · released sales only`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          label="Net income"
          value={formatPaise(financials.netIncomePaise)}
          hint={`Profit margin ${pct(financials.profitMarginPct)}`}
          icon={Landmark}
          tone={financials.netIncomePaise < 0 ? 'rose' : 'slate'}
        />
        <StatCard
          label="Debt-to-income"
          value={pct(financials.debtToIncomePct)}
          hint={`Outstanding ${formatPaise(financials.totalOutstandingPaise)}`}
          icon={Gauge}
          tone="sky"
        />
        <StatCard
          label="Health estimate"
          value={health?.score === null || health?.score === undefined ? 'N/A' : health.score}
          hint={health?.band ? `${humanize(health.band)} · ${health.confidence} confidence` : 'Insufficient data'}
          icon={BadgeCheck}
          tone="amber"
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Prototype financial health score"
          description="Deterministic, rule-based estimate. Not a credit-bureau score and never an automatic decision."
          className="xl:col-span-2"
        >
          <div className="p-5">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl bg-slate-900 text-white flex flex-col items-center justify-center">
                <span className="text-2xl font-bold">
                  {health?.score === null || health?.score === undefined ? '—' : health.score}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">of 100</span>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <StatusBadge status={health?.band || 'InsufficientData'} />
                  <span className="text-xs text-slate-500">
                    {health?.dataCoverage?.availableFactors ?? 0}/
                    {health?.dataCoverage?.totalFactors ?? 5} factors available
                  </span>
                </div>
                <div className="mt-3">
                  <ProgressBar value={health?.score || 0} tone={health?.score >= 65 ? 'emerald' : 'amber'} />
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Recommended ceiling {formatPaise(health?.eligibility?.recommendedMaxPrincipalPaise)} ·
                  Status {humanize(health?.eligibility?.status || 'InsufficientData')}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              {factors.map((factor) => (
                <div key={factor.key}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">
                      {factor.label}{' '}
                      <span className="text-xs text-slate-400">
                        ({Math.round((factor.effectiveWeightBps || factor.weightBps || 0) / 100)}% weight)
                      </span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      {factor.normalizedScore === null ? 'Excluded' : Math.round(factor.normalizedScore)}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressBar
                      value={factor.normalizedScore || 0}
                      tone={
                        factor.status === 'Unavailable'
                          ? 'amber'
                          : factor.normalizedScore >= 65
                            ? 'emerald'
                            : 'rose'
                      }
                    />
                  </div>
                  {factor.explanation && (
                    <p className="mt-1 text-xs text-slate-500">{factor.explanation}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Identity & data quality">
            <div className="p-5 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Identity</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  {humanize(profile.identity?.verificationStatus || 'Pending')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Profile completion</span>
                <span className="font-semibold">{profile.identity?.profileCompletion || 0}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Wallet</span>
                <span className="font-mono text-xs">{shortAddress(profile.walletAddress)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Contact</span>
                <span className="text-xs">{profile.contact?.phone || profile.contact?.email || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Expense source</span>
                <span className="text-xs font-semibold">
                  {humanize(dataQuality.expenseSource || 'Unavailable')}
                </span>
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
                <p className="text-xs text-slate-500">Delivery completion</p>
                <p className="font-semibold">{pct(activity.deliveryCompletionRate)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">Repayment rate</p>
                <p className="font-semibold">{pct(activity.repayment?.repaymentRatePct)}</p>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard
          title="Verified monthly revenue"
          description="Crop sales released on-chain, excluding pending escrow and mock records"
          className="xl:col-span-2"
        >
          <div className="h-72 p-5">
            {profile.dataQuality?.hasVerifiedSales ? (
              <TrendLine series={revenueSeries} label="Revenue" />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-sm text-slate-500">
                <Sprout className="w-8 h-8 text-slate-300 mb-2" />
                No verified released crop sales in this window.
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Risk indicators">
          {health?.riskIndicators?.length ? (
            <div className="divide-y divide-slate-100">
              {health.riskIndicators.map((indicator) => (
                <div key={indicator.key} className="px-5 py-4 flex items-start gap-3">
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 ${
                      indicator.severity === 'High' ? 'text-rose-500' : 'text-amber-500'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{humanize(indicator.key)}</p>
                    <p className="text-xs text-slate-500 mt-1">{indicator.message}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5 text-sm text-slate-500">No deterministic risk flags raised.</div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Released crop sales"
        description="Only sales with a real chain release transaction are included in verified revenue"
        className="mt-4"
      >
        {profile.sales?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Sale</th>
                  <th className="text-left px-5 py-3 font-medium">Batch</th>
                  <th className="text-right px-5 py-3 font-medium">Quantity</th>
                  <th className="text-right px-5 py-3 font-medium">Amount</th>
                  <th className="text-left px-5 py-3 font-medium">Released</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.sales.map((sale) => (
                  <tr key={sale.saleId}>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">{sale.saleId}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">{sale.batchId}</td>
                    <td className="px-5 py-3 text-right">
                      {formatNumber(sale.quantity)} {sale.unit}
                    </td>
                    <td className="px-5 py-3 text-right font-medium">
                      {formatPaise(sale.grossAmountPaise)}
                    </td>
                    <td className="px-5 py-3">{formatDate(sale.releasedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 text-sm text-slate-500">No verified released sales available.</div>
        )}
      </SectionCard>
    </div>
  );
};

export default FinanceFarmerProfile;
