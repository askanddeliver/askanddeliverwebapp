import {
  EXPENSE_CATEGORY_LABELS,
  RETIREMENT_ACCOUNT_LABELS,
  TEAM_PAYOUT_CATEGORY,
  default1099Threshold,
  scheduleCHint,
  type ExpenseCategory,
  type HomeOfficeTreatment,
  type RetirementAccount,
  type SubscriptionCadence,
  type TravelKind,
} from './expenseCategories';

export interface MileageBand {
  startMonth: number;
  startDay: number;
  centsPerMile: number;
}

export interface RetirementTargetAmounts {
  solo401kEmployee: number;
  solo401kEmployer: number;
  rothIra: number;
}

/**
 * IRS business standard mileage rate, cents per mile.
 * 2024: 67 (IR-2023-239). 2025: 70 (IR-2024-312).
 * 2026: 72.5 through June 30 and 76 from July 1 (IR-2025-128, IR-2026-29).
 * Years without an entry stay blank until the admin enters a rate.
 */
export function defaultMileageBands(year: number): MileageBand[] {
  if (year === 2024) return [{ startMonth: 1, startDay: 1, centsPerMile: 67 }];
  if (year === 2025) return [{ startMonth: 1, startDay: 1, centsPerMile: 70 }];
  if (year === 2026) {
    return [
      { startMonth: 1, startDay: 1, centsPerMile: 72.5 },
      { startMonth: 7, startDay: 1, centsPerMile: 76 },
    ];
  }
  return [];
}

export const SIMPLIFIED_HOME_OFFICE_RATE = 5;
export const SIMPLIFIED_HOME_OFFICE_SQFT_CAP = 300;

export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function zonedYmd(
  date: Date,
  timeZone: string
): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: read('year'), month: read('month'), day: read('day') };
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function periodRange(year: number, months: number[]): { start: string; end: string } {
  const first = months[0];
  const last = months[months.length - 1];
  return {
    start: `${year}-${pad(first)}-01`,
    end: `${year}-${pad(last)}-${pad(lastDayOfMonth(year, last))}`,
  };
}

function yearMonthKey(year: number, month: number): number {
  return year * 12 + (month - 1);
}

export function centsForDate(bands: MileageBand[], month: number, day: number): number | null {
  const sorted = [...bands].sort(
    (a, b) => a.startMonth - b.startMonth || a.startDay - b.startDay
  );
  let rate: number | null = null;
  for (const band of sorted) {
    if (band.startMonth < month || (band.startMonth === month && band.startDay <= day)) {
      rate = band.centsPerMile;
    }
  }
  return rate;
}

export interface SummaryExpenseInput {
  _id: string;
  date: Date;
  amount: number;
  category: ExpenseCategory;
  vendor?: string;
  description: string;
  deductiblePercent: number;
  travelKind?: TravelKind;
  homeOfficeTreatment?: HomeOfficeTreatment;
  miles?: number;
  mileageFrom?: string;
  mileageTo?: string;
  countsToward1099?: boolean;
  payeeAuth0Id?: string;
  reimbursedClientId?: string;
  reimbursedClientName?: string;
}

export interface SummaryOverrideInput {
  year: number;
  month: number;
  skipped?: boolean;
  amount?: number | null;
}

export interface SummarySubscriptionInput {
  _id: string;
  vendor: string;
  amount: number;
  cadence: SubscriptionCadence;
  billMonth?: number | null;
  startDate: Date;
  endDate?: Date | null;
  notes?: string;
  deductiblePercent: number;
  category: ExpenseCategory;
  homeOfficeTreatment?: HomeOfficeTreatment;
  overrides?: SummaryOverrideInput[];
}

export interface SummaryRetirementInput {
  date: Date;
  amount: number;
  account: RetirementAccount;
}

export interface SummaryInvoiceInput {
  total: number;
  paidAt: Date;
}

export interface SummaryStubInput {
  _id: string;
  totalEarned: number;
  paidAt: Date;
  payeeName: string;
  payeeAuth0Id?: string;
  invoiceNumber?: string;
}

