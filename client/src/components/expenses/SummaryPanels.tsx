import { Link } from 'react-router-dom';
import { formatCurrency } from '../../utils/calculations';
import type { ExpenseCategory, ExpensePeriodTotals, ExpenseSummary } from '../../types';

function money(amount: number): string {
  return formatCurrency(amount);
}

function setAsideLabel(value: number | null): string {
  return value == null ? '—' : money(value);
}

function PeriodTable({
  caption,
  periods,
  showDue,
}: {
  caption: string;
  periods: ExpensePeriodTotals[];
  showDue?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <caption className="mb-2 text-left text-sm font-semibold text-gray-900">{caption}</caption>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
            <th className="py-2 pr-3 font-medium"> </th>
            {periods.map((period) => (
              <th key={period.key} className="px-2 py-2 font-medium whitespace-nowrap">
                <div>{period.label}</div>
                {showDue && period.dueLabel && (
                  <div className="mt-0.5 text-[11px] font-normal normal-case tracking-normal text-gray-400">
                    {period.dueLabel}
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['Cash collected', (period: ExpensePeriodTotals) => money(period.cashCollected)],
              ['Expenses', (period: ExpensePeriodTotals) => money(period.deductibleExpenses)],
              ['Profit', (period: ExpensePeriodTotals) => money(period.profit)],
              ['Set aside', (period: ExpensePeriodTotals) => setAsideLabel(period.setAside)],
            ] as const
          ).map(([label, read]) => (
            <tr key={label} className="border-t border-gray-100">
              <th className="whitespace-nowrap py-2 pr-3 text-left font-medium text-gray-600">{label}</th>
              {periods.map((period) => (
                <td
                  key={period.key}
                  className={`whitespace-nowrap px-2 py-2 text-gray-900 ${
                    label === 'Profit' && period.profit < 0 ? 'text-red-700' : ''
                  }`}
                >
                  {read(period)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface SummaryPanelsProps {
  summary: ExpenseSummary;
  setAsideDraft: string;
  onSetAsideDraft: (value: string) => void;
  onSaveSetAside: () => void;
  savingSetAside: boolean;
}

export function SummaryPanels({
  summary,
  setAsideDraft,
  onSetAsideDraft,
  onSaveSetAside,
  savingSetAside,
}: SummaryPanelsProps) {
  const year = summary.yearTotals;
  const outside = summary.outsideCash.total;
  const cards = [
    {
      label: 'Cash collected',
      value: money(year.cashCollected),
      hint: outside > 0
        ? `Paid invoices, plus ${money(outside)} received outside the app.`
        : 'Paid invoices, on the date they were marked paid.',
    },
    { label: 'Deductible expenses', value: money(year.deductibleExpenses), hint: 'Subscriptions, costs, mileage, home office, and team payouts.' },
    { label: 'Profit', value: money(year.profit), hint: 'Cash collected minus deductible expenses.' },
    {
      label: 'Set aside',
      value: setAsideLabel(year.setAside),
      hint: 'Your percent of profit, floored at zero. A planning estimate, not a tax return.',
    },
  ];

  return (
    <div className="space-y-6">
      {summary.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ul className="list-disc space-y-1 pl-5">
            {summary.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="card p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{card.label}</p>
            <p className={`mt-1 text-2xl font-semibold ${card.label === 'Profit' && year.profit < 0 ? 'text-red-700' : 'text-gray-900'}`}>
              {card.value}
            </p>
            <p className="mt-2 text-xs text-gray-500">{card.hint}</p>
          </div>
        ))}
      </div>

      <p className="text-sm text-gray-500">
        Unbilled time is not in cash collected.{' '}
        <Link to="/reports" className="link">
          Review it on Reports
        </Link>
        .
      </p>

      <div className="card">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-gray-700">
            Set-aside percent
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              className="input mt-1 w-32"
              value={setAsideDraft}
              onChange={(e) => onSetAsideDraft(e.target.value)}
              placeholder="30"
            />
          </label>
          <button type="button" className="btn-primary" onClick={onSaveSetAside} disabled={savingSetAside}>
            {savingSetAside ? 'Saving…' : 'Save percent'}
          </button>
          <p className="max-w-xl text-xs text-gray-500">
            Applied to profit for the year, each calendar quarter, and each estimated-tax window. Leave it blank until you choose a rate. Confirm the rate with your tax advisor.
          </p>
        </div>
        <PeriodTable caption="Months" periods={summary.months} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <PeriodTable caption="Calendar quarters" periods={summary.calendarQuarters} />
        </div>
        <div className="card">
          <PeriodTable caption="Estimated-tax windows" periods={summary.estimatedTaxWindows} showDue />
          <p className="mt-3 text-xs text-gray-500">
            These windows follow the usual sole-proprietor estimated payment dates, which are not the same as calendar quarters.
          </p>
        </div>
      </div>

      <div className="card">
        <h2 className="text-sm font-semibold text-gray-900">By category</h2>
        <p className="mt-1 text-xs text-gray-500">Form lines are worksheet hints for a preparer, not a filed return.</p>
        {summary.byCategory.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">Category totals appear after the first cost, subscription, trip, or team payout.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Worksheet hint</th>
                  <th className="py-2 pr-3 font-medium">Amount</th>
                  <th className="py-2 font-medium">Deductible</th>
                </tr>
              </thead>
              <tbody>
                {summary.byCategory.map((row) => (
                  <tr key={row.category} className="border-t border-gray-100">
                    <td className="py-2 pr-3 text-gray-900">{row.label}</td>
                    <td className="py-2 pr-3 text-gray-500">{row.scheduleCHint || '—'}</td>
                    <td className="py-2 pr-3 text-gray-700">{money(row.amount)}</td>
                    <td className="py-2 text-gray-900">{money(row.deductible)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <YearChecklist summary={summary} />
    </div>
  );
}

const CHECKLIST: { category: ExpenseCategory; title: string; detail: string }[] = [
  {
    category: 'MEALS',
    title: 'Travel meals',
    detail: 'Meals are 50% deductible. A trip with lodging and no meals is worth a second look.',
  },
  {
    category: 'EDUCATION',
    title: 'Registration and dues',
    detail: 'Conference fees and professional dues.',
  },
  {
    category: 'PAYMENT_FEES',
    title: 'Payment fees',
    detail: 'Stripe, PayPal, and bank fees.',
  },
  {
    category: 'EQUIPMENT',
    title: 'Equipment',
    detail: 'A laptop, monitor, or other hardware.',
  },
  {
    category: 'HOME_OFFICE',
    title: 'House interest and insurance',
    detail: 'Mortgage interest you paid, and the house portion of insurance. Principal is not a cost.',
  },
];

function YearChecklist({ summary }: { summary: ExpenseSummary }) {
  const deductibleFor = (category: ExpenseCategory) =>
    summary.byCategory.find((row) => row.category === category)?.deductible ?? 0;

  return (
    <div className="card">
      <h2 className="text-sm font-semibold text-gray-900">Year-end checklist</h2>
      <p className="mt-1 text-xs text-gray-500">
        A category with nothing recorded yet. It is a prompt, not a finding that the cost exists.
      </p>
      <ul className="mt-3 divide-y divide-gray-100 text-sm">
        {CHECKLIST.map((item) => {
          const open = deductibleFor(item.category) <= 0;
          return (
            <li key={item.category} className="flex items-start justify-between gap-3 py-2">
              <div>
                <p className="font-medium text-gray-900">{item.title}</p>
                <p className="text-xs text-gray-500">{item.detail}</p>
              </div>
              <span className={`shrink-0 text-xs font-medium ${open ? 'text-amber-700' : 'text-gray-500'}`}>
                {open ? 'Still open' : 'Recorded'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
