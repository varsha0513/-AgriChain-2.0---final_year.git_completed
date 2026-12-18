import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Trash2 } from 'lucide-react';
import { financeExpenseAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
} from '../../components/finance/FinanceUI';
import { formatDate, formatPaise, humanize } from '../../utils/financeFormat';

const categories = [
  'InputPurchase',
  'Operational',
  'Labour',
  'Transport',
  'Storage',
  'Equipment',
  'Other',
];

const today = () => new Date().toISOString().slice(0, 10);

const FarmerExpenses = () => {
  const [expenses, setExpenses] = useState([]);
  const [form, setForm] = useState({
    category: 'InputPurchase',
    description: '',
    amountRupees: '',
    expenseDate: today(),
    notes: '',
  });
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeExpenseAPI.list();
      setExpenses(payload.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load farm expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const total = useMemo(
    () => expenses.reduce((sum, expense) => sum + Number(expense.amountPaise || 0), 0),
    [expenses]
  );
  const currentMonth = useMemo(
    () =>
      expenses
        .filter((expense) => {
          const date = new Date(expense.expenseDate);
          const now = new Date();
          return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        })
        .reduce((sum, expense) => sum + Number(expense.amountPaise || 0), 0),
    [expenses]
  );

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      await financeExpenseAPI.create({
        category: form.category,
        description: form.description,
        amountPaise: Math.round(Number(form.amountRupees) * 100),
        expenseDate: form.expenseDate,
        source: 'SelfReported',
        notes: form.notes,
      });
      setForm({
        category: 'InputPurchase',
        description: '',
        amountRupees: '',
        expenseDate: today(),
        notes: '',
      });
      await load();
    } catch (requestError) {
      setFormError(requestError.message || 'Could not record the expense');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await financeExpenseAPI.remove(id);
      setExpenses((current) => current.filter((expense) => expense._id !== id));
    } catch (requestError) {
      setFormError(requestError.message || 'Could not delete the expense');
    }
  };

  if (loading) return <LoadingBlock label="Loading farm expenses..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader
        eyebrow="Farm expenses"
        title="Expense records"
        description="Record input, labour, transport, and equipment costs. Expenses feed the profitability and cash-flow factors of your health estimate."
      />

      <div className="grid sm:grid-cols-3 gap-4 mb-4">
        <StatCard label="Total recorded" value={formatPaise(total)} hint={`${expenses.length} entries`} icon={Receipt} tone="slate" />
        <StatCard label="This month" value={formatPaise(currentMonth)} hint="Self-reported expenses" icon={Receipt} tone="emerald" />
        <StatCard label="Data source" value="Self-reported" hint="Not independently verified" icon={Receipt} tone="amber" />
      </div>

      <div className="grid xl:grid-cols-3 gap-4">
        <SectionCard title="Add expense" className="xl:col-span-1">
          <form onSubmit={submit} className="p-5 space-y-3">
            {formError && (
              <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {formError}
              </p>
            )}
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Category</span>
              <select
                value={form.category}
                onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {humanize(category)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Description</span>
              <input
                required
                value={form.description}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Diesel for irrigation pump"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Amount (INR)</span>
              <input
                required
                type="number"
                min="1"
                value={form.amountRupees}
                onChange={(event) => setForm((current) => ({ ...current, amountRupees: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Date</span>
              <input
                required
                type="date"
                max={today()}
                value={form.expenseDate}
                onChange={(event) => setForm((current) => ({ ...current, expenseDate: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" /> {busy ? 'Saving...' : 'Record expense'}
            </button>
          </form>
        </SectionCard>

        <SectionCard title="Expense history" className="xl:col-span-2">
          {expenses.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No expenses yet" description="Record your first farm expense to improve profitability coverage." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Date</th>
                    <th className="text-left px-5 py-3 font-medium">Category</th>
                    <th className="text-left px-5 py-3 font-medium">Description</th>
                    <th className="text-right px-5 py-3 font-medium">Amount</th>
                    <th className="text-right px-5 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.map((expense) => (
                    <tr key={expense._id}>
                      <td className="px-5 py-3">{formatDate(expense.expenseDate)}</td>
                      <td className="px-5 py-3">{humanize(expense.category)}</td>
                      <td className="px-5 py-3 text-slate-600">{expense.description}</td>
                      <td className="px-5 py-3 text-right font-medium">
                        {formatPaise(expense.amountPaise)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => remove(expense._id)}
                          className="text-rose-600 hover:text-rose-800"
                          title="Delete expense"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export default FarmerExpenses;
