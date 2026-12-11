import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleDollarSign, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { clientsApi, expensesApi, usersApi } from '../services/api';
import type {
  BusinessExpense,
  Client,
  ExpenseCategory,
  ExpenseMileageBand,
  ExpenseSubscription,
  ExpenseSummary,
  OutsideIncome,
  RetirementContribution,
  User,
} from '../types';
import { formatCurrency } from '../utils/calculations';
import { ContractorSection } from '../components/expenses/ContractorSection';
import { ExpenseFormModal } from '../components/expenses/ExpenseFormModal';
import { HomeOfficeSection } from '../components/expenses/HomeOfficeSection';
import { OutsideCashSection } from '../components/expenses/OutsideCashSection';
import { MileageSection } from '../components/expenses/MileageSection';
import { RetirementSection } from '../components/expenses/RetirementSection';
import { SubscriptionSection } from '../components/expenses/SubscriptionSection';
import { SummaryPanels } from '../components/expenses/SummaryPanels';
import {
  EXPENSE_CATEGORY_LABELS,
  TRAVEL_KIND_LABELS,
  downloadExpenseCsv,
  expenseErrorMessage,
  expenseYearQuery,
  toDateInputValue,
} from '../components/expenses/expenseLabels';

function Expenses() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [expenses, setExpenses] = useState<BusinessExpense[]>([]);
  const [subscriptions, setSubscriptions] = useState<ExpenseSubscription[]>([]);
  const [contributions, setContributions] = useState<RetirementContribution[]>([]);
  const [outsideCash, setOutsideCash] = useState<OutsideIncome[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [team, setTeam] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [costEditor, setCostEditor] = useState<BusinessExpense | null | undefined>(undefined);
  const [setAsideDraft, setSetAsideDraft] = useState('');
  const [savingSetAside, setSavingSetAside] = useState(false);
  const [savingBands, setSavingBands] = useState(false);
  const [savingSqft, setSavingSqft] = useState(false);
  const [savingTargets, setSavingTargets] = useState(false);
  const [savingThreshold, setSavingThreshold] = useState(false);

  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    const query = expenseYearQuery(year);
    setError(null);
    try {
      const [summaryRes, expenseRes, subscriptionRes, retirementRes, cashRes, clientRes, userRes] = await Promise.all([
        expensesApi.summary(query),
        expensesApi.list({ startDate: query.startDate, endDate: query.endDate }),
        expensesApi.listSubscriptions(),
        expensesApi.listRetirement({ startDate: query.startDate, endDate: query.endDate }),
        expensesApi.listOutsideCash({ startDate: query.startDate, endDate: query.endDate }),
        clientsApi.getAll(),
        usersApi.getAll(),
      ]);
      if (requestId !== requestRef.current) return;
      setSummary(summaryRes.data);
      setExpenses(expenseRes.data || []);
      setSubscriptions(subscriptionRes.data || []);
      setContributions(retirementRes.data || []);
      setOutsideCash(cashRes.data || []);
      setClients(clientRes.data || []);
      setTeam((userRes.data || []).filter((person) => person.role === 'admin' || person.role === 'member'));
      setSetAsideDraft(
        summaryRes.data.settings.setAsidePercent == null
          ? ''
          : String(summaryRes.data.settings.setAsidePercent)
      );
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(expenseErrorMessage(err, 'Could not load expenses.'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const saveSettings = async (
    patch: Parameters<typeof expensesApi.updateSettings>[0],
    setSaving: (value: boolean) => void
  ) => {
    setSaving(true);
    setError(null);
    try {
      await expensesApi.updateSettings(patch);
      await load();
    } catch (err) {
      setError(expenseErrorMessage(err, 'Could not save these settings.'));
    } finally {
      setSaving(false);
    }
  };

  const costs = expenses.filter(
    (expense) => expense.category !== 'MILEAGE' && expense.category !== 'HOME_OFFICE'
  );

  const lineFor = (id: string) => summary?.lines.find((line) => line.expenseId === id);

  return (
    <div className="w-full">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Expenses</h1>
          <p className="mt-1 max-w-2xl text-gray-500">
            Business costs for {year}, next to cash collected. Use this to prepare for taxes and to sketch a set-aside and retirement contributions. It is a planning workbook, not a tax return.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary px-3"
            aria-label="Previous year"
            onClick={() => setYear((current) => Math.max(2000, current - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-16 text-center text-lg font-semibold text-gray-900">{year}</span>
          <button
            type="button"
            className="btn-secondary px-3"
            aria-label="Next year"
            onClick={() => setYear((current) => Math.min(2100, current + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            disabled={!summary}
            onClick={() => summary && downloadExpenseCsv(summary)}
          >
            <Download className="h-4 w-4" />
            Download CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>
      )}

      {loading || !summary ? (
        <div className="flex h-32 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
        </div>
      ) : (
        <div className="space-y-6">
          <SummaryPanels
            summary={summary}
            setAsideDraft={setAsideDraft}
            onSetAsideDraft={setSetAsideDraft}
            savingSetAside={savingSetAside}
            onSaveSetAside={() => {
              const trimmed = setAsideDraft.trim();
              if (trimmed === '') {
                void saveSettings({ year, setAsidePercent: null }, setSavingSetAside);
                return;
              }
              const percent = Number(trimmed);
              if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
                setError('Set-aside percent must be between 0 and 100.');
                return;
              }
              void saveSettings({ year, setAsidePercent: percent }, setSavingSetAside);
            }}
          />

          <OutsideCashSection year={year} rows={outsideCash} onChanged={() => void load()} />

          <SubscriptionSection
            key={`subs-${year}`}
            year={year}
            subscriptions={subscriptions}
            summary={summary}
            onChanged={() => void load()}
          />

          <section className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Costs</h2>
                <p className="mt-1 text-sm text-gray-500">
                  One-time software, equipment, travel, meals, and the other costs that are not a subscription, trip, or home office bill.
                </p>
              </div>
              <button type="button" className="btn-primary" onClick={() => setCostEditor(null)}>
                Add cost
              </button>
            </div>
            {costs.length === 0 ? (
              <div className="py-8 text-center">
                <CircleDollarSign className="mx-auto mb-3 h-10 w-10 text-gray-300" />
                <p className="text-gray-500">No one-time costs in {year}. Add a laptop, a flight, or a meal to start the ledger.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Description</th>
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
                            {EXPENSE_CATEGORY_LABELS[cost.category as ExpenseCategory]}
                            {cost.travelKind ? ` · ${TRAVEL_KIND_LABELS[cost.travelKind]}` : ''}
                          </td>
                          <td className="py-2 pr-3">
                            <div className="text-gray-900">{cost.description}</div>
                            {cost.vendor && <div className="text-xs text-gray-500">{cost.vendor}</div>}
                            {cost.countsToward1099 && <div className="text-xs text-gray-500">Counts toward a 1099</div>}
                            {cost.reimbursedClientId && (
                              <div className="text-xs text-gray-500">
                                Reimbursed · {clients.find((client) => client._id === cost.reimbursedClientId)?.company
                                  || clients.find((client) => client._id === cost.reimbursedClientId)?.name
                                  || 'Client'}
                              </div>
                            )}
                            {cost.receiptUrl && (
                              <a href={cost.receiptUrl} target="_blank" rel="noreferrer" className="text-xs link">
                                {cost.receiptOriginalName || 'Receipt'}
                              </a>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-3">{formatCurrency(cost.amount)}</td>
                          <td className="whitespace-nowrap py-2 pr-3">
                            {line ? formatCurrency(line.deductibleAmount) : formatCurrency(cost.amount)}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              className="text-sm font-medium text-primary-700"
                              onClick={() => setCostEditor(cost)}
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
          </section>

          <MileageSection
            key={`miles-${year}-${summary.settings.mileageRateSource}`}
            year={year}
            expenses={expenses}
            summary={summary}
            onChanged={() => void load()}
            savingBands={savingBands}
            onSaveBands={(bands: ExpenseMileageBand[]) =>
              saveSettings({ year, mileageBands: bands }, setSavingBands)
            }
          />

          <HomeOfficeSection
            key={`home-${year}-${summary.settings.homeSquareFeet ?? 'h'}-${summary.settings.officeSquareFeet ?? 'o'}`}
            year={year}
            expenses={expenses}
            subscriptions={subscriptions}
            summary={summary}
            onChanged={() => void load()}
            saving={savingSqft}
            onSaveSqft={(home, office) =>
              saveSettings({ year, homeSquareFeet: home, officeSquareFeet: office }, setSavingSqft)
            }
          />

          <ContractorSection
            key={`1099-${year}-${summary.settings.form1099ThresholdSource}`}
            year={year}
            summary={summary}
            onChanged={() => void load()}
            saving={savingThreshold}
            onSaveThreshold={(amount) =>
              saveSettings({ year, form1099Threshold: amount }, setSavingThreshold)
            }
          />

          <RetirementSection
            key={`retire-${year}`}
            year={year}
            contributions={contributions}
            summary={summary}
            onChanged={() => void load()}
            savingTargets={savingTargets}
            onSaveTargets={(targets) =>
              saveSettings({ year, retirementTargets: targets }, setSavingTargets)
            }
          />
        </div>
      )}

      {costEditor !== undefined && (
        <ExpenseFormModal
          title={costEditor ? 'Edit cost' : 'Add cost'}
          initial={costEditor}
          clients={clients}
          team={team}
          onClose={() => {
            setCostEditor(undefined);
            void load();
          }}
          onSaved={() => {
            setCostEditor(undefined);
            void load();
          }}
        />
      )}
    </div>
  );
}

export default Expenses;
