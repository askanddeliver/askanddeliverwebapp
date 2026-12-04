import type { Project, ProjectTask } from '../types';
import { clientPrimaryName, compareClientDisplay } from './clientDisplay';
import { taskProjectId } from './projectTasks';

export function projectClientId(project: Project): string {
  return typeof project.clientId === 'object' && project.clientId
    ? project.clientId._id
    : String(project.clientId || '');
}

export function uniqueClientsFromProjects(
  projects: Project[]
): Array<{ _id: string; name: string; company?: string }> {
  const seen = new Map<string, { name: string; company?: string }>();
  for (const p of projects) {
    if (typeof p.clientId === 'object' && p.clientId) {
      seen.set(p.clientId._id, {
        name: p.clientId.name,
        company: p.clientId.company,
      });
    }
  }
  return Array.from(seen, ([_id, client]) => ({ _id, ...client })).sort(
    compareClientDisplay
  );
}

export interface ClientProjectGroup {
  clientId: string;
  clientName: string;
  clientCompany?: string;
  isInternal?: boolean;
  pinned?: boolean;
  projects: Project[];
}

/** Group projects by client, preserving incoming project order within each group. */
export function groupProjectsByClient(projects: Project[]): ClientProjectGroup[] {
  const groups = new Map<string, ClientProjectGroup>();
  const order: string[] = [];

  for (const project of projects) {
    const client = typeof project.clientId === 'object' ? project.clientId : null;
    const clientId = client?._id || `__unknown_${project._id}`;
    if (!groups.has(clientId)) {
      order.push(clientId);
      groups.set(clientId, {
        clientId,
        clientName: client?.name || 'Unknown client',
        clientCompany: client?.company,
        isInternal: client?.isInternal,
        pinned: client?.pinned === true,
        projects: [],
      });
    }
    groups.get(clientId)!.projects.push(project);
  }

  return order
    .map((id) => groups.get(id)!)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return clientPrimaryName({
        name: a.clientName,
        company: a.clientCompany,
      }).localeCompare(
        clientPrimaryName({ name: b.clientName, company: b.clientCompany }),
        undefined,
        { sensitivity: 'base' }
      );
    });
}

export function openTasksByProject(
  tasks: ProjectTask[]
): Record<string, ProjectTask[]> {
  const map: Record<string, ProjectTask[]> = {};
  for (const task of tasks) {
    if (task.status === 'COMPLETED') continue;
    const pid = taskProjectId(task);
    if (!pid) continue;
    if (!map[pid]) map[pid] = [];
    map[pid].push(task);
  }
  return map;
}
