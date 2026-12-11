import { FormEvent, useState } from 'react';
import { expensesApi } from '../../services/api';
import type { BusinessExpense, Client, ExpenseCategory, ExpenseSubscription, HomeOfficeTreatment, TravelKind, User } from '../../types';
import { toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import {
  COST_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  HOME_OFFICE_LABELS,
  MONTH_LABELS,
  TRAVEL_KIND_LABELS,
  defaultDeductiblePercent,
  expenseErrorMessage,
  toDateInputValue,
} from './expenseLabels';

type HomeCadence = 'ONE_TIME' | 'MONTHLY' | 'ANNUAL';

interface ExpenseFormModalProps {
  title: string;
  initial?: BusinessExpense | null;
  initialSubscription?: ExpenseSubscription | null;
  lockedCategory?: ExpenseCategory;
  defaultCategory?: ExpenseCategory;
  clients?: Client[];
  team?: User[];
  onClose: () => void;
  onSaved: () => void;
}

export function ExpenseFormModal({
  title,
  initial,
  initialSubscription,
  lockedCategory,
  defaultCategory = 'SOFTWARE',
  clients = [],
  team = [],
  onClose,
  onSaved,
}: ExpenseFormModalProps) {
  const startingCategory = lockedCategory || initial?.category || initialSubscription?.category || defaultCategory;
  const [date, setDate] = useState(
    initialSubscription
      ? toDateInputValue(initialSubscription.startDate)
      : initial
        ? toDateInputValue(initial.date)
        : toDateInputValue(new Date().toISOString())
  );
  const [amount, setAmount] = useState(
    initialSubscription ? String(initialSubscription.amount) : initial ? String(initial.amount) : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(startingCategory);
  const [vendor, setVendor] = useState(initialSubscription?.vendor || initial?.vendor || '');
  const [description, setDescription] = useState(
    initialSubscription ? (initialSubscription.notes || initialSubscription.vendor) : (initial?.description || '')
  );
  const [percent, setPercent] = useState(String(
    initialSubscription?.deductiblePercent
      ?? initial?.deductiblePercent
      ?? defaultDeductiblePercent(startingCategory)
  ));
  const [percentTouched, setPercentTouched] = useState(false);
  const [travelKind, setTravelKind] = useState<TravelKind>(initial?.travelKind || 'AIRFARE');
  const [treatment, setTreatment] = useState<HomeOfficeTreatment>(
    initialSubscription?.homeOfficeTreatment || initial?.homeOfficeTreatment || 'INDIRECT'
  );
  const [cadence, setCadence] = useState<HomeCadence>(initialSubscription?.cadence || 'ONE_TIME');
  const [billMonth, setBillMonth] = useState(String(initialSubscription?.billMonth || new Date().getMonth() + 1));
  const [endDate, setEndDate] = useState(toDateInputValue(initialSubscription?.endDate));
  const [countsToward1099, setCountsToward1099] = useState(initial?.countsToward1099 === true);
  const [payeeAuth0Id, setPayeeAuth0Id] = useState(initial?.payeeAuth0Id || '');
  const [reimbursedClientId, setReimbursedClientId] = useState(initial?.reimbursedClientId || '');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [recordId, setRecordId] = useState(initial?._id ?? '');
  const [subscriptionId, setSubscriptionId] = useState(initialSubscription?._id ?? '');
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
      setError(category === 'PHONE_INTERNET'
        ? 'Business use must be between 0 and 100.'
        : 'Deductible percent must be between 0 and 100.');
      return;
    }
    if (countsToward1099 && category !== 'MILEAGE' && lockedCategory !== 'HOME_OFFICE' && !vendor.trim()) {
      setError('A 1099 payee needs a vendor name.');
      return;
    }

    setSaving(true);
    try {
      if (lockedCategory === 'HOME_OFFICE' && (cadence === 'MONTHLY' || cadence === 'ANNUAL')) {
        const subscriptionPayload = {
          vendor: vendor.trim() || description.trim(),
          amount: parsedAmount,
          cadence,
          billMonth: cadence === 'ANNUAL' ? Number(billMonth) : undefined,
          startDate: toUTCStartOfDay(date),
          endDate: endDate ? toUTCStartOfDay(endDate) : '',
          category: 'HOME_OFFICE' as const,
          notes: description.trim(),
          deductiblePercent: parsedPercent,
          homeOfficeTreatment: treatment,
        };
        if (subscriptionId) {
          await expensesApi.updateSubscription(subscriptionId, subscriptionPayload);
        } else {
          const created = await expensesApi.createSubscription(subscriptionPayload);
          setSubscriptionId(created.data._id);
          if (recordId) {
            await expensesApi.delete(recordId);
            setRecordId('');
          }
        }
        onSaved();
        return;
      }

      if (subscriptionId) {
        const created = await expensesApi.create({
          date: toUTCStartOfDay(date),
          amount: parsedAmount,
          category,
          vendor: vendor.trim() || undefined,
          description: description.trim(),
          deductiblePercent: parsedPercent,
          homeOfficeTreatment: treatment,
        });
        await expensesApi.deleteSubscription(subscriptionId);
        setSubscriptionId('');
        setRecordId(created.data._id);
        if (receiptFile) await expensesApi.uploadReceipt(created.data._id, receiptFile);
        onSaved();
        return;
      }

      const trackPayee = category !== 'MILEAGE' && category !== 'HOME_OFFICE';
      const payload = {
        date: toUTCStartOfDay(date),
        amount: parsedAmount,
        category,
        vendor: vendor.trim() || undefined,
        description: description.trim(),
        deductiblePercent: parsedPercent,
        travelKind: category === 'TRAVEL' ? travelKind : undefined,
        homeOfficeTreatment: category === 'HOME_OFFICE' ? treatment : undefined,
        countsToward1099: trackPayee && countsToward1099,
        payeeAuth0Id: trackPayee && countsToward1099 ? payeeAuth0Id : '',
        reimbursedClientId: trackPayee ? reimbursedClientId : '',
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

  const repeatingHome = lockedCategory === 'HOME_OFFICE' && cadence !== 'ONE_TIME';

  const onDelete = async () => {
    if (!recordId && !subscriptionId) return;
    if (!window.confirm(subscriptionId ? 'Delete this repeating home cost? Filled months will drop out of the year.' : 'Delete this cost?')) return;
    setSaving(true);
    try {
      if (repeatingHome && subscriptionId) await expensesApi.deleteSubscription(subscriptionId);
      else if (recordId) await expensesApi.delete(recordId);
      onSaved();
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
        {lockedCategory === 'HOME_OFFICE' && (
          <label className="block text-sm font-medium text-gray-700">
            How often
            <select
              className="input mt-1"
              value={cadence}
              onChange={(e) => setCadence(e.target.value as HomeCadence)}
            >
              <option value="ONE_TIME">One time</option>
              <option value="MONTHLY">Monthly</option>
              <option value="ANNUAL">Annual</option>
            </select>
            {repeatingHome && (
              <span className="mt-1 block text-xs font-normal text-gray-500">
                The amount repeats through the year, including the start and end months. The home office share is applied to each one. You can skip or change a month from the list after saving.
              </span>
            )}
          </label>
        )}
        <label className="block text-sm font-medium text-gray-700">
          {repeatingHome ? 'Start date' : 'Date'}
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        {cadence === 'ANNUAL' && lockedCategory === 'HOME_OFFICE' && (
          <label className="block text-sm font-medium text-gray-700">
            Billing month
            <select className="input mt-1" value={billMonth} onChange={(e) => setBillMonth(e.target.value)}>
              {MONTH_LABELS.map((label, index) => (
                <option key={label} value={index + 1}>{label}</option>
              ))}
            </select>
          </label>
        )}
        {repeatingHome && (
          <label className="block text-sm font-medium text-gray-700">
            End date
            <input type="date" className="input mt-1" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            <span className="mt-1 block text-xs font-normal text-gray-500">Leave blank while the bill is still active. The end month still counts in full.</span>
          </label>
        )}
        <label className="block text-sm font-medium text-gray-700">
          {repeatingHome ? 'Amount each period' : 'Amount'}
          <input
            type="number"
            step="0.01"
            className="input mt-1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            required
          />
          <span className="mt-1 block text-xs font-normal text-gray-500">
            {repeatingHome
              ? 'Enter the full bill. Indirect costs are reduced by the office share when the year is totaled.'
              : 'Use a negative amount for a refund.'}
          </span>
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
              Indirect costs are multiplied by the office’s share of the home. Direct costs count in full. Phone and internet use their own business-use share under Phone and internet.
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
        {category !== 'MILEAGE' && category !== 'HOME_OFFICE' && (
          <>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                className="mt-1"
                checked={countsToward1099}
                onChange={(e) => setCountsToward1099(e.target.checked)}
              />
              <span>
                Counts toward a 1099
                <span className="mt-1 block text-xs font-normal text-gray-500">
                  Adds this payment to the payee’s year total, next to paid pay stubs. The vendor is the payee.
                </span>
              </span>
            </label>
            {countsToward1099 && team.filter((person) => person.role === 'admin' || person.role === 'member').length > 0 && (
              <label className="block text-sm font-medium text-gray-700">
                Team member
                <select
                  className="input mt-1"
                  value={payeeAuth0Id}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPayeeAuth0Id(next);
                    const person = team.find((member) => member.auth0Id === next);
                    if (person && !vendor.trim()) setVendor(person.name);
                  }}
                >
                  <option value="">Not on the team</option>
                  {team
                    .filter((person) => person.role === 'admin' || person.role === 'member')
                    .map((person) => (
                      <option key={person.auth0Id} value={person.auth0Id}>
                        {person.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="block text-sm font-medium text-gray-700">
              Client paying this back
              <select
                className="input mt-1"
                value={reimbursedClientId}
                onChange={(e) => setReimbursedClientId(e.target.value)}
              >
                <option value="">Not reimbursed</option>
                {clients.map((client) => (
                  <option key={client._id} value={client._id}>
                    {client.company || client.name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-normal text-gray-500">
                The cost stays in this ledger. The repayment also has to be in cash collected.
              </span>
            </label>
          </>
        )}
        {!repeatingHome && (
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
        )}
        {initial?.receiptUrl && !repeatingHome && (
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
          {recordId || subscriptionId ? (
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
