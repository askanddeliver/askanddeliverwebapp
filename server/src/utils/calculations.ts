import { ITaskType } from '../models/TaskType';
import { IClient } from '../models/Client';
import { IProject } from '../models/Project';

/**
 * Read discount percentage for a task type from client.taskDiscounts.
 * Handles both Mongoose Map and plain objects (e.g. .lean() / JSON).
 */
export function getDiscountPercent(
  client: IClient | null | undefined,
  taskTypeId: string
): number {
  if (!client || !client.taskDiscounts) return 0;

  if (typeof client.taskDiscounts.get === 'function') {
    return client.taskDiscounts.get(taskTypeId) || 0;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const discounts = client.taskDiscounts as any;
  return discounts[taskTypeId] || 0;
}

/**
 * Read absolute project task rate override when present.
 * Handles Mongoose Map and plain objects. Returns undefined when unset (inherit).
 */
export function getProjectTaskRate(
  project: IProject | { taskRates?: Map<string, number> | Record<string, number> } | null | undefined,
  taskTypeId: string
): number | undefined {
  if (!project || !project.taskRates) return undefined;

  let raw: unknown;
  if (typeof (project.taskRates as Map<string, number>).get === 'function') {
    raw = (project.taskRates as Map<string, number>).get(taskTypeId);
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    raw = (project.taskRates as any)[taskTypeId];
  }

  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

export type BillableRateSource =
  | 'INTERNAL'
  | 'PROJECT_OVERRIDE'
  | 'CLIENT_DISCOUNT'
  | 'LIST';

export interface ResolvedBillableRate {
  baseRate: number;
  discount: number;
  effectiveRate: number;
  source: BillableRateSource;
  isBillable: boolean;
}

/**
 * Resolve billed hourly rate with precedence:
 * 1. Internal task type → $0 (not payable)
 * 2. Project taskRates absolute override (no client discount on top)
 * 3. TaskType.rate × client taskDiscounts
 */
export function resolveBillableRate(
  taskType: ITaskType,
  client: IClient | null | undefined,
  project?: IProject | { taskRates?: Map<string, number> | Record<string, number> } | null
): ResolvedBillableRate {
  const taskTypeId = taskType._id.toString();

  if (taskType.isInternal === true) {
    return {
      baseRate: taskType.rate,
      discount: 0,
      effectiveRate: 0,
      source: 'INTERNAL',
      isBillable: false,
    };
  }

  const override = getProjectTaskRate(project, taskTypeId);
  if (override !== undefined) {
    return {
      baseRate: override,
      discount: 0,
      effectiveRate: override,
      source: 'PROJECT_OVERRIDE',
      isBillable: true,
    };
  }

  const discount = getDiscountPercent(client, taskTypeId);
  const clampedDiscount = Math.min(100, Math.max(0, discount));
  const effectiveRate = taskType.rate * (1 - clampedDiscount / 100);

  return {
    baseRate: taskType.rate,
    discount: clampedDiscount,
    effectiveRate,
    source: clampedDiscount > 0 ? 'CLIENT_DISCOUNT' : 'LIST',
    isBillable: true,
  };
}

/**
 * Effective hourly rate after internal / project override / client discount.
 */
export function getEffectiveRate(
  taskType: ITaskType,
  client: IClient | null | undefined,
  project?: IProject | { taskRates?: Map<string, number> | Record<string, number> } | null
): number {
  return resolveBillableRate(taskType, client, project).effectiveRate;
}

/**
 * Calculate the billable amount for a time entry
 * Duration is in seconds, rate is per hour
 */
export function calculateAmount(
  durationSeconds: number,
  effectiveRate: number
): number {
  const hours = durationSeconds / 3600;
  return Math.round(hours * effectiveRate * 100) / 100;
}

/**
 * Format duration in seconds to HH:MM:SS string
 */
export function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Format a number as USD currency
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
}

/**
 * Convert duration in seconds to hours (decimal)
 */
export function secondsToHours(seconds: number): number {
  return Math.round((seconds / 3600) * 100) / 100;
}

/**
 * Parse a date-range boundary sent from the frontend.
 * Accepts either a full ISO string (timezone-adjusted by the client, e.g.
 * "2026-03-01T06:00:00.000Z") or a bare YYYY-MM-DD string. For bare dates,
 * falls back to UTC boundaries as a safe default.
 */
export function parseDateStart(dateStr: string): Date {
  if (dateStr.includes('T')) return new Date(dateStr);
  return new Date(dateStr + 'T00:00:00.000Z');
}

export function parseDateEnd(dateStr: string): Date {
  if (dateStr.includes('T')) return new Date(dateStr);
  return new Date(dateStr + 'T23:59:59.999Z');
}

export interface DashboardPeriodBounds {
  todayStart: Date;
  todayEnd: Date;
  weekStart: Date;
  weekEnd: Date;
  lastWeekStart: Date;
}

/** Server-local midnight bounds (UTC on Railway). Used when the client omits period params. */
export function defaultDashboardPeriodBounds(now = new Date()): DashboardPeriodBounds {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);

  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const lastWeekStart = new Date(weekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);

  return { todayStart, todayEnd, weekStart, weekEnd, lastWeekStart };
}

function optionalDateParam(val: unknown): Date | undefined {
  if (typeof val === 'string' && val.trim()) return parseDateStart(val.trim());
  return undefined;
}

/**
 * Prefer client-sent ISO bounds (local timezone) so "today" / "this week"
 * match the user's calendar day, not the server's UTC midnight.
 */
export function dashboardPeriodBoundsFromQuery(
  query: Record<string, unknown>
): DashboardPeriodBounds {
  const fallback = defaultDashboardPeriodBounds();
  return {
    todayStart: optionalDateParam(query.todayStart) ?? fallback.todayStart,
    todayEnd: optionalDateParam(query.todayEnd) ?? fallback.todayEnd,
    weekStart: optionalDateParam(query.weekStart) ?? fallback.weekStart,
    weekEnd: optionalDateParam(query.weekEnd) ?? fallback.weekEnd,
    lastWeekStart: optionalDateParam(query.lastWeekStart) ?? fallback.lastWeekStart,
  };
}
