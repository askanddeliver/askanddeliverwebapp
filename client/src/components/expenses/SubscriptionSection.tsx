import { FormEvent, useState } from 'react';
import { expensesApi } from '../../services/api';
import type { ExpenseCategory, ExpenseSubscription, ExpenseSummary } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import {
  COST_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  MONTH_LABELS,
  defaultDeductiblePercent,
  expenseErrorMessage,
  toDateInputValue,
} from './expenseLabels';

interface SubscriptionSectionProps {
  year: number;
  subscriptions: ExpenseSubscription[];
  summary: ExpenseSummary;
  onChanged: () => void;
}

export function SubscriptionSection({ year, subscriptions, summary, onChanged }: SubscriptionSectionProps) {
  const [editing, setEditing] = useState<ExpenseSubscription | null | undefined>(undefined);
  const [monthEdit, setMonthEdit] = useState<{ id: string; month: number } | null>(null);

  const visible = subscriptions.filter((sub) => sub.category !== 'HOME_OFFICE' && overlapsYear(sub, year));

  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Subscriptions</h2>
          <p className="mt-1 text-sm text-gray-500">
            Enter a tool once. Monthly and annual charges fill this year in full, including the start and end months. Skip or change a single month when a bill differs.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing(null)}>
          Add subscription
        </button>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-gray-500">No subscriptions overlap {year}. Add Adobe, hosting, or an annual domain once and the months fill in.</p>
      ) : (
        <div className="space-y-4">
          {visible.map((sub) => {
            const months = summary.subscriptionMonths.filter((month) => month.subscriptionId === sub._id);
            const yearTotal = summary.lines
              .filter((line) => line.subscriptionId === sub._id)
              .reduce((sum, line) => sum + line.deductibleAmount, 0);
            return (
              <div key={sub._id} className="rounded-xl border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-gray-900">{sub.vendor}</p>
                    <p className="text-sm text-gray-500">
                      {EXPENSE_CATEGORY_LABELS[sub.category]} · {sub.cadence === 'ANNUAL' ? 'Annual' : 'Monthly'}{' '}
                      {formatCurrency(sub.amount)}
                      {sub.cadence === 'ANNUAL' && sub.billMonth ? ` in ${MONTH_LABELS[sub.billMonth - 1]}` : ''}
                      {' · '}
                      {formatCurrency(yearTotal)} in {year}
                    </p>
                  </div>
                  <button type="button" className="text-sm font-medium text-primary-700" onClick={() => setEditing(sub)}>
                    Edit
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-6 gap-1 sm:grid-cols-12">
                  {months.map((month) => {
                    const active = month.state !== 'inactive';
                    return (
                      <button
                        key={month.month}
                        type="button"
                        disabled={!active}
                        onClick={() => setMonthEdit({ id: sub._id, month: month.month })}
                        className={`rounded-md px-1 py-1.5 text-center text-[11px] ${
                          month.state === 'billed'
                            ? 'bg-primary-50 text-primary-800'
                            : month.state === 'skipped'
                              ? 'bg-gray-100 text-gray-400 line-through'
                              : 'text-gray-300'
                        }`}
                      >
                        <div>{MONTH_LABELS[month.month - 1]}</div>
                        <div>{month.state === 'billed' && month.amount != null ? formatCurrency(month.amount) : month.state === 'skipped' ? 'Skip' : '—'}</div>
                      </button>
                    );
                  })}
                </div>
                {monthEdit?.id === sub._id && (
                  <MonthOverride
                    year={year}
                    subscription={sub}
                    month={monthEdit.month}
                    onClose={() => setMonthEdit(null)}
                    onChanged={onChanged}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing !== undefined && (
        <SubscriptionForm
          year={year}
          initial={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function overlapsYear(sub: ExpenseSubscription, year: number): boolean {
  const start = new Date(sub.startDate);
  const startKey = start.getFullYear() * 12 + start.getMonth();
  const yearStart = year * 12;
  const yearEnd = year * 12 + 11;
  let endKey = Number.POSITIVE_INFINITY;
  if (sub.endDate) {
    const end = new Date(sub.endDate);
    endKey = end.getFullYear() * 12 + end.getMonth();
  }
  return startKey <= yearEnd && endKey >= yearStart;
}

export function MonthOverride({
  year,
  subscription,
  month,
  onClose,
  onChanged,
}: {
  year: number;
  subscription: ExpenseSubscription;
  month: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const existing = subscription.overrides.find((override) => override.year === year && override.month === month);
  const [skipped, setSkipped] = useState(existing?.skipped === true);
  const [amount, setAmount] = useState(
    existing?.amount != null ? String(existing.amount) : String(subscription.amount)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (nextOverrides: ExpenseSubscription['overrides']) => {
    setSaving(true);
    setError(null);
    try {
      await expensesApi.updateSubscription(subscription._id, { overrides: nextOverrides });
      onChanged();
      onClose();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not update this month.'));
      setSaving(false);
    }
  };

  const onSave = () => {
    const rest = subscription.overrides.filter((override) => !(override.year === year && override.month === month));
    if (skipped) {
      void save([...rest, { year, month, skipped: true }]);
      return;
    }
    const parsed = Number(amount);
    if (!Number.isFinite(parsed)) {
      setError('Enter an amount for this month.');
      return;
    }
    if (parsed === subscription.amount) {
      void save(rest);
      return;
    }
    void save([...rest, { year, month, skipped: false, amount: parsed }]);
  };

  return (
    <div className="mt-3 rounded-lg bg-gray-50 p-3">
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <p className="text-sm font-medium text-gray-900">{MONTH_LABELS[month - 1]} {year}</p>
      <label className="mt-2 flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={skipped} onChange={(e) => setSkipped(e.target.checked)} />
        Skip this month
      </label>
      {!skipped && (
        <label className="mt-2 block text-sm text-gray-700">
          Amount this month
          <input type="number" step="0.01" className="input mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-primary" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save month'}
        </button>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function SubscriptionForm({
  year,
  initial,
  onClose,
  onSaved,
}: {
  year: number;
  initial: ExpenseSubscription | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [vendor, setVendor] = useState(initial?.vendor || '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [cadence, setCadence] = useState<'MONTHLY' | 'ANNUAL'>(initial?.cadence || 'MONTHLY');
  const [billMonth, setBillMonth] = useState(String(initial?.billMonth || 1));
  const [startDate, setStartDate] = useState(initial ? toDateInputValue(initial.startDate) : `${year}-01-01`);
  const [endDate, setEndDate] = useState(toDateInputValue(initial?.endDate));
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category || 'SOFTWARE');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [percent, setPercent] = useState(String(initial?.deductiblePercent ?? defaultDeductiblePercent(initial?.category || 'SOFTWARE')));
  const [percentTouched, setPercentTouched] = useState(Boolean(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number(amount);
    const parsedPercent = Number(percent);
    if (!vendor.trim() || !startDate || !Number.isFinite(parsed)) {
      setError('Vendor, amount, and start date are required.');
      return;
    }
    if (!Number.isFinite(parsedPercent) || parsedPercent < 0 || parsedPercent > 100) {
      setError(category === 'PHONE_INTERNET'
        ? 'Business use must be between 0 and 100.'
        : 'Deductible percent must be between 0 and 100.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        vendor: vendor.trim(),
        amount: parsed,
        cadence,
        billMonth: cadence === 'ANNUAL' ? Number(billMonth) : undefined,
        startDate: toUTCStartOfDay(startDate),
        endDate: endDate ? toUTCStartOfDay(endDate) : '',
        category,
        notes: notes.trim(),
        deductiblePercent: Number(percent),
      };
      if (initial) await expensesApi.updateSubscription(initial._id, payload);
      else await expensesApi.createSubscription(payload);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save this subscription.'));
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!initial) return;
    if (!window.confirm(`Delete ${initial.vendor}? Past months will drop out of this year.`)) return;
    setSaving(true);
    try {
      await expensesApi.deleteSubscription(initial._id);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not delete this subscription.'));
      setSaving(false);
    }
  };

  return (
    <ExpenseModal title={initial ? 'Edit subscription' : 'Add subscription'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <label className="block text-sm font-medium text-gray-700">
          Vendor
          <input className="input mt-1" value={vendor} onChange={(e) => setVendor(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Amount each period
          <input type="number" step="0.01" className="input mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Category
          <select
            className="input mt-1"
            value={category}
            onChange={(e) => {
              const next = e.target.value as ExpenseCategory;
              setCategory(next);
              if (!percentTouched) setPercent(String(defaultDeductiblePercent(next)));
            }}
          >
            {COST_CATEGORIES.map((item) => (
              <option key={item} value={item}>{EXPENSE_CATEGORY_LABELS[item]}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Cadence
          <select className="input mt-1" value={cadence} onChange={(e) => setCadence(e.target.value as 'MONTHLY' | 'ANNUAL')}>
            <option value="MONTHLY">Monthly</option>
            <option value="ANNUAL">Annual</option>
          </select>
        </label>
        {cadence === 'ANNUAL' && (
          <label className="block text-sm font-medium text-gray-700">
            Billing month
            <select className="input mt-1" value={billMonth} onChange={(e) => setBillMonth(e.target.value)}>
              {MONTH_LABELS.map((label, index) => (
                <option key={label} value={index + 1}>{label}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-sm font-medium text-gray-700">
          Start date
          <input type="date" className="input mt-1" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          End date
          <input type="date" className="input mt-1" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <span className="mt-1 block text-xs font-normal text-gray-500">Leave blank while the subscription is still active. The end month still counts in full.</span>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          {category === 'PHONE_INTERNET' ? 'Business use' : 'Deductible percent'}
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            className="input mt-1"
            value={percent}
            onChange={(e) => {
              setPercentTouched(true);
              setPercent(e.target.value);
            }}
          />
          {category === 'PHONE_INTERNET' && (
            <span className="mt-1 block text-xs font-normal text-gray-500">
              Share of this bill that is business. This is separate from the home-office square-footage share.
            </span>
          )}
          {category === 'MEALS' && (
            <span className="mt-1 block text-xs font-normal text-gray-500">
              Meals start at 50%. Change the percent when this cost is different.
            </span>
          )}
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Notes
          <input className="input mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </label>
        <div className="flex items-center justify-between gap-3 pt-2">
          {initial ? (
            <button type="button" className="text-sm text-red-600" onClick={onDelete} disabled={saving}>Delete</button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </form>
    </ExpenseModal>
  );
}
