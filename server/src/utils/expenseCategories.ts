export const EXPENSE_CATEGORIES = [
  'SOFTWARE',
  'EQUIPMENT',
  'TRAVEL',
  'MILEAGE',
  'HOME_OFFICE',
  'MEALS',
  'PHONE_INTERNET',
  'INSURANCE',
  'SUPPLIES',
  'ADVERTISING',
  'PROFESSIONAL_SERVICES',
  'PAYMENT_FEES',
  'EDUCATION',
  'OTHER',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const TRAVEL_KINDS = ['AIRFARE', 'LODGING', 'GROUND', 'OTHER'] as const;
export type TravelKind = (typeof TRAVEL_KINDS)[number];

export const HOME_OFFICE_TREATMENTS = ['INDIRECT', 'DIRECT'] as const;
export type HomeOfficeTreatment = (typeof HOME_OFFICE_TREATMENTS)[number];

export const SUBSCRIPTION_CADENCES = ['MONTHLY', 'ANNUAL'] as const;
export type SubscriptionCadence = (typeof SUBSCRIPTION_CADENCES)[number];

export const RETIREMENT_ACCOUNTS = [
  'SOLO_401K_EMPLOYEE',
  'SOLO_401K_EMPLOYER',
  'ROTH_IRA',
  'TRADITIONAL_IRA',
  'OTHER',
] as const;
export type RetirementAccount = (typeof RETIREMENT_ACCOUNTS)[number];

export const EXPENSE_STATUSES = ['RECORDED', 'SUBMITTED', 'APPROVED', 'DECLINED'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Statuses that count in the year summary. Member submissions can use the others later. */
export const SUMMARY_EXPENSE_STATUSES: ExpenseStatus[] = ['RECORDED', 'APPROVED'];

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

export const RETIREMENT_ACCOUNT_LABELS: Record<RetirementAccount, string> = {
  SOLO_401K_EMPLOYEE: 'Solo 401(k) employee',
  SOLO_401K_EMPLOYER: 'Solo 401(k) employer',
  ROTH_IRA: 'Roth IRA',
  TRADITIONAL_IRA: 'Traditional IRA',
  OTHER: 'Other',
};

export const TEAM_PAYOUT_CATEGORY = 'TEAM_PAYOUT';

/** Worksheet labels for a preparer. Not a filed return. */
export const SCHEDULE_C_HINTS: Record<string, string> = {
  ADVERTISING: 'Schedule C line 8',
  MILEAGE: 'Schedule C line 9',
  TEAM_PAYOUT: 'Schedule C line 11',
  INSURANCE: 'Schedule C line 15',
  PROFESSIONAL_SERVICES: 'Schedule C line 17',
  SOFTWARE: 'Schedule C line 18 or 27a',
  SUPPLIES: 'Schedule C line 22',
  EQUIPMENT: 'Schedule C line 22 or Form 4562',
  TRAVEL: 'Schedule C line 24a',
  MEALS: 'Schedule C line 24b',
  PHONE_INTERNET: 'Schedule C line 25',
  PAYMENT_FEES: 'Schedule C line 27a',
  EDUCATION: 'Schedule C line 27a',
  OTHER: 'Schedule C line 27a',
  HOME_OFFICE: 'Form 8829 and Schedule C line 30',
};

export function scheduleCHint(category: string): string {
  return SCHEDULE_C_HINTS[category] ?? '';
}

/** 1099-NEC reporting threshold. 2026 and later default to $2,000; earlier years stay at $600. */
export function default1099Threshold(year: number): number {
  return year >= 2026 ? 2000 : 600;
}

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === 'string' && (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

export function isTravelKind(value: unknown): value is TravelKind {
  return typeof value === 'string' && (TRAVEL_KINDS as readonly string[]).includes(value);
}

export function isHomeOfficeTreatment(value: unknown): value is HomeOfficeTreatment {
  return typeof value === 'string' && (HOME_OFFICE_TREATMENTS as readonly string[]).includes(value);
}

export function isSubscriptionCadence(value: unknown): value is SubscriptionCadence {
  return typeof value === 'string' && (SUBSCRIPTION_CADENCES as readonly string[]).includes(value);
}

export function isRetirementAccount(value: unknown): value is RetirementAccount {
  return typeof value === 'string' && (RETIREMENT_ACCOUNTS as readonly string[]).includes(value);
}

export function defaultDeductiblePercent(category: ExpenseCategory): number {
  return category === 'MEALS' ? 50 : 100;
}

/** Repeating bills. Mileage stays a trip log. Home office may repeat from its own form. */
export function isSubscriptionCategory(category: ExpenseCategory): boolean {
  return category !== 'MILEAGE';
}
