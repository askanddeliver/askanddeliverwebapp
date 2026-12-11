import { useState } from 'react';
import type { BusinessExpense, ExpenseSummary } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { ExpenseFormModal } from './ExpenseFormModal';
import { HOME_OFFICE_LABELS, toDateInputValue } from './expenseLabels';

interface HomeOfficeSectionProps {
  year: number;
  expenses: BusinessExpense[];
  summary: ExpenseSummary;
  onChanged: () => void;
  onSaveSqft: (home: number | null, office: number | null) => Promise<void>;
  saving: boolean;
}

export function HomeOfficeSection({
  year,
  expenses,
  summary,
  onChanged,
  onSaveSqft,
  saving,
}: HomeOfficeSectionProps) {
  const costs = expenses.filter((expense) => expense.category === 'HOME_OFFICE');
  const [home, setHome] = useState(summary.settings.homeSquareFeet?.toString() ?? '');
  const [office, setOffice] = useState(summary.settings.officeSquareFeet?.toString() ?? '');
  const [adding, setAdding] = useState<BusinessExpense | null | undefined>(undefined);

  const lineFor = (id: string) => summary.lines.find((line) => line.expenseId === id);
  const percent = summary.settings.businessUsePercent;

  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Home office</h2>
          <p className="mt-1 text-sm text-gray-500">
            Office square feet divided by home square feet is the share applied to indirect costs. Direct office-only costs count in full. Changing the square footage updates {year} without rewriting old rows.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setAdding(null)}>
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

      {costs.length === 0 ? (
        <p className="text-sm text-gray-500">
          No home office costs in {year}. Add rent, utilities, insurance, or repairs as indirect, and office-only purchases as direct.
        </p>
      ) : (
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
                    <td className="py-2 pr-3 whitespace-nowrap">{toDateInputValue(cost.date)}</td>
                    <td className="py-2 pr-3">
                      <div className="text-gray-900">{cost.description}</div>
                      {cost.vendor && <div className="text-xs text-gray-500">{cost.vendor}</div>}
                    </td>
                    <td className="py-2 pr-3">{cost.homeOfficeTreatment ? HOME_OFFICE_LABELS[cost.homeOfficeTreatment] : '—'}</td>
                    <td className="py-2 pr-3">{formatCurrency(cost.amount)}</td>
                    <td className="py-2 pr-3">{line ? formatCurrency(line.deductibleAmount) : '—'}</td>
                    <td className="py-2 text-right">
                      <button type="button" className="text-sm font-medium text-primary-700" onClick={() => setAdding(cost)}>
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

      {adding !== undefined && (
        <ExpenseFormModal
          title={adding ? 'Edit home cost' : 'Add home cost'}
          initial={adding}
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
