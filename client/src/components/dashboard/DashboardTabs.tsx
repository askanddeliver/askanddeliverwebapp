import { Gauge, Layers, LayoutDashboard } from 'lucide-react';
import type { DashboardTabId } from './dashboardTab';

const TABS: { id: DashboardTabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'today', label: 'Today', icon: LayoutDashboard },
  { id: 'work', label: 'Open work', icon: Layers },
  { id: 'operations', label: 'Operations', icon: Gauge },
];

interface DashboardTabsProps {
  active: DashboardTabId;
  includeOperations: boolean;
  onSelect: (tab: DashboardTabId) => void;
}

export function DashboardTabs({ active, includeOperations, onSelect }: DashboardTabsProps) {
  const tabs = includeOperations ? TABS : TABS.filter((tab) => tab.id !== 'operations');

  return (
    <div
      role="tablist"
      aria-label="Dashboard"
      className="mb-6 flex min-w-0 gap-0.5 overflow-x-auto border-b"
      style={{ borderColor: 'var(--admin-border)' }}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`dashboard-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`dashboard-panel-${tab.id}`}
            onClick={() => onSelect(tab.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
              selected
                ? 'border-primary-600 text-primary-700'
                : 'border-transparent text-[var(--admin-text-3)] hover:text-[var(--admin-text)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
