import type { InsightModuleId, InsightPeriodPreset, SavedInsight } from '../types';
import { toUTCEndOfDay, toUTCStartOfDay } from './calculations';

export function localYmd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function thisYearRange(): { start: string; end: string } {
  const now = new Date();
  return { start: `${now.getFullYear()}-01-01`, end: localYmd(now) };
}

export function insightRangeQuery(
  period: InsightPeriodPreset,
  customStart = '',
  customEnd = ''
): { start?: string; end?: string } {
  if (period === 'all') return {};
  const dates = period === 'custom' ? { start: customStart, end: customEnd } : thisYearRange();
  if (!dates.start || !dates.end) return {};
  return { start: toUTCStartOfDay(dates.start), end: toUTCEndOfDay(dates.end) };
}

export function insightScopeQuery(clientIds: string[], projectIds: string[]): {
  clientIds?: string;
  projectIds?: string;
} {
  return {
    ...(clientIds.length > 0 ? { clientIds: clientIds.join(',') } : {}),
    ...(projectIds.length > 0 ? { projectIds: projectIds.join(',') } : {}),
  };
}

export function savedInsightParams(saved: SavedInsight): {
  start?: string;
  end?: string;
  clientIds?: string;
  projectIds?: string;
} {
  return {
    ...insightRangeQuery(saved.period, saved.startDate, saved.endDate),
    ...insightScopeQuery(saved.clientIds || [], saved.projectIds || []),
  };
}

export function savedInsightHref(saved: SavedInsight): string {
  const params = new URLSearchParams();
  params.set('saved', saved._id);
  params.set('module', saved.module);
  params.set('period', saved.period);
  const bucket = savedDetailBucket(saved);
  if (bucket) params.set('bucket', bucket);
  if (saved.period === 'custom') {
    params.set('start', saved.startDate);
    params.set('end', saved.endDate);
  }
  if (saved.clientIds.length > 0) params.set('clients', saved.clientIds.join(','));
  if (saved.projectIds.length > 0) params.set('projects', saved.projectIds.join(','));
  return `/reports/insights?${params.toString()}`;
}

export function savedDetailBucket(saved: Pick<SavedInsight, 'module' | 'bucket'>): string | undefined {
  if (saved.module === 'rates') return undefined;
  if (saved.bucket) return saved.bucket;
  return saved.module === 'open' ? 'active' : 'headline';
}

export function moduleLabel(module: InsightModuleId, bucket: string): string {
  if (module === 'rates') return 'List, billed, and earned';
  if (module === 'open') {
    if (bucket === 'tasks') return 'Open tasks';
    if (bucket === 'paused') return 'Paused projects';
    return 'Active projects';
  }
  switch (bucket) {
    case 'never_invoiced':
      return 'Not invoiced';
    case 'left_off_invoice':
      return 'Left off an invoice';
    case 'agreed_fee':
      return 'Agreed fee not invoiced';
    case 'on_open_invoice':
      return 'On a draft or sent invoice';
    case 'link_lost':
      return 'Billed, link missing';
    default:
      return 'Unbilled work';
  }
}
