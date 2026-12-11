import { FormEvent, useState } from 'react';
import { expensesApi } from '../../services/api';
import type { BusinessExpense, ExpenseMileageBand, ExpenseSummary } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import { MONTH_LABELS, expenseErrorMessage, toDateInputValue } from './expenseLabels';

interface MileageSectionProps {
  year: number;
  expenses: BusinessExpense[];
  summary: ExpenseSummary;
  onChanged: () => void;
  onSaveBands: (bands: ExpenseMileageBand[]) => Promise<void>;
  savingBands: boolean;
}

export function MileageSection({
  year,
  expenses,
  summary,
  onChanged,
  onSaveBands,
  savingBands,
}: MileageSectionProps) {
  const trips = expenses.filter((expense) => expense.category === 'MILEAGE');
  const [editing, setEditing] = useState<BusinessExpense | null | undefined>(undefined);
  const [bands, setBands] = useState<ExpenseMileageBand[]>(summary.settings.mileageBands);

  const lineFor = (id: string) => summary.lines.find((line) => line.expenseId === id);

  const updateBand = (index: number, patch: Partial<ExpenseMileageBand>) => {
    setBands(bands.map((band, bandIndex) => (bandIndex === index ? { ...band, ...patch } : band)));
  };

  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Mileage</h2>
          <p className="mt-1 text-sm text-gray-500">
            Trips use cents per mile for {year}. The deductible amount is miles times that rate.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing(null)}>
          Add trip
        </button>
      </div>

      <div className="mb-4 rounded-xl bg-gray-50 p-4">
        <p className="text-sm text-gray-600">
          {summary.settings.mileageRateSource === 'default'
            ? `These are the IRS business standard mileage rates for ${year} until you save your own. 2026 changes on July 1. Enter cents, not dollars: 72.5 means $0.725 per mile.`
            : 'Cents per mile, not dollars. 72.5 means $0.725 per mile. Save the rate you want this year to use.'}
        </p>
        <div className="mt-3 space-y-2">
          {bands.map((band, index) => (
            <div key={`${band.startMonth}-${band.startDay}-${index}`} className="flex flex-wrap items-end gap-2">
              <label className="text-xs font-medium text-gray-600">
                Month
                <select
                  className="input mt-1"
                  value={band.startMonth}
                  onChange={(e) => updateBand(index, { startMonth: Number(e.target.value) })}
                >
                  {MONTH_LABELS.map((label, monthIndex) => (
                    <option key={label} value={monthIndex + 1}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-gray-600">
                Day
                <input
                  type="number"
                  min="1"
                  max="31"
                  className="input mt-1 w-20"
                  value={band.startDay}
                  onChange={(e) => updateBand(index, { startDay: Number(e.target.value) })}
                />
              </label>
              <label className="text-xs font-medium text-gray-600">
                Cents / mile
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className="input mt-1 w-28"
                  value={band.centsPerMile}
                  onChange={(e) => updateBand(index, { centsPerMile: Number(e.target.value) })}
                />
              </label>
              <button
                type="button"
                className="text-sm text-red-600"
                onClick={() => setBands(bands.filter((_, bandIndex) => bandIndex !== index))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setBands([...bands, { startMonth: 1, startDay: 1, centsPerMile: 0 }])}
          >
            Add rate
          </button>
          <button type="button" className="btn-primary" disabled={savingBands} onClick={() => void onSaveBands(bands)}>
            {savingBands ? 'Saving…' : 'Save mileage rates'}
          </button>
        </div>
      </div>

      {trips.length === 0 ? (
        <p className="text-sm text-gray-500">No trips in {year}. Add a date, miles, and purpose.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Purpose</th>
                <th className="py-2 pr-3 font-medium">Miles</th>
                <th className="py-2 pr-3 font-medium">Deductible</th>
                <th className="py-2 font-medium"> </th>
              </tr>
            </thead>
            <tbody>
              {trips.map((trip) => {
                const line = lineFor(trip._id);
                return (
                  <tr key={trip._id} className="border-t border-gray-100">
                    <td className="py-2 pr-3 whitespace-nowrap">{toDateInputValue(trip.date)}</td>
                    <td className="py-2 pr-3">
                      <div className="text-gray-900">{trip.description}</div>
                      {(trip.mileageFrom || trip.mileageTo) && (
                        <div className="text-xs text-gray-500">
                          {[trip.mileageFrom, trip.mileageTo].filter(Boolean).join(' → ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3">{trip.miles ?? 0}</td>
                    <td className="py-2 pr-3">{line ? formatCurrency(line.deductibleAmount) : 'Rate needed'}</td>
                    <td className="py-2 text-right">
                      <button type="button" className="text-sm font-medium text-primary-700" onClick={() => setEditing(trip)}>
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

      {editing !== undefined && (
        <TripForm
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

function TripForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: BusinessExpense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(initial ? toDateInputValue(initial.date) : toDateInputValue(new Date().toISOString()));
  const [miles, setMiles] = useState(initial?.miles != null ? String(initial.miles) : '');
  const [purpose, setPurpose] = useState(initial?.description || '');
  const [from, setFrom] = useState(initial?.mileageFrom || '');
  const [to, setTo] = useState(initial?.mileageTo || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsedMiles = Number(miles);
    if (!date || !purpose.trim() || !Number.isFinite(parsedMiles) || parsedMiles < 0) {
      setError('Date, miles, and purpose are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        date: toUTCStartOfDay(date),
        category: 'MILEAGE' as const,
        miles: parsedMiles,
        description: purpose.trim(),
        mileageFrom: from.trim() || undefined,
        mileageTo: to.trim() || undefined,
        deductiblePercent: 100,
        amount: 0,
      };
      if (initial) await expensesApi.update(initial._id, payload);
      else await expensesApi.create(payload);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save this trip.'));
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!initial) return;
    if (!window.confirm('Delete this trip?')) return;
    setSaving(true);
    try {
      await expensesApi.delete(initial._id);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not delete this trip.'));
      setSaving(false);
    }
  };

  return (
    <ExpenseModal title={initial ? 'Edit trip' : 'Add trip'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <label className="block text-sm font-medium text-gray-700">
          Date
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Miles
          <input type="number" min="0" step="0.1" className="input mt-1" value={miles} onChange={(e) => setMiles(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Purpose
          <input className="input mt-1" value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          From
          <input className="input mt-1" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Optional" />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          To
          <input className="input mt-1" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Optional" />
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
