import React, { useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { financeCalculatorAPI } from '../../services/financeApi';
import { formatPaise, humanize } from '../../utils/financeFormat';
import { ProgressBar } from './FinanceUI';

const frequencies = ['Monthly', 'Quarterly', 'Seasonal', 'Harvest'];
const methods = ['ReducingBalance', 'Flat'];

const LoanCalculator = ({
  initialAmountPaise = 0,
  initialDurationMonths = 12,
  onQuote,
  maxAmountPaise,
  compact = false,
}) => {
  const [rupees, setRupees] = useState(
    initialAmountPaise ? String(Math.round(initialAmountPaise / 100)) : ''
  );
  const [ratePct, setRatePct] = useState('12');
  const [durationMonths, setDurationMonths] = useState(String(initialDurationMonths));
  const [frequency, setFrequency] = useState('Monthly');
  const [method, setMethod] = useState('ReducingBalance');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');

  const payload = useMemo(() => {
    const principalPaise = Math.round(Number(rupees) * 100);
    const annualInterestRateBps = Math.round(Number(ratePct) * 100);
    const months = Number(durationMonths);
    return { principalPaise, annualInterestRateBps, durationMonths: months };
  }, [rupees, ratePct, durationMonths]);

  useEffect(() => {
    if (!payload.principalPaise || payload.principalPaise <= 0) {
      setQuote(null);
      setError('');
      if (onQuote) onQuote(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const response = await financeCalculatorAPI.quote({
          ...payload,
          repaymentFrequency: frequency,
          interestMethod: method,
        });
        setQuote(response.data);
        setError('');
        if (onQuote) onQuote(response.data);
      } catch (requestError) {
        setError(requestError.message || 'Could not calculate this quote');
        setQuote(null);
        if (onQuote) onQuote(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [payload, frequency, method, onQuote]);

  const overLimit =
    maxAmountPaise && payload.principalPaise > Number(maxAmountPaise);

  return (
    <div className={compact ? '' : 'rounded-2xl border border-slate-200 bg-white'}>
      <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
        <Calculator className="w-4 h-4 text-emerald-600" />
        <h3 className="font-semibold text-slate-900">Repayment calculator</h3>
      </div>
      <div className="p-5 grid md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Amount (INR)
            </span>
            <input
              type="number"
              min="1"
              value={rupees}
              onChange={(event) => setRupees(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="50000"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Annual interest rate (%)
            </span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={ratePct}
              onChange={(event) => setRatePct(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Duration (months)
            </span>
            <input
              type="number"
              min="1"
              max="120"
              value={durationMonths}
              onChange={(event) => setDurationMonths(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Frequency
              </span>
              <select
                value={frequency}
                onChange={(event) => setFrequency(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {frequencies.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Method
              </span>
              <select
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {methods.map((option) => (
                  <option key={option} value={option}>
                    {humanize(option)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {overLimit && (
            <p className="text-xs font-semibold text-rose-600">
              Offer cannot exceed the requested amount of {formatPaise(maxAmountPaise)}.
            </p>
          )}
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
        </div>

        <div className="rounded-xl bg-slate-900 text-white p-5 space-y-3">
          {quote?.quote ? (
            <>
              <p className="text-xs uppercase tracking-wider text-slate-400">Total repayment</p>
              <p className="text-3xl font-bold">{formatPaise(quote.quote.totalRepaymentPaise)}</p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-slate-400 text-xs">Interest</p>
                  <p className="font-semibold">{formatPaise(quote.quote.totalInterestPaise)}</p>
                </div>
                <div>
                  <p className="text-slate-400 text-xs">Installments</p>
                  <p className="font-semibold">{quote.quote.periods}</p>
                </div>
                <div>
                  <p className="text-slate-400 text-xs">Average / period</p>
                  <p className="font-semibold">
                    {formatPaise(quote.quote.averageInstallmentPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 text-xs">Periodic rate</p>
                  <p className="font-semibold">
                    {(quote.quote.periodicRateBps / 100).toFixed(2)}%
                  </p>
                </div>
              </div>
              {quote.affordability && (
                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
                    <span>Estimated DTI</span>
                    <span>{quote.affordability.debtToIncomePct ?? '—'}%</span>
                  </div>
                  <ProgressBar
                    value={quote.affordability.debtToIncomePct || 0}
                    tone={quote.affordability.withinLimit ? 'emerald' : 'rose'}
                  />
                  <p className="mt-2 text-xs text-slate-400">
                    {quote.affordability.withinLimit
                      ? 'Within the prototype affordability limit, subject to manual review.'
                      : 'Above the indicative affordability limit. A financier must review manually.'}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-400 min-h-[160px]">
              Enter an amount to preview repayments.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoanCalculator;