export interface SummaryOutsideCashInput {
  _id: string;
  date: Date;
  amount: number;
  description: string;
  payer?: string;
}

export interface SummaryPayeeInput {
  _id: string;
  auth0Id: string;
  name: string;
  w9OnFile?: boolean;
}

export interface YearSettingsInput {
  homeSquareFeet?: number | null;
  officeSquareFeet?: number | null;
  mileageBands?: MileageBand[] | null;
  setAsidePercent?: number | null;
  form1099Threshold?: number | null;
  retirementTargets?: {
    solo401kEmployee?: number | null;
    solo401kEmployer?: number | null;
    rothIra?: number | null;
  } | null;
}

export interface ExpenseSummaryLine {
  id: string;
  source: 'manual' | 'subscription' | 'mileage' | 'pay_stub';
  localDate: string;
  month: number;
  category: string;
  categoryLabel: string;
  vendor: string;
  description: string;
  amount: number;
  deductiblePercent: number;
  deductibleAmount: number;
  scheduleCHint: string;
  travelKind?: TravelKind;
  homeOfficeTreatment?: HomeOfficeTreatment;
  miles?: number;
  mileageFrom?: string;
  mileageTo?: string;
  countsToward1099?: boolean;
  reimbursedClientName?: string;
  subscriptionId?: string;
  expenseId?: string;
}

export interface ExpensePeriodTotals {
  key: string;
  label: string;
  dueLabel?: string;
  start: string;
  end: string;
  cashCollected: number;
  deductibleExpenses: number;
  profit: number;
  setAside: number | null;
}

export interface ExpenseCategoryTotal {
  category: string;
  label: string;
  amount: number;
  deductible: number;
  scheduleCHint: string;
}

export interface OutsideCashLine {
  id: string;
  localDate: string;
  month: number;
  amount: number;
  description: string;
  payer: string;
}

export interface ContractorRollup {
  key: string;
  name: string;
  userId?: string;
  auth0Id?: string;
  paid: number;
  w9OnFile: boolean | null;
  needs1099: boolean;
}

export interface HomeOfficeComparison {
  indirectDeductible: number;
  directDeductible: number;
  simplifiedSquareFeet: number | null;
  simplifiedAmount: number | null;
}

export interface SubscriptionMonthState {
  subscriptionId: string;
  month: number;
  state: 'billed' | 'skipped' | 'inactive';
  amount: number | null;
  baseAmount: number;
}

export interface ExpenseYearSettingsView {
  year: number;
  homeSquareFeet: number | null;
  officeSquareFeet: number | null;
  businessUsePercent: number | null;
  mileageBands: MileageBand[];
  mileageRateSource: 'default' | 'saved' | 'missing';
  setAsidePercent: number | null;
  form1099Threshold: number;
  form1099ThresholdSource: 'default' | 'saved';
  retirementTargets: RetirementTargetAmounts;
  persisted: boolean;
}

