import { useState } from 'react';
import type { BusinessExpense, ExpenseSubscription, ExpenseSummary } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { ExpenseFormModal } from './ExpenseFormModal';
import { MonthOverride } from './SubscriptionSection';
import { HOME_OFFICE_LABELS, MONTH_LABELS, toDateInputValue } from './expenseLabels';

interface HomeOfficeSectionProps {
  year: number;
  expenses: BusinessExpense[];
  subscriptions: ExpenseSubscription[];
  summary: ExpenseSummary;
  onChanged: () => void;
  onSaveSqft: (home: number | null, office: number | null) => Promise<void>;
  saving: boolean;
}

type HomeEditor =
  | { expense: BusinessExpense | null; subscription: ExpenseSubscription | null }
  | undefined;

export function HomeOfficeSection({
  year,
  expenses,
  subscriptions,
  summary,
  onChanged,
  onSaveSqft,
  saving,
}: HomeOfficeSectionProps) {
  const costs = expenses.filter((expense) => expense.category === 'HOME_OFFICE');
  const repeating = subscriptions.filter((sub) => sub.category === 'HOME_OFFICE' && overlapsYear(sub, year));
  const [home, setHome] = useState(summary.settings.homeSquareFeet?.toString() ?? '');
  const [office, setOffice] = useState(summary.settings.officeSquareFeet?.toString() ?? '');
  const [adding, setAdding] = useState<HomeEditor>(undefined);
  const [monthEdit, setMonthEdit] = useState<{ id: string; month: number } | null>(null);

  const lineFor = (id: string) => summary.lines.find((line) => line.expenseId === id);
  const percent = summary.settings.businessUsePercent;
  const empty = costs.length === 0 && repeating.length === 0;

  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Home office</h2>
          <p className="mt-1 text-sm text-gray-500">
            Office square feet divided by home square feet is the share applied to indirect costs. Direct office-only costs count in full. A monthly or annual bill fills each period. Changing the square footage updates {year} without rewriting old rows.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setAdding({ expense: null, subscription: null })}>
          Add home cost
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl bg-gray-50 p-4">
        <label className="text-sm font-medium text-gray-700">
          Home sq ft
          <input type="number" min="1" className="input mt-1 w-32" value={home} onChange={(e) => setHome(e.target.value)} />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Office sq ft
          <input type="number" min="0" className="input mt-1 w-32" value={office} onChange={(e) => setOffice(e.target.value)} />
        </label>
        <p className="pb-2 text-sm text-gray-700">
          Business use: {percent == null ? 'Enter both to calculate' : `${percent}%`}
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={saving}
          onClick={() => void onSaveSqft(home === '' ? null : Number(home), office === '' ? null : Number(office))}
        >
          {saving ? 'Saving…' : 'Save square feet'}
        </button>
      </div>

      <HomeOfficeComparison summary={summary} />

      {empty ? (
        <p className="text-sm text-gray-500">
          No home office costs in {year}. Add internet or insurance as monthly, a once-a-year bill as annual, and a repair as one time.
        </p>
      ) : (
        <div className="space-y-4">
          {repeating.map((sub) => {
            const months = summary.subscriptionMonths.filter((month) => month.subscriptionId === sub._id);
            const yearDeductible = summary.lines
              .filter((line) => line.subscriptionId === sub._id)
              .reduce((sum, line) => sum + line.deductibleAmount, 0);
            const schedule = sub.cadence === 'ANNUAL'
              ? `Annual · ${MONTH_LABELS[(sub.billMonth || 1) - 1]}`
              : 'Monthly';
            return (
              <div key={sub._id} className="rounded-xl border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-gray-900">{sub.notes || sub.vendor}</p>
                    <p className="text-sm text-gray-500">
                      {schedule}
                      {sub.vendor && sub.notes && sub.vendor !== sub.notes ? ` · ${sub.vendor}` : ''}
                      {' · '}
                      {sub.homeOfficeTreatment ? HOME_OFFICE_LABELS[sub.homeOfficeTreatment] : 'Indirect'}
                      {' · '}
                      {formatCurrency(sub.amount)} each period · {formatCurrency(yearDeductible)} deductible in {year}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-sm font-medium text-primary-700"
                    onClick={() => setAdding({ expense: null, subscription: sub })}
                  >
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
                        <div>
                          {month.state === 'billed' && month.amount != null
                            ? formatCurrency(month.amount)
                            : month.state === 'skipped'
                              ? 'Skip'
                              : '—'}
                        </div>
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

          {costs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Cost</th>
                    <th className="py-2 pr-3 font-medium">Treatment</th>
                    <th className="py-2 pr-3 font-medium">Amount</th>
                    <th className="py-2 pr-3 font-medium">Deductible</th>
                    <th className="py-2 font-medium"> </th>
                  </tr>
                </thead>
                <tbody>
                  {costs.map((cost) => {
                    const line = lineFor(cost._id);
                    return (
                      <tr key={cost._id} className="border-t border-gray-100">
                        <td className="whitespace-nowrap py-2 pr-3">{toDateInputValue(cost.date)}</td>
                        <td className="py-2 pr-3">
                          <div className="text-gray-900">{cost.description}</div>
                          {cost.vendor && <div className="text-xs text-gray-500">{cost.vendor}</div>}
                        </td>
                        <td className="py-2 pr-3">{cost.homeOfficeTreatment ? HOME_OFFICE_LABELS[cost.homeOfficeTreatment] : '—'}</td>
                        <td className="py-2 pr-3">{formatCurrency(cost.amount)}</td>
                        <td className="py-2 pr-3">{line ? formatCurrency(line.deductibleAmount) : '—'}</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            className="text-sm font-medium text-primary-700"
                            onClick={() => setAdding({ expense: cost, subscription: null })}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {adding && (
        <ExpenseFormModal
          title={adding.expense || adding.subscription ? 'Edit home cost' : 'Add home cost'}
          initial={adding.expense}
          initialSubscription={adding.subscription}
          lockedCategory="HOME_OFFICE"
          onClose={() => {
            setAdding(undefined);
            onChanged();
          }}
          onSaved={() => {
            setAdding(undefined);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function HomeOfficeComparison({ summary }: { summary: ExpenseSummary }) {
  const office = summary.settings.officeSquareFeet;
  const comparison = summary.homeOffice;
  return (
    <div className="mb-4 rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-700">
      {comparison.simplifiedAmount == null ? (
        <p>Enter office square feet to compare the simplified method, $5 per square foot, capped at 300.</p>
      ) : (
        <p>
          Simplified method would be {formatCurrency(comparison.simplifiedAmount)} ($5 × {comparison.simplifiedSquareFeet} sq ft
          {office != null && office > 300 ? ', capped at 300' : ''}). Indirect costs this year deduct {formatCurrency(comparison.indirectDeductible)}.
          {comparison.directDeductible > 0
            ? ` Direct costs deduct ${formatCurrency(comparison.directDeductible)} in full.`
            : ''}{' '}
          This comparison does not change the deductible total.
        </p>
      )}
    </div>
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
