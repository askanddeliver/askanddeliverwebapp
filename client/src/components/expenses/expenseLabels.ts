import axios from 'axios';
import type { ExpenseCategory, ExpenseSummary, TravelKind, HomeOfficeTreatment, RetirementAccount } from '../../types';
import { toUTCEndOfDay, toUTCStartOfDay } from '../../utils/calculations';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  SOFTWARE: 'Software',
  EQUIPMENT: 'Equipment and hard goods',
  TRAVEL: 'Travel',
  MILEAGE: 'Mileage',
  HOME_OFFICE: 'Home office',
  MEALS: 'Meals',
  PHONE_INTERNET: 'Phone and internet',
  INSURANCE: 'Business insurance',
  SUPPLIES: 'Supplies',
  ADVERTISING: 'Advertising',
  PROFESSIONAL_SERVICES: 'Professional services',
  PAYMENT_FEES: 'Payment fees',
  EDUCATION: 'Education and dues',
  OTHER: 'Other',
};

export const TRAVEL_KIND_LABELS: Record<TravelKind, string> = {
  AIRFARE: 'Airfare',
  LODGING: 'Lodging',
  GROUND: 'Ground',
  OTHER: 'Other travel',
};

export const HOME_OFFICE_LABELS: Record<HomeOfficeTreatment, string> = {
  INDIRECT: 'Indirect (shared with the home)',
  DIRECT: 'Direct (office only)',
};

export const RETIREMENT_ACCOUNT_LABELS: Record<RetirementAccount, string> = {
  SOLO_401K_EMPLOYEE: 'Solo 401(k) employee',
  SOLO_401K_EMPLOYER: 'Solo 401(k) employer',
  ROTH_IRA: 'Roth IRA',
  TRADITIONAL_IRA: 'Traditional IRA',
  OTHER: 'Other',
};

export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const COST_CATEGORIES = (
  Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]
).filter((category) => category !== 'MILEAGE' && category !== 'HOME_OFFICE');

export function defaultDeductiblePercent(category: ExpenseCategory): number {
  return category === 'MEALS' ? 50 : 100;
}

export function expenseErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: string } | undefined)?.message;
    if (message) return message;
  }
  return fallback;
}

export function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function expenseYearQuery(year: number) {
  return {
    year,
    startDate: toUTCStartOfDay(`${year}-01-01`),
    endDate: toUTCEndOfDay(`${year}-12-31`),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  };
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function downloadExpenseCsv(summary: ExpenseSummary): void {
  const header = [
    'date',
    'category',
    'vendor',
    'description',
    'amount',
    'deductible percent',
    'deductible amount',
    'schedule C hint',
    'source',
    'miles',
    'from',
    'to',
    'counts toward 1099',
    'reimbursed client',
  ];
  const lines = [...summary.lines].sort((a, b) => a.localDate.localeCompare(b.localDate) || a.vendor.localeCompare(b.vendor));
  const rows = lines.map((line) => [
    line.localDate,
    line.categoryLabel,
    line.vendor,
    line.description,
    line.amount.toFixed(2),
    line.deductiblePercent.toFixed(2),
    line.deductibleAmount.toFixed(2),
    line.scheduleCHint,
    line.source,
    line.miles != null ? String(line.miles) : '',
    line.mileageFrom || '',
    line.mileageTo || '',
    line.countsToward1099 ? 'yes' : '',
    line.reimbursedClientName || '',
  ]);
  const cashHeader = ['outside cash', 'date', 'payer', 'description', 'amount'];
  const cashRows = summary.outsideCash.lines.map((line) => [
    '',
    line.localDate,
    line.payer,
    line.description,
    line.amount.toFixed(2),
  ]);
  const csv = [header, ...rows, [], cashHeader, ...cashRows].map((row) => row.map(csvCell).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `expenses-${summary.year}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