export interface ExpenseSummary {
  year: number;
  timeZone: string;
  settings: ExpenseYearSettingsView;
  warnings: string[];
  paidInvoicesMissingPaidAt: number;
  payStubsMissingPaidAt: number;
  yearTotals: ExpensePeriodTotals;
  months: ExpensePeriodTotals[];
  calendarQuarters: ExpensePeriodTotals[];
  estimatedTaxWindows: ExpensePeriodTotals[];
  byCategory: ExpenseCategoryTotal[];
  lines: ExpenseSummaryLine[];
  subscriptionMonths: SubscriptionMonthState[];
  outsideCash: { total: number; lines: OutsideCashLine[] };
  contractors: ContractorRollup[];
  homeOffice: HomeOfficeComparison;
  retirement: {
    targets: RetirementTargetAmounts;
    loggedByAccount: { account: RetirementAccount; label: string; amount: number }[];
    remaining: {
      solo401kEmployee: number | null;
      solo401kEmployer: number | null;
      rothIra: number | null;
    };
  };
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localDateString(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function homeOfficeShare(
  home?: number | null,
  office?: number | null
): { ratio: number | null; percent: number | null } {
  if (home == null || office == null) return { ratio: null, percent: null };
  if (!(home > 0) || office < 0 || office > home) return { ratio: null, percent: null };
  const ratio = office / home;
  return { ratio, percent: roundMoney(ratio * 100) };
}

function subscriptionActiveMonth(
  sub: SummarySubscriptionInput,
  year: number,
  month: number,
  timeZone: string
): boolean {
  const start = zonedYmd(sub.startDate, timeZone);
  const startKey = yearMonthKey(start.year, start.month);
  const key = yearMonthKey(year, month);
  if (key < startKey) return false;
  if (sub.endDate) {
    const end = zonedYmd(sub.endDate, timeZone);
    if (key > yearMonthKey(end.year, end.month)) return false;
  }
  if (sub.cadence === 'ANNUAL') {
    return month === sub.billMonth;
  }
  return true;
}

function findOverride(
  sub: SummarySubscriptionInput,
  year: number,
  month: number
): SummaryOverrideInput | undefined {
  return (sub.overrides || []).find((override) => override.year === year && override.month === month);
}

interface IncomeEvent {
  month: number;
  amount: number;
}

function normalizePayeeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildContractors(
  year: number,
  timeZone: string,
  threshold: number,
  expenses: SummaryExpenseInput[],
  stubs: SummaryStubInput[],
  payees: SummaryPayeeInput[]
): ContractorRollup[] {
  const byAuth = new Map(payees.map((payee) => [payee.auth0Id, payee]));
  const byName = new Map<string, SummaryPayeeInput[]>();
  for (const payee of payees) {
    const key = normalizePayeeName(payee.name);
    if (!key) continue;
    const list = byName.get(key) ?? [];
    list.push(payee);
    byName.set(key, list);
  }

  const buckets = new Map<string, ContractorRollup>();
  const add = (key: string, name: string, amount: number, person?: SummaryPayeeInput) => {
    const current = buckets.get(key) ?? {
      key,
      name: person?.name || name,
      userId: person?._id,
      auth0Id: person?.auth0Id,
      paid: 0,
      w9OnFile: person ? person.w9OnFile === true : null,
      needs1099: false,
    };
    current.paid = roundMoney(current.paid + amount);
    if (person) {
      current.userId = person._id;
      current.auth0Id = person.auth0Id;
      current.name = person.name || current.name;
      current.w9OnFile = person.w9OnFile === true;
    }
    buckets.set(key, current);
  };

  for (const stub of stubs) {
    const parts = zonedYmd(stub.paidAt, timeZone);
    if (parts.year !== year) continue;
    const person = stub.payeeAuth0Id ? byAuth.get(stub.payeeAuth0Id) : undefined;
    const name = person?.name || stub.payeeName || 'Team member';
    const key = person ? `user:${person.auth0Id}` : `name:${normalizePayeeName(name) || stub._id}`;
    add(key, name, stub.totalEarned || 0, person);
  }

  for (const expense of expenses) {
    if (!expense.countsToward1099) continue;
    const parts = zonedYmd(expense.date, timeZone);
    if (parts.year !== year) continue;
    let person = expense.payeeAuth0Id ? byAuth.get(expense.payeeAuth0Id) : undefined;
    const label = person?.name || expense.vendor || expense.description || 'Payee';
    if (!person) {
      const matches = byName.get(normalizePayeeName(label)) ?? [];
      if (matches.length === 1) person = matches[0];
    }
    const key = person ? `user:${person.auth0Id}` : `name:${normalizePayeeName(label) || expense._id}`;
    add(key, label, expense.amount, person);
  }

  return [...buckets.values()]
    .filter((row) => row.paid > 0)
    .map((row) => ({ ...row, needs1099: row.paid >= threshold }))
    .sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name));
}

