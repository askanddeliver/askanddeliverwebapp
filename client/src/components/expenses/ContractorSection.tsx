import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usersApi } from '../../services/api';
import type { ExpenseSummary } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { expenseErrorMessage } from './expenseLabels';

interface ContractorSectionProps {
  year: number;
  summary: ExpenseSummary;
  onChanged: () => void;
  onSaveThreshold: (amount: number | null) => Promise<void>;
  saving: boolean;
}

export function ContractorSection({
  year,
  summary,
  onChanged,
  onSaveThreshold,
  saving,
}: ContractorSectionProps) {
  const [threshold, setThreshold] = useState(String(summary.settings.form1099Threshold));
  const [error, setError] = useState<string | null>(null);
  const [savingW9, setSavingW9] = useState<string | null>(null);
  const rows = summary.contractors;

  const saveThreshold = () => {
    const trimmed = threshold.trim();
    if (trimmed === '') {
      void onSaveThreshold(null);
      return;
    }
    const amount = Number(trimmed);
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Threshold must be zero or more.');
      return;
    }
    setError(null);
    void onSaveThreshold(amount);
  };

  const toggleW9 = async (userId: string, next: boolean) => {
    setSavingW9(userId);
    setError(null);
    try {
      await usersApi.update(userId, { w9OnFile: next });
      onChanged();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not update the W-9.'));
    } finally {
      setSavingW9(null);
    }
  };

  return (
    <section className="card">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">1099 payees</h2>
        <p className="mt-1 text-sm text-gray-500">
          Paid pay stubs and costs marked for a 1099, totaled by person for {year}. A person at or above the threshold needs a 1099. Amounts under it do not.
        </p>
      </div>
      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-gray-700">
          1099-NEC threshold
          <input
            type="number"
            min="0"
            step="1"
            className="input mt-1 w-36"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
        <button type="button" className="btn-primary" onClick={saveThreshold} disabled={saving}>
          {saving ? 'Saving…' : 'Save threshold'}
        </button>
        <p className="max-w-xl text-xs text-gray-500">
          {summary.settings.form1099ThresholdSource === 'default'
            ? 'This year starts at the default. Clear the number and save to keep using that default.'
            : 'This year uses the amount you saved. Clear it and save to return to the default.'}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">No contractor payments in {year}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-3 font-medium">Payee</th>
                <th className="py-2 pr-3 font-medium">Paid</th>
                <th className="py-2 pr-3 font-medium">1099</th>
                <th className="py-2 font-medium">W-9</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t border-gray-100">
                  <td className="py-2 pr-3 text-gray-900">{row.name}</td>
                  <td className="py-2 pr-3">{formatCurrency(row.paid)}</td>
                  <td className={`py-2 pr-3 ${row.needs1099 ? 'font-medium text-amber-800' : 'text-gray-600'}`}>
                    {row.needs1099 ? '1099 needed' : 'Under the threshold'}
                  </td>
                  <td className="py-2">
                    {row.userId ? (
                      <label className="inline-flex items-center gap-2 text-gray-700">
                        <input
                          type="checkbox"
                          checked={row.w9OnFile === true}
                          disabled={savingW9 === row.userId}
                          onChange={(e) => void toggleW9(row.userId as string, e.target.checked)}
                        />
                        On file
                      </label>
                    ) : (
                      <Link to="/users" className="link">Add on Team</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
