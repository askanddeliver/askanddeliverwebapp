import type { LucideIcon } from 'lucide-react';
import {
  Clock,
  FileText,
  FolderOpen,
  Gauge,
  Inbox,
  ListTodo,
  MessageSquare,
  ScrollText,
  Users,
  Wallet,
} from 'lucide-react';

export type ProjectHubTab = 'dashboard' | 'details' | 'insights' | 'workspace';
export type ProjectTray = 'messages' | 'files' | null;

export interface ProjectJumpSection {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const PORTAL_JUMP_SECTIONS: ProjectJumpSection[] = [
  { id: 'brief', label: 'Brief', icon: FileText },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'requests', label: 'Requests', icon: Inbox },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'documents', label: 'Documents', icon: ScrollText },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
];

export function detailJumpSections(): ProjectJumpSection[] {
  return [
    { id: 'team', label: 'Team', icon: Users },
    { id: 'brief', label: 'Brief', icon: FileText },
  ];
}

export function insightJumpSections(): ProjectJumpSection[] {
  return [
    { id: 'budget', label: 'Budget', icon: Wallet },
    { id: 'insights', label: 'Insights', icon: Gauge },
  ];
}

export function workspaceJumpSections(): ProjectJumpSection[] {
  return [
    { id: 'requests', label: 'Requests', icon: Inbox },
    { id: 'tasks', label: 'Tasks', icon: ListTodo },
    { id: 'entries', label: 'Time', icon: Clock },
    { id: 'files', label: 'Files', icon: FolderOpen },
    { id: 'documents', label: 'Documents', icon: ScrollText },
  ];
}

export const HUB_SCROLL_IDS = new Set([
  'team',
  'brief',
  'budget',
  'insights',
  'requests',
  'tasks',
  'entries',
  'files',
  'documents',
]);

const HASH_TAB: Record<string, ProjectHubTab> = {
  dashboard: 'dashboard',
  details: 'details',
  team: 'details',
  brief: 'details',
  insights: 'insights',
  budget: 'insights',
  workspace: 'workspace',
  requests: 'workspace',
  tasks: 'workspace',
  entries: 'workspace',
  files: 'workspace',
  documents: 'workspace',
};

export function tabForHash(hash: string, includeInsights: boolean): ProjectHubTab | null {
  const raw = hash.replace(/^#/, '');
  if (!raw || raw === 'messages') return null;
  const tab = HASH_TAB[raw];
  if (!tab) return null;
  if (tab === 'insights' && !includeInsights) return 'dashboard';
  return tab;
}

export function tabFromSearch(search: string, includeInsights: boolean): ProjectHubTab | null {
  const value = new URLSearchParams(search).get('tab');
  if (
    value !== 'dashboard' &&
    value !== 'details' &&
    value !== 'insights' &&
    value !== 'workspace'
  ) {
    return null;
  }
  if (value === 'insights' && !includeInsights) return 'dashboard';
  return value;
}

/** Hash wins over `?tab=`, except `#messages`, which keeps the query tab. */
export function resolveHubTab(
  hash: string,
  search: string,
  includeInsights: boolean
): ProjectHubTab {
  const raw = hash.replace(/^#/, '');
  if (raw && raw !== 'messages') {
    return tabForHash(raw, includeInsights) ?? 'dashboard';
  }
  return tabFromSearch(search, includeInsights) ?? 'dashboard';
}

export function hubSearch(search: string, tab: ProjectHubTab): string {
  const params = new URLSearchParams(search);
  params.set('tab', tab);
  const next = params.toString();
  return next ? `?${next}` : '';
}
