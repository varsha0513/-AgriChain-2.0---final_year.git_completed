import React, { useEffect, useState } from 'react';
import { Activity, BadgePercent, Coins, RefreshCw } from 'lucide-react';
import { financeDashboardAPI } from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionCard,
  StatCard,
} from '../../components/finance/FinanceUI';
import { ComparisonBars, StatusDoughnut, TrendLine } from '../../components/finance/FinanceCharts';
import { formatPaise, humanize } from '../../utils/financeFormat';

const metric = (value) => (value === null || value === undefined ? '—' : `${value}%`);

const FinanceAnalytics = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeDashboardAPI.analytics();
      setData(payload.data);
    } catch (requestError) {
      setError(requestError.message || 'Could not load portfolio analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingBlock label="Calculating portfolio analytics..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const rates = data?.rates || {};
  const averages = data?.averages || {};
  const distribution = data?.distribution || {};
  const concentration = data?.portfolioConcentration || [];
  const maxConcentration = Math.max(
    1,
    ...concentration.map((row) => Number(row.principalPaise) || 0)
  );

  return (
    <div>
      <PageHeader
        eyebrow="Portfolio intelligence"
        title="Analytics"
        description="Rule-based portfolio metrics derived from recorded loans and installments. No predictive or AI scoring is used."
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
          label="Average loan size"
          value={formatPaise(averages.loanSizePaise)}
          hint="Across all facilities created"
          icon={Coins}
          tone="emerald"
        />
        <StatCard
          label="Average interest"
          value={`${((averages.interestRateBps || 0) / 100).toFixed(2)}%`}
          hint={`Average tenure ${averages.durationMonths || 0} months`}
          icon={BadgePercent}
          tone="slate"
        />
        <StatCard
          label="On-time repayment"
          value={metric(rates.onTimeRepaymentRatePct)}
          hint="Paid installments settled by due date"
          icon={Activity}
          tone="sky"
        />
        <StatCard
          label="Overdue rate"
          value={metric(rates.overdueInstallmentRatePct)}
          hint={`Completion ${metric(rates.completionRatePct)}`}
          icon={Activity}
          tone={rates.overdueInstallmentRatePct ? 'rose' : 'amber'}
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard title="Disbursement series" description="12-month principal deployment" className="xl:col-span-2">
          <div className="h-72 p-5">
            <TrendLine series={data?.disbursementSeries || []} label="Disbursed" />
          </div>
        </SectionCard>
        <SectionCard title="Repayment inflow" description="Installments collected">
          <div className="h-72 p-5">
            <ComparisonBars
              series={data?.repaymentSeries || []}
              label="Collected"
              color="#0ea5e9"
            />
          </div>
        </SectionCard>
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard title="Concentration by farmer" description="Top exposures by principal" className="xl:col-span-2">
          {concentration.length === 0 ? (
            <div className="p-5 text-sm text-slate-500">No loan exposure yet.</div>
          ) : (
            <div className="p-5 space-y-4">
              {concentration.map((row) => (
                <div key={row.farmerId}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">{row.name}</span>
                    <span className="text-slate-500">
                      {formatPaise(row.principalPaise)} · {row.loans} loan(s)
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressBar value={(row.principalPaise / maxConcentration) * 100} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="Loans by purpose">
          <div className="h-72 p-5">
            {distribution.byPurpose?.length ? (
              <StatusDoughnut
                rows={distribution.byPurpose.map((row) => ({
                  label: humanize(row.label),
                  count: row.count,
                }))}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No data
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Season distribution" description="Loan count and principal by crop season" className="mt-4">
        {distribution.byCropSeason?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Season</th>
                  <th className="text-right px-5 py-3 font-medium">Loans</th>
                  <th className="text-right px-5 py-3 font-medium">Principal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {distribution.byCropSeason.map((row) => (
                  <tr key={row.label}>
                    <td className="px-5 py-3 text-slate-700">{row.label}</td>
                    <td className="px-5 py-3 text-right">{row.count}</td>
                    <td className="px-5 py-3 text-right font-medium">
                      {formatPaise(row.principalPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 text-sm text-slate-500">No season data yet.</div>
        )}
      </SectionCard>
    </div>
  );
};

export default FinanceAnalytics;
