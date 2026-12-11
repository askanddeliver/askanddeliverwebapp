import { FormEvent, useState } from 'react';
import { expensesApi } from '../../services/api';
import type { BusinessExpense, ExpenseCategory, HomeOfficeTreatment, TravelKind } from '../../types';
import { toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import {
  COST_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  HOME_OFFICE_LABELS,
  TRAVEL_KIND_LABELS,
  defaultDeductiblePercent,
  expenseErrorMessage,
  toDateInputValue,
} from './expenseLabels';

interface ExpenseFormModalProps {
  title: string;
  initial?: BusinessExpense | null;
  lockedCategory?: ExpenseCategory;
  defaultCategory?: ExpenseCategory;
  onClose: () => void;
  onSaved: () => void;
}

export function ExpenseFormModal({
  title,
  initial,
  lockedCategory,
  defaultCategory = 'SOFTWARE',
  onClose,
  onSaved,
}: ExpenseFormModalProps) {
  const startingCategory = lockedCategory || initial?.category || defaultCategory;
  const [date, setDate] = useState(initial ? toDateInputValue(initial.date) : toDateInputValue(new Date().toISOString()));
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [category, setCategory] = useState<ExpenseCategory>(startingCategory);
  const [vendor, setVendor] = useState(initial?.vendor || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [percent, setPercent] = useState(String(initial?.deductiblePercent ?? defaultDeductiblePercent(startingCategory)));
  const [percentTouched, setPercentTouched] = useState(false);
  const [travelKind, setTravelKind] = useState<TravelKind>(initial?.travelKind || 'AIRFARE');
  const [treatment, setTreatment] = useState<HomeOfficeTreatment>(initial?.homeOfficeTreatment || 'INDIRECT');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [recordId, setRecordId] = useState(initial?._id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = lockedCategory ? [lockedCategory] : COST_CATEGORIES;

  const onCategory = (next: ExpenseCategory) => {
    setCategory(next);
    if (!percentTouched) setPercent(String(defaultDeductiblePercent(next)));
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsedAmount = Number(amount);
    if (!date) {
      setError('Choose a date.');
      return;
    }
    if (!Number.isFinite(parsedAmount)) {
      setError('Enter an amount. Use a negative number for a refund.');
      return;
    }
    if (!description.trim()) {
      setError('Add a description.');
      return;
    }
    const parsedPercent = Number(percent);
    if (!Number.isFinite(parsedPercent) || parsedPercent < 0 || parsedPercent > 100) {
      setError('Deductible percent must be between 0 and 100.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        date: toUTCStartOfDay(date),
        amount: parsedAmount,
        category,
        vendor: vendor.trim() || undefined,
        description: description.trim(),
        deductiblePercent: parsedPercent,
        travelKind: category === 'TRAVEL' ? travelKind : undefined,
        homeOfficeTreatment: category === 'HOME_OFFICE' ? treatment : undefined,
      };
      let id = recordId;
      if (id) {
        await expensesApi.update(id, payload);
      } else {
        const saved = await expensesApi.create(payload);
        id = saved.data._id;
        setRecordId(id);
      }
      if (receiptFile) {
        try {
          await expensesApi.uploadReceipt(id, receiptFile);
        } catch (err) {
          setError(expenseErrorMessage(err, 'The cost was saved, but the receipt did not upload. You can try the file again.'));
          setSaving(false);
          return;
        }
      }
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save this cost.'));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!recordId) return;
    if (!window.confirm('Delete this cost?')) return;
    setSaving(true);
    try {
      await expensesApi.delete(recordId);
      onSaved();
      onClose();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not delete this cost.'));
      setSaving(false);
    }
  };

  const onRemoveReceipt = async () => {
    if (!initial?.receiptUrl || !recordId) return;
    setSaving(true);
    try {
      await expensesApi.deleteReceipt(recordId);
      onSaved();
      onClose();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not remove the receipt.'));
      setSaving(false);
    }
  };

  return (
    <ExpenseModal title={title} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}
        <label className="block text-sm font-medium text-gray-700">
          Date
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Amount
          <input
            type="number"
            step="0.01"
            className="input mt-1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            required
          />
          <span className="mt-1 block text-xs font-normal text-gray-500">Use a negative amount for a refund.</span>
        </label>
        {lockedCategory ? (
          <p className="text-sm text-gray-600">
            Category: <span className="font-medium text-gray-900">{EXPENSE_CATEGORY_LABELS[lockedCategory]}</span>
          </p>
        ) : (
          <label className="block text-sm font-medium text-gray-700">
            Category
            <select
              className="input mt-1"
              value={category}
              onChange={(e) => onCategory(e.target.value as ExpenseCategory)}
            >
              {categories.map((item) => (
                <option key={item} value={item}>
                  {EXPENSE_CATEGORY_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        )}
        {category === 'EQUIPMENT' && (
          <p className="text-xs text-gray-500">
            Record the amount you expect to deduct this year. Depreciation and Section 179 stay with your tax preparer.
          </p>
        )}
        {category === 'TRAVEL' && (
          <label className="block text-sm font-medium text-gray-700">
            Travel type
            <select
              className="input mt-1"
              value={travelKind}
              onChange={(e) => setTravelKind(e.target.value as TravelKind)}
            >
              {(Object.keys(TRAVEL_KIND_LABELS) as TravelKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {TRAVEL_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
        )}
        {category === 'HOME_OFFICE' && (
          <label className="block text-sm font-medium text-gray-700">
            How this cost applies
            <select
              className="input mt-1"
              value={treatment}
              onChange={(e) => setTreatment(e.target.value as HomeOfficeTreatment)}
            >
              {(Object.keys(HOME_OFFICE_LABELS) as HomeOfficeTreatment[]).map((item) => (
                <option key={item} value={item}>
                  {HOME_OFFICE_LABELS[item]}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-gray-500">
              Indirect costs are multiplied by the office’s share of the home. Direct costs count in full.
            </span>
          </label>
        )}
        <label className="block text-sm font-medium text-gray-700">
          Vendor
          <input className="input mt-1" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Optional" />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Description
          <textarea
            className="input mt-1"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Deductible percent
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
          {category === 'MEALS' && (
            <span className="mt-1 block text-xs font-normal text-gray-500">
              Meals start at 50%. Change the percent when this cost is different.
            </span>
          )}
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Receipt
          <input
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
            className="mt-1 block w-full text-sm text-gray-600"
            onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
          />
          <span className="mt-1 block text-xs font-normal text-gray-500">JPEG, PNG, GIF, WebP, or PDF. 15 MB max.</span>
        </label>
        {initial?.receiptUrl && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <a href={initial.receiptUrl} target="_blank" rel="noreferrer" className="link">
              {initial.receiptOriginalName || 'View receipt'}
            </a>
            <button type="button" className="text-red-600 hover:text-red-700" onClick={onRemoveReceipt} disabled={saving}>
              Remove
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 pt-2">
          {recordId ? (
            <button type="button" className="text-sm text-red-600 hover:text-red-700" onClick={onDelete} disabled={saving}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </ExpenseModal>
  );
}
