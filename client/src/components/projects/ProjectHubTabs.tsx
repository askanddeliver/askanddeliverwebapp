import { FileText, Gauge, LayoutDashboard, Layers } from 'lucide-react';
import type { ProjectHubTab } from './projectHubNav';

const TABS: { id: ProjectHubTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'details', label: 'Details', icon: FileText },
  { id: 'insights', label: 'Insights', icon: Gauge },
  { id: 'workspace', label: 'Workspace', icon: Layers },
];

interface ProjectHubTabsProps {
  active: ProjectHubTab;
  includeInsights: boolean;
  onSelect: (tab: ProjectHubTab) => void;
}

export function ProjectHubTabs({ active, includeInsights, onSelect }: ProjectHubTabsProps) {
  const tabs = includeInsights ? TABS : TABS.filter((tab) => tab.id !== 'insights');

  return (
    <div role="tablist" aria-label="Project" className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`project-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`project-panel-${tab.id}`}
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
