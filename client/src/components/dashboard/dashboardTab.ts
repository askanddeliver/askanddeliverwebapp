import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

export type DashboardTabId = 'today' | 'work' | 'operations';

export function dashboardTabFromParam(
  value: string | null,
  includeOperations: boolean
): DashboardTabId {
  if (value === 'work') return 'work';
  if (value === 'operations' && includeOperations) return 'operations';
  return 'today';
}

/** Reads `?tab=` and writes it back. `today` omits the param. Invalid values fall back to Today. */
export function useDashboardTab(includeOperations: boolean): {
  tab: DashboardTabId;
  selectTab: (tab: DashboardTabId) => void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('tab');
  const tab = dashboardTabFromParam(raw, includeOperations);

  useEffect(() => {
    if (raw == null || raw === '' || raw === 'today') return;
    if (raw === 'work') return;
    if (raw === 'operations' && includeOperations) return;
    const params = new URLSearchParams(searchParams);
    params.delete('tab');
    setSearchParams(params, { replace: true });
  }, [raw, includeOperations, searchParams, setSearchParams]);

  const selectTab = (next: DashboardTabId) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'today') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  return { tab, selectTab };
}