function sumInMonths(events: { month: number; amount: number }[], months: number[]): number {
  return roundMoney(
    events.reduce((sum, event) => (months.includes(event.month) ? sum + event.amount : sum), 0)
  );
}

export function buildExpenseSummary(input: {
  year: number;
  timeZone: string;
  expenses: SummaryExpenseInput[];
  subscriptions: SummarySubscriptionInput[];
  retirement: SummaryRetirementInput[];
  invoices: SummaryInvoiceInput[];
  stubs: SummaryStubInput[];
  outsideCash: SummaryOutsideCashInput[];
  payees: SummaryPayeeInput[];
  settings: YearSettingsInput | null;
  paidInvoicesMissingPaidAt: number;
  payStubsMissingPaidAt: number;
}): ExpenseSummary {
  const { year, timeZone } = input;
  const persisted = input.settings != null;
  const savedBands = input.settings?.mileageBands ?? null;
  const mileageBands = persisted ? (savedBands ?? []) : defaultMileageBands(year);
  const mileageRateSource: ExpenseYearSettingsView['mileageRateSource'] = !persisted
    ? mileageBands.length > 0
      ? 'default'
      : 'missing'
    : mileageBands.length > 0
      ? 'saved'
      : 'missing';

  const homeSquareFeet = input.settings?.homeSquareFeet ?? null;
  const officeSquareFeet = input.settings?.officeSquareFeet ?? null;
  const home = homeOfficeShare(homeSquareFeet, officeSquareFeet);
  const setAsidePercent =
    input.settings?.setAsidePercent == null ? null : input.settings.setAsidePercent;

  const targets: RetirementTargetAmounts = {
    solo401kEmployee: input.settings?.retirementTargets?.solo401kEmployee ?? 0,
    solo401kEmployer: input.settings?.retirementTargets?.solo401kEmployer ?? 0,
    rothIra: input.settings?.retirementTargets?.rothIra ?? 0,
  };

  const lines: ExpenseSummaryLine[] = [];
  const subscriptionMonths: SubscriptionMonthState[] = [];
  let indirectMissingRatio = false;
  let mileageMissingRate = false;

  for (const expense of input.expenses) {
    const parts = zonedYmd(expense.date, timeZone);
    if (parts.year !== year) continue;

    if (expense.category === 'MILEAGE') {
      const miles = expense.miles ?? 0;
      const cents = centsForDate(mileageBands, parts.month, parts.day);
      if (cents == null && miles > 0) mileageMissingRate = true;
      const amount = cents == null ? 0 : roundMoney(miles * (cents / 100));
      const deductibleAmount = roundMoney(amount * (expense.deductiblePercent / 100));
      lines.push({
        id: expense._id,
        source: 'mileage',
        localDate: localDateString(parts.year, parts.month, parts.day),
        month: parts.month,
        category: expense.category,
        categoryLabel: EXPENSE_CATEGORY_LABELS.MILEAGE,
        vendor: expense.vendor || '',
        description: expense.description,
        amount,
        deductiblePercent: expense.deductiblePercent,
        deductibleAmount,
        scheduleCHint: scheduleCHint(expense.category),
        miles,
        mileageFrom: expense.mileageFrom || '',
        mileageTo: expense.mileageTo || '',
        expenseId: expense._id,
      });
      continue;
    }

    let ratio = 1;
    if (expense.category === 'HOME_OFFICE' && expense.homeOfficeTreatment === 'INDIRECT') {
      if (home.ratio == null) {
        indirectMissingRatio = true;
        ratio = 0;
      } else {
        ratio = home.ratio;
      }
    }
    const deductibleAmount = roundMoney(expense.amount * (expense.deductiblePercent / 100) * ratio);
    const deductiblePercent =
      ratio === 1 ? expense.deductiblePercent : roundMoney(expense.deductiblePercent * ratio);
    lines.push({
      id: expense._id,
      source: 'manual',
      localDate: localDateString(parts.year, parts.month, parts.day),
      month: parts.month,
      category: expense.category,
      categoryLabel: EXPENSE_CATEGORY_LABELS[expense.category],
      vendor: expense.vendor || '',
      description: expense.description,
      amount: roundMoney(expense.amount),
      deductiblePercent,
      deductibleAmount,
      scheduleCHint: scheduleCHint(expense.category),
      travelKind: expense.travelKind,
      homeOfficeTreatment: expense.homeOfficeTreatment,
      countsToward1099: expense.countsToward1099 === true,
      reimbursedClientName: expense.reimbursedClientName || '',
      expenseId: expense._id,
    });
  }

  for (const sub of input.subscriptions) {
    for (let month = 1; month <= 12; month += 1) {
      const active = subscriptionActiveMonth(sub, year, month, timeZone);
      const override = findOverride(sub, year, month);
      if (!active) {
        subscriptionMonths.push({
          subscriptionId: sub._id,
          month,
          state: 'inactive',
          amount: null,
          baseAmount: sub.amount,
        });
        continue;
      }
      if (override?.skipped) {
        subscriptionMonths.push({
          subscriptionId: sub._id,
          month,
          state: 'skipped',
          amount: null,
          baseAmount: sub.amount,
        });
        continue;
      }
      const amount =
        override?.amount != null && Number.isFinite(override.amount) ? override.amount : sub.amount;
      let ratio = 1;
      if (sub.category === 'HOME_OFFICE' && sub.homeOfficeTreatment === 'INDIRECT') {
        if (home.ratio == null) {
          indirectMissingRatio = true;
          ratio = 0;
        } else {
          ratio = home.ratio;
        }
      }
      const deductibleAmount = roundMoney(amount * (sub.deductiblePercent / 100) * ratio);
      const deductiblePercent =
        ratio === 1 ? sub.deductiblePercent : roundMoney(sub.deductiblePercent * ratio);
      const day = 1;
      subscriptionMonths.push({
        subscriptionId: sub._id,
        month,
        state: 'billed',
        amount: roundMoney(amount),
        baseAmount: sub.amount,
      });
      const note = sub.notes?.trim();
      const cadenceLabel = sub.category === 'HOME_OFFICE'
        ? (sub.cadence === 'ANNUAL' ? 'Annual home cost' : 'Monthly home cost')
        : (sub.cadence === 'ANNUAL' ? 'Annual subscription' : 'Monthly subscription');
      lines.push({
        id: `${sub._id}:${year}-${month}`,
        source: 'subscription',
        localDate: localDateString(year, month, day),
        month,
        category: sub.category,
        categoryLabel: EXPENSE_CATEGORY_LABELS[sub.category],
        vendor: sub.vendor,
        description: sub.category === 'HOME_OFFICE'
          ? (note || cadenceLabel)
          : (note ? `${cadenceLabel}. ${note}` : cadenceLabel),
        amount: roundMoney(amount),
        deductiblePercent,
        deductibleAmount,
        scheduleCHint: scheduleCHint(sub.category),
        homeOfficeTreatment: sub.homeOfficeTreatment,
        subscriptionId: sub._id,
      });
    }
  }

  for (const stub of input.stubs) {
    const parts = zonedYmd(stub.paidAt, timeZone);
    if (parts.year !== year) continue;
    const amount = roundMoney(stub.totalEarned || 0);
    const number = stub.invoiceNumber ? `Pay stub ${stub.invoiceNumber}` : 'Pay stub';
    lines.push({
      id: `pay_stub:${stub._id}`,
      source: 'pay_stub',
      localDate: localDateString(parts.year, parts.month, parts.day),
      month: parts.month,
      category: TEAM_PAYOUT_CATEGORY,
      categoryLabel: 'Team payouts',
      vendor: stub.payeeName || 'Team member',
      description: number,
      amount,
      deductiblePercent: 100,
      deductibleAmount: amount,
      scheduleCHint: scheduleCHint(TEAM_PAYOUT_CATEGORY),
    });
  }

  const outsideCashLines: OutsideCashLine[] = [];
  for (const cash of input.outsideCash) {
    const parts = zonedYmd(cash.date, timeZone);
    if (parts.year !== year) continue;
    outsideCashLines.push({
      id: cash._id,
      localDate: localDateString(parts.year, parts.month, parts.day),
      month: parts.month,
      amount: roundMoney(cash.amount),
      description: cash.description,
      payer: cash.payer || '',
    });
  }

  const income: IncomeEvent[] = [];
  for (const invoice of input.invoices) {
    const parts = zonedYmd(invoice.paidAt, timeZone);
    if (parts.year !== year) continue;
    income.push({ month: parts.month, amount: roundMoney(invoice.total || 0) });
  }
  for (const cash of outsideCashLines) {
    income.push({ month: cash.month, amount: cash.amount });
  }

  const deductibleEvents = lines.map((line) => ({
    month: line.month,
    amount: line.deductibleAmount,
  }));

  const buildPeriod = (
    key: string,
    label: string,
    months: number[],
    dueLabel?: string
  ): ExpensePeriodTotals => {
    const cashCollected = sumInMonths(income, months);
    const deductibleExpenses = sumInMonths(deductibleEvents, months);
    const profit = roundMoney(cashCollected - deductibleExpenses);
    const setAside =
      setAsidePercent == null ? null : roundMoney(Math.max(0, profit) * (setAsidePercent / 100));
    const range = periodRange(year, months);
    return {
      key,
      label,
      dueLabel,
      start: range.start,
      end: range.end,
      cashCollected,
      deductibleExpenses,
      profit,
      setAside,
    };
  };

  const months = MONTH_LABELS.map((label, index) =>
    buildPeriod(`m-${index + 1}`, label, [index + 1])
  );
  const calendarQuarters = [
    buildPeriod('q-1', 'Jan–Mar', [1, 2, 3]),
    buildPeriod('q-2', 'Apr–Jun', [4, 5, 6]),
    buildPeriod('q-3', 'Jul–Sep', [7, 8, 9]),
    buildPeriod('q-4', 'Oct–Dec', [10, 11, 12]),
  ];
  const estimatedTaxWindows = [
    buildPeriod('est-1', 'Jan 1–Mar 31', [1, 2, 3], 'Due Apr 15'),
    buildPeriod('est-2', 'Apr 1–May 31', [4, 5], 'Due Jun 15'),
    buildPeriod('est-3', 'Jun 1–Aug 31', [6, 7, 8], 'Due Sep 15'),
    buildPeriod('est-4', 'Sep 1–Dec 31', [9, 10, 11, 12], 'Due Jan 15'),
  ];
  const yearTotals = buildPeriod('year', String(year), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  const categoryMap = new Map<string, ExpenseCategoryTotal>();
  for (const line of lines) {
    const current = categoryMap.get(line.category) ?? {
      category: line.category,
      label: line.categoryLabel,
      amount: 0,
      deductible: 0,
      scheduleCHint: line.scheduleCHint,
    };
    current.amount = roundMoney(current.amount + line.amount);
    current.deductible = roundMoney(current.deductible + line.deductibleAmount);
    categoryMap.set(line.category, current);
  }
  const byCategory = [...categoryMap.values()].sort((a, b) => a.label.localeCompare(b.label));

  const logged = new Map<RetirementAccount, number>();
  for (const account of Object.keys(RETIREMENT_ACCOUNT_LABELS) as RetirementAccount[]) {
    logged.set(account, 0);
  }
  for (const contribution of input.retirement) {
    const parts = zonedYmd(contribution.date, timeZone);
    if (parts.year !== year) continue;
    logged.set(contribution.account, roundMoney((logged.get(contribution.account) ?? 0) + contribution.amount));
  }
  const loggedByAccount = (Object.keys(RETIREMENT_ACCOUNT_LABELS) as RetirementAccount[]).map(
    (account) => ({
      account,
      label: RETIREMENT_ACCOUNT_LABELS[account],
      amount: logged.get(account) ?? 0,
    })
  );

  const remainingFor = (target: number, account: RetirementAccount): number | null => {
    if (!(target > 0)) return null;
    return roundMoney(target - (logged.get(account) ?? 0));
  };

  const warnings: string[] = [];
  if (input.paidInvoicesMissingPaidAt > 0) {
    const count = input.paidInvoicesMissingPaidAt;
    warnings.push(
      `${count} paid invoice${count === 1 ? '' : 's'} ha${count === 1 ? 's' : 've'} no paid date, so ${count === 1 ? 'it is' : 'they are'} not in cash collected.`
    );
  }
  if (input.payStubsMissingPaidAt > 0) {
    const count = input.payStubsMissingPaidAt;
    warnings.push(
      `${count} paid pay stub${count === 1 ? '' : 's'} ha${count === 1 ? 's' : 've'} no paid date, so ${count === 1 ? 'it is' : 'they are'} not in team payouts.`
    );
  }
  if (indirectMissingRatio) {
    warnings.push('Set home and office square feet to include indirect home office costs.');
  }
  if (mileageMissingRate) {
    warnings.push('Enter a mileage rate for this year to deduct recorded trips.');
  }
  if (lines.some((line) => line.reimbursedClientName)) {
    warnings.push('Some costs are tagged as paid back by a client. Those repayments need to be in cash collected.');
  }

  const form1099ThresholdSource = input.settings?.form1099Threshold == null ? 'default' : 'saved';
  const form1099Threshold = input.settings?.form1099Threshold == null
    ? default1099Threshold(year)
    : input.settings.form1099Threshold;

  let indirectDeductible = 0;
  let directDeductible = 0;
  for (const line of lines) {
    if (line.category !== 'HOME_OFFICE') continue;
    if (line.homeOfficeTreatment === 'DIRECT') directDeductible = roundMoney(directDeductible + line.deductibleAmount);
    else indirectDeductible = roundMoney(indirectDeductible + line.deductibleAmount);
  }
  const simplifiedSquareFeet = officeSquareFeet == null
    ? null
    : Math.min(officeSquareFeet, SIMPLIFIED_HOME_OFFICE_SQFT_CAP);
  const simplifiedAmount = simplifiedSquareFeet == null
    ? null
    : roundMoney(simplifiedSquareFeet * SIMPLIFIED_HOME_OFFICE_RATE);

  return {
    year,
    timeZone,
    settings: {
      year,
      homeSquareFeet: homeSquareFeet ?? null,
      officeSquareFeet: officeSquareFeet ?? null,
      businessUsePercent: home.percent,
      mileageBands,
      mileageRateSource,
      setAsidePercent,
      form1099Threshold,
      form1099ThresholdSource,
      retirementTargets: targets,
      persisted,
    },
    warnings,
    paidInvoicesMissingPaidAt: input.paidInvoicesMissingPaidAt,
    payStubsMissingPaidAt: input.payStubsMissingPaidAt,
    yearTotals,
    months,
    calendarQuarters,
    estimatedTaxWindows,
    byCategory,
    lines,
    subscriptionMonths,
    outsideCash: {
      total: roundMoney(outsideCashLines.reduce((sum, line) => sum + line.amount, 0)),
      lines: outsideCashLines,
    },
    contractors: buildContractors(year, timeZone, form1099Threshold, input.expenses, input.stubs, input.payees),
    homeOffice: {
      indirectDeductible,
      directDeductible,
      simplifiedSquareFeet,
      simplifiedAmount,
    },
    retirement: {
      targets,
      loggedByAccount,
      remaining: {
        solo401kEmployee: remainingFor(targets.solo401kEmployee, 'SOLO_401K_EMPLOYEE'),
        solo401kEmployer: remainingFor(targets.solo401kEmployer, 'SOLO_401K_EMPLOYER'),
        rothIra: remainingFor(targets.rothIra, 'ROTH_IRA'),
      },
    },
  };
}
