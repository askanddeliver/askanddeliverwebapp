import { FormEvent, useState } from 'react';
import { expensesApi } from '../../services/api';
import type { OutsideIncome } from '../../types';
import { formatCurrency, toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import { expenseErrorMessage, toDateInputValue } from './expenseLabels';

interface OutsideCashSectionProps {
  year: number;
  rows: OutsideIncome[];
  onChanged: () => void;
}

export function OutsideCashSection({ year, rows, onChanged }: OutsideCashSectionProps) {
  const [editing, setEditing] = useState<OutsideIncome | null | undefined>(undefined);

  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Other cash collected</h2>
          <p className="mt-1 text-sm text-gray-500">
            Money received outside this app. It counts in cash collected and profit, and it stays labeled as outside the app.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing(null)}>
          Add cash
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">No outside receipts in {year}.</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm">
          {rows.map((row) => (
            <li key={row._id} className="flex items-center justify-between gap-3 py-2">
              <span>
                <span className="text-gray-900">{row.description}</span>
                <span className="text-gray-500">
                  {' '}· {toDateInputValue(row.date)}
                  {row.payer ? ` · ${row.payer}` : ''}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-medium text-gray-900">{formatCurrency(row.amount)}</span>
                <button type="button" className="text-sm font-medium text-primary-700" onClick={() => setEditing(row)}>
                  Edit
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing !== undefined && (
        <CashForm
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

function CashForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: OutsideIncome | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(initial ? toDateInputValue(initial.date) : toDateInputValue(new Date().toISOString()));
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [description, setDescription] = useState(initial?.description || '');
  const [payer, setPayer] = useState(initial?.payer || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number(amount);
    if (!date || !description.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Date, description, and a positive amount are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        date: toUTCStartOfDay(date),
        amount: parsed,
        description: description.trim(),
        payer: payer.trim(),
      };
      if (initial) await expensesApi.updateOutsideCash(initial._id, payload);
      else await expensesApi.createOutsideCash(payload);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save this receipt.'));
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!initial) return;
    if (!window.confirm('Delete this outside receipt? It will leave cash collected.')) return;
    setSaving(true);
    try {
      await expensesApi.deleteOutsideCash(initial._id);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not delete this receipt.'));
      setSaving(false);
    }
  };

  return (
    <ExpenseModal title={initial ? 'Edit outside cash' : 'Add outside cash'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <label className="block text-sm font-medium text-gray-700">
          Date
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Amount
          <input type="number" min="0.01" step="0.01" className="input mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Description
          <input className="input mt-1" value={description} onChange={(e) => setDescription(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Payer
          <input className="input mt-1" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Optional" />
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
