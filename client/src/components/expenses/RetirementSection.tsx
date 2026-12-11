import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { expensesApi } from '../../services/api';
import type { ExpenseSummary, RetirementAccount, RetirementContribution } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { toUTCStartOfDay } from '../../utils/calculations';
import { ExpenseModal } from './ExpenseModal';
import { RETIREMENT_ACCOUNT_LABELS, expenseErrorMessage, toDateInputValue } from './expenseLabels';

interface RetirementSectionProps {
  year: number;
  contributions: RetirementContribution[];
  summary: ExpenseSummary;
  onChanged: () => void;
  onSaveTargets: (targets: {
    solo401kEmployee: number;
    solo401kEmployer: number;
    rothIra: number;
  }) => Promise<void>;
  savingTargets: boolean;
}

export function RetirementSection({
  year,
  contributions,
  summary,
  onChanged,
  onSaveTargets,
  savingTargets,
}: RetirementSectionProps) {
  const targets = summary.settings.retirementTargets;
  const [employee, setEmployee] = useState(String(targets.solo401kEmployee || ''));
  const [employer, setEmployer] = useState(String(targets.solo401kEmployer || ''));
  const [roth, setRoth] = useState(String(targets.rothIra || ''));
  const [editing, setEditing] = useState<RetirementContribution | null | undefined>(undefined);

  const payouts = summary.lines.filter((line) => line.source === 'pay_stub');
  const remainingLabel = (value: number | null) => {
    if (value == null) return 'No target yet';
    if (value < 0) return `${formatCurrency(Math.abs(value))} over target`;
    return `${formatCurrency(value)} remaining`;
  };

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="text-lg font-semibold text-gray-900">Team payouts</h2>
        <p className="mt-1 text-sm text-gray-500">
          Paid pay stubs count here as contract labor. They are not typed again.{' '}
          <Link to="/payroll" className="link">Open pay stubs</Link>
        </p>
        {payouts.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">No paid stubs in {year}. Mark a stub paid on Pay stubs and it will land in this total.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100 text-sm">
            {payouts.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="text-gray-900">{line.vendor}</span>
                  <span className="text-gray-500"> · {line.description} · {line.localDate}</span>
                </span>
                <span className="font-medium text-gray-900">{formatCurrency(line.deductibleAmount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Retirement contributions</h2>
            <p className="mt-1 text-sm text-gray-500">
              Targets and logged contributions for {year}. These do not reduce business profit and are not Schedule C lines. Limits change by year and are not enforced here.
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={() => setEditing(null)}>
            Log contribution
          </button>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <TargetField label="Solo 401(k) employee" value={employee} onChange={setEmployee} detail={remainingLabel(summary.retirement.remaining.solo401kEmployee)} logged={loggedAmount(summary, 'SOLO_401K_EMPLOYEE')} />
          <TargetField label="Solo 401(k) employer" value={employer} onChange={setEmployer} detail={remainingLabel(summary.retirement.remaining.solo401kEmployer)} logged={loggedAmount(summary, 'SOLO_401K_EMPLOYER')} />
          <TargetField label="Roth IRA" value={roth} onChange={setRoth} detail={remainingLabel(summary.retirement.remaining.rothIra)} logged={loggedAmount(summary, 'ROTH_IRA')} />
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={savingTargets}
          onClick={() => void onSaveTargets({
            solo401kEmployee: employee === '' ? 0 : Number(employee),
            solo401kEmployer: employer === '' ? 0 : Number(employer),
            rothIra: roth === '' ? 0 : Number(roth),
          })}
        >
          {savingTargets ? 'Saving…' : 'Save targets'}
        </button>

        {contributions.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">No contributions logged in {year}.</p>
        ) : (
          <ul className="mt-4 divide-y divide-gray-100 text-sm">
            {contributions.map((row) => (
              <li key={row._id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="text-gray-900">{RETIREMENT_ACCOUNT_LABELS[row.account]}</span>
                  <span className="text-gray-500"> · {toDateInputValue(row.date)}{row.notes ? ` · ${row.notes}` : ''}</span>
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
        <p className="mt-3 text-xs text-gray-500">
          Traditional IRA and other accounts can be logged. They do not have a target on this page.
          Logged: {formatCurrency(loggedAmount(summary, 'TRADITIONAL_IRA'))} traditional IRA, {formatCurrency(loggedAmount(summary, 'OTHER'))} other.
        </p>

        {editing !== undefined && (
          <ContributionForm
            initial={editing}
            onClose={() => setEditing(undefined)}
            onSaved={() => {
              setEditing(undefined);
              onChanged();
            }}
          />
        )}
      </section>
    </div>
  );
}

function loggedAmount(summary: ExpenseSummary, account: RetirementAccount): number {
  return summary.retirement.loggedByAccount.find((row) => row.account === account)?.amount ?? 0;
}

function TargetField({
  label,
  value,
  onChange,
  detail,
  logged,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  detail: string;
  logged: number;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      {label} target
      <input type="number" min="0" step="0.01" className="input mt-1" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" />
      <span className="mt-1 block text-xs font-normal text-gray-500">
        Logged {formatCurrency(logged)}. {detail}.
      </span>
    </label>
  );
}

function ContributionForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: RetirementContribution | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(initial ? toDateInputValue(initial.date) : toDateInputValue(new Date().toISOString()));
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [account, setAccount] = useState<RetirementAccount>(initial?.account || 'SOLO_401K_EMPLOYEE');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number(amount);
    if (!date || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Date and a positive amount are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        date: toUTCStartOfDay(date),
        amount: parsed,
        account,
        notes: notes.trim(),
      };
      if (initial) await expensesApi.updateRetirement(initial._id, payload);
      else await expensesApi.createRetirement(payload);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save this contribution.'));
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!initial) return;
    if (!window.confirm('Delete this contribution?')) return;
    setSaving(true);
    try {
      await expensesApi.deleteRetirement(initial._id);
      onSaved();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not delete this contribution.'));
      setSaving(false);
    }
  };

  return (
    <ExpenseModal title={initial ? 'Edit contribution' : 'Log contribution'} onClose={onClose}>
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
          Account
          <select className="input mt-1" value={account} onChange={(e) => setAccount(e.target.value as RetirementAccount)}>
            {(Object.keys(RETIREMENT_ACCOUNT_LABELS) as RetirementAccount[]).map((item) => (
              <option key={item} value={item}>{RETIREMENT_ACCOUNT_LABELS[item]}</option>
            ))}
          </select>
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
