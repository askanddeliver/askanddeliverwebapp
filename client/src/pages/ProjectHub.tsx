import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useUserRole } from '../contexts/UserContext';
import { AdminPanel } from '../components/admin/AdminPanel';
import { ProjectHubHeader } from '../components/projects/ProjectHubHeader';
import { ProjectTeamStrip } from '../components/projects/ProjectTeamStrip';
import { ProjectBudgetPanel } from '../components/projects/ProjectBudgetPanel';
import { ProjectInsightPins } from '../components/insights/ProjectInsightPins';
import { ProjectEntriesSection } from '../components/projects/ProjectEntriesSection';
import { ProjectTaskList } from '../components/projectTasks/ProjectTaskList';
import ProjectMessagesPanel from '../components/projects/ProjectMessagesPanel';
import ProjectAssetsPanel from '../components/projects/ProjectAssetsPanel';
import ProjectDocumentsPanel from '../components/projects/ProjectDocumentsPanel';
import ProjectTaskSuggestionsPanel from '../components/projects/ProjectTaskSuggestionsPanel';
import ProjectJumpNav, { hubJumpSections } from '../components/projects/ProjectJumpNav';
import { ProjectModal, type ProjectModalSaveData } from '../components/projects/ProjectModal';
import { EntryModal, type EntryModalSaveData, type EntryModalStartData } from '../components/entries/EntryModal';
import { StartTaskTimerModal } from '../components/timer/StartTaskTimerModal';
import SanitizedBrief from '../components/portal/SanitizedBrief';
import {
  clientsApi,
  projectsApi,
  projectTasksApi,
  taskTypesApi,
  timeEntriesApi,
  usersApi,
} from '../services/api';
import { sortProjectTasksByOrder } from '../utils/projectTasks';
import { getBurnDateRange, type BurnPeriod } from '../utils/projectBilling';
import {
  assignableWorkspaceUsers,
  isOwnTimeEntry,
  populatedRefId,
  startPayloadFromEntry,
} from '../utils/timeEntries';
import type {
  Client,
  MessageComposeFromTask,
  Project,
  ProjectBudgetBurn,
  ProjectTask,
  TaskType,
  TimeEntry,
  User,
} from '../types';

function ProjectHub() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAdmin, user } = useUserRole();

  const isMemberHub = location.pathname.startsWith('/member/');
  const listPath = isMemberHub ? '/member/projects' : '/projects';
  const listLabel = isMemberHub ? 'My projects' : 'Projects';

  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [taskTypes, setTaskTypes] = useState<TaskType[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [activeTimer, setActiveTimer] = useState<TimeEntry | null>(null);
  const [budgetBurn, setBudgetBurn] = useState<ProjectBudgetBurn | undefined>();
  const [budgetBurnPeriodLabel, setBudgetBurnPeriodLabel] = useState('');
  const [burnPeriod, setBurnPeriod] = useState<BurnPeriod>('all');
  const [loading, setLoading] = useState(true);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'basic' | 'brief'>('basic');
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const [composeFromTask, setComposeFromTask] = useState<MessageComposeFromTask | null>(
    null
  );
  const [startTask, setStartTask] = useState<ProjectTask | null>(null);
  const [members, setMembers] = useState<User[]>([]);

  const loadProject = useCallback(async () => {
    if (!id) return;
    try {
      const res = await projectsApi.get(id);
      setProject(res.data);
      setNotFound(false);
      setError(null);
    } catch {
      setProject(null);
      setNotFound(true);
    }
  }, [id]);

  const loadTasks = useCallback(async () => {
    if (!id) return;
    try {
      const res = await projectTasksApi.getAll({ projectId: id });
      setTasks(sortProjectTasksByOrder(res.data || []));
    } catch (err) {
      console.error('Failed to load tasks:', err);
    }
  }, [id]);

  const loadEntries = useCallback(async () => {
    if (!id) return;
    setEntriesLoading(true);
    try {
      const [entriesRes, timerRes] = await Promise.all([
        timeEntriesApi.getAll({ projectIds: [id] }),
        timeEntriesApi.getActive(),
      ]);
      setEntries((entriesRes.data || []).filter((e) => !e.isRunning));
      setActiveTimer(timerRes.data);
    } catch (err) {
      console.error('Failed to load entries:', err);
    } finally {
      setEntriesLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      await Promise.all([
        loadProject(),
        loadTasks(),
        loadEntries(),
        taskTypesApi.getAll().then((res) => {
          if (!cancelled) setTaskTypes(res.data || []);
        }),
        isAdmin
          ? clientsApi.getAll().then((res) => {
              if (!cancelled) setClients(res.data || []);
            })
          : Promise.resolve(),
        isAdmin
          ? usersApi.getAll().then((res) => {
              if (!cancelled) setMembers(assignableWorkspaceUsers(res.data || []));
            }).catch(() => {
              if (!cancelled) setMembers([]);
            })
          : Promise.resolve(),
      ]);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, isAdmin, loadProject, loadTasks, loadEntries]);

  useEffect(() => {
    if (loading || !project) return;
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loading, project, location.hash]);

  useEffect(() => {
    if (!id || !isAdmin || !project) return;
    if ((project.billingMode ?? 'HOURLY') !== 'HOURLY') {
      setBudgetBurn(undefined);
      setBudgetBurnPeriodLabel('');
      return;
    }
    if (project.budget == null || project.budget <= 0) {
      setBudgetBurn(undefined);
      setBudgetBurnPeriodLabel('');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const range = getBurnDateRange(burnPeriod);
        const res = await projectsApi.getBudgetBurn({
          projectIds: [id],
          ...range,
        });
        if (!cancelled) {
          setBudgetBurn(res.data.byProject[id]);
          setBudgetBurnPeriodLabel(res.data.periodLabel);
        }
      } catch {
        if (!cancelled) {
          setBudgetBurn(undefined);
          setBudgetBurnPeriodLabel('');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, isAdmin, project, burnPeriod]);

  useEffect(() => {
    if (loading || notFound) return;
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loading, notFound, location.hash]);

  const handleSaveProject = async (data: ProjectModalSaveData) => {
    if (!id) return;
    try {
      await projectsApi.update(id, data);
      setModalOpen(false);
      await loadProject();
    } catch (err) {
      console.error('Failed to save project:', err);
      setError('Failed to save project');
    }
  };

  const handleArchive = async () => {
    if (!project) return;
    if (!window.confirm(`Archive "${project.title}"? It will move to the Archived tab.`)) {
      return;
    }
    try {
      await projectsApi.archive(project._id);
      await loadProject();
    } catch (err) {
      console.error('Failed to archive project:', err);
      setError('Failed to archive project');
    }
  };

  const handleDelete = async () => {
    if (!project) return;
    if (!window.confirm(`Are you sure you want to delete "${project.title}"?`)) {
      return;
    }
    try {
      await projectsApi.delete(project._id);
      navigate(listPath);
    } catch (err) {
      console.error('Failed to delete project:', err);
      setError('Failed to delete project');
    }
  };

  const handleCreateTask = async (data: {
    projectId: string;
    title: string;
    description?: string;
    status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
    estimatedHours?: number;
    clientVisible?: boolean;
    assigneeAuth0Id?: string;
  }) => {
    try {
      const res = await projectTasksApi.create(data);
      setTasks((prev) =>
        sortProjectTasksByOrder([
          res.data,
          ...prev.map((t) => ({ ...t, order: (t.order ?? 0) + 1 })),
        ])
      );
    } catch (err) {
      console.error('Failed to create task:', err);
      setError('Failed to create task');
    }
  };

  const handleUpdateTask = async (taskId: string, data: Partial<ProjectTask>) => {
    try {
      const res = await projectTasksApi.update(taskId, data);
      setTasks((prev) => prev.map((t) => (t._id === taskId ? res.data : t)));
    } catch (err) {
      console.error('Failed to update task:', err);
      setError('Failed to update task');
    }
  };

  const handleToggleTaskStatus = async (taskId: string, status: string) => {
    try {
      const res = await projectTasksApi.updateStatus(taskId, status);
      setTasks((prev) => prev.map((t) => (t._id === taskId ? res.data : t)));
    } catch (err) {
      console.error('Failed to toggle task status:', err);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await projectTasksApi.delete(taskId);
      setTasks((prev) => prev.filter((t) => t._id !== taskId));
    } catch (err) {
      console.error('Failed to delete task:', err);
      setError('Failed to delete task');
    }
  };

  const handleReorderTasks = async (projectId: string, taskIds: string[]) => {
    try {
      const res = await projectTasksApi.reorder(projectId, taskIds);
      setTasks(sortProjectTasksByOrder(res.data || []));
    } catch (err) {
      console.error('Failed to reorder tasks:', err);
      setError('Failed to reorder tasks');
    }
  };

  const handleStart = async (
    projectId: string,
    taskTypeId: string,
    projectTaskId?: string,
    description?: string
  ): Promise<boolean> => {
    try {
      const res = await timeEntriesApi.start({
        projectId,
        taskTypeId,
        projectTaskId,
        description,
      });
      setActiveTimer(res.data);
      setError(null);
      return true;
    } catch (err) {
      console.error('Failed to start timer:', err);
      setError('Failed to start timer');
      return false;
    }
  };

  const handleStartFromTask = async (
    projectId: string,
    taskTypeId: string,
    projectTaskId: string,
    description?: string
  ) => {
    const task = startTask;
    const ok = await handleStart(projectId, taskTypeId, projectTaskId, description);
    if (!ok || !task) return;
    if (task.status === 'TODO') {
      try {
        const res = await projectTasksApi.updateStatus(task._id, 'IN_PROGRESS');
        setTasks((prev) => prev.map((item) => (item._id === task._id ? res.data : item)));
      } catch (err) {
        console.error('Could not mark task in progress:', err);
      }
    }
    setStartTask(null);
  };

  const handleStop = async () => {
    try {
      const res = await timeEntriesApi.stop();
      setActiveTimer(null);
      setEntries((prev) => [res.data, ...prev]);
    } catch (err) {
      console.error('Failed to stop timer:', err);
      setError('Failed to stop timer');
    }
  };

  const handleContinueEntry = async (entry: TimeEntry) => {
    try {
      if (isOwnTimeEntry(entry, user?.auth0Id)) {
        const res = await timeEntriesApi.continue(entry._id);
        setActiveTimer(res.data);
        setEntries((prev) => prev.filter((e) => e._id !== entry._id));
      } else {
        const payload = startPayloadFromEntry(entry);
        if (!payload) {
          setError('Could not start timer from this entry');
          return;
        }
        const res = await timeEntriesApi.start(payload);
        setActiveTimer(res.data);
      }
      setError(null);
    } catch (err) {
      console.error('Failed to continue entry:', err);
      setError('Failed to continue entry');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await timeEntriesApi.delete(entryId);
      setEntries((prev) => prev.filter((e) => e._id !== entryId));
    } catch (err) {
      console.error('Failed to delete entry:', err);
    }
  };

  const handleSaveEntry = async (data: EntryModalSaveData) => {
    try {
      if (editingEntry) {
        const res = await timeEntriesApi.update(editingEntry._id, data);
        setEntries((prev) => prev.map((e) => (e._id === editingEntry._id ? res.data : e)));
      } else {
        const res = await timeEntriesApi.create(data);
        setEntries((prev) => [res.data, ...prev]);
      }
      setEntryModalOpen(false);
      setEditingEntry(null);
    } catch (err) {
      console.error('Failed to save entry:', err);
      setError('Failed to save time entry');
    }
  };

  const handleStartTimerFromModal = async (data: EntryModalStartData) => {
    try {
      const own = editingEntry && isOwnTimeEntry(editingEntry, user?.auth0Id);
      const sameWork =
        Boolean(own) &&
        populatedRefId(editingEntry?.projectId) === data.projectId &&
        populatedRefId(editingEntry?.taskTypeId) === data.taskTypeId &&
        (populatedRefId(editingEntry?.projectTaskId) || undefined) === data.projectTaskId;
      const res =
        sameWork && editingEntry
          ? await timeEntriesApi.continue(editingEntry._id)
          : await timeEntriesApi.start(data);
      setActiveTimer(res.data);
      if (sameWork && editingEntry) {
        setEntries((prev) => prev.filter((e) => e._id !== editingEntry._id));
      }
      setEntryModalOpen(false);
      setEditingEntry(null);
      setError(null);
    } catch (err) {
      console.error('Failed to start timer:', err);
      setError('Failed to start timer');
    }
  };

  const handleMessageFromTask = (task: ProjectTask) => {
    setComposeFromTask({
      projectTaskId: task._id,
      taskTitle: task.title,
      taskClientVisible: Boolean(task.clientVisible),
      assigneeAuth0Id: task.assigneeAuth0Id,
    });
    document.getElementById('messages')?.scrollIntoView({ behavior: 'smooth' });
  };

  const openEdit = (tab: 'basic' | 'brief' = 'basic') => {
    setModalTab(tab);
    setModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-[var(--admin-text-2)]">Project not found</p>
        <Link to={listPath} className="mt-4 inline-block text-primary-600 underline">
          Back to {listLabel.toLowerCase()}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[960px]">
      <ProjectHubHeader
        project={project}
        listPath={listPath}
        listLabel={listLabel}
        showBilling={isAdmin}
        canEdit={isAdmin}
        onEdit={() => openEdit('basic')}
        onArchive={() => void handleArchive()}
        onDelete={() => void handleDelete()}
      />

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">
          {error}
        </div>
      )}

      <div
        className="sticky top-0 z-20 mb-4 rounded-xl border bg-[var(--admin-surface)]/95 px-3 py-3 shadow-sm backdrop-blur"
        style={{ borderColor: 'var(--admin-border)' }}
      >
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--admin-text-3)]">
          Jump to
        </p>
        <ProjectJumpNav
          sections={hubJumpSections(isAdmin)}
          inPage
          tone="admin"
        />
      </div>

      <div className="space-y-4">
        <section id="team" className="scroll-mt-24">
          <AdminPanel
            title="Team"
            headerActions={
              isAdmin ? (
                <button type="button" onClick={() => openEdit('basic')} className="link text-sm">
                  Edit
                </button>
              ) : undefined
            }
          >
            <ProjectTeamStrip
              members={project.assignedMembers || []}
              canEdit={isAdmin}
              onEditAssignments={() => openEdit('basic')}
            />
          </AdminPanel>
        </section>

        <section id="brief" className="scroll-mt-24">
          <AdminPanel
            title="Brief"
            headerActions={
              isAdmin ? (
                <button type="button" onClick={() => openEdit('brief')} className="link text-sm">
                  Edit brief
                </button>
              ) : undefined
            }
          >
            <SanitizedBrief html={project.brief} fallback={project.description} />
          </AdminPanel>
        </section>

        {isAdmin && (
          <section id="budget" className="scroll-mt-24">
            <AdminPanel title="Budget & billing">
              <ProjectBudgetPanel
                project={project}
                budgetBurn={budgetBurn}
                budgetBurnPeriodLabel={budgetBurnPeriodLabel}
                burnPeriod={burnPeriod}
                onBurnPeriodChange={setBurnPeriod}
                entries={entries}
              />
            </AdminPanel>
          </section>
        )}

        {isAdmin && project && (
          <section id="insights" className="scroll-mt-24">
            <AdminPanel title="Insights">
              <ProjectInsightPins projectId={project._id} />
            </AdminPanel>
          </section>
        )}

        <section id="requests" className="scroll-mt-24">
          <AdminPanel title="Client requests">
            <ProjectTaskSuggestionsPanel
              projectId={project._id}
              canReview={isAdmin}
              onTaskCreated={loadTasks}
            />
          </AdminPanel>
        </section>

        <section id="tasks" className="scroll-mt-24">
          <AdminPanel title="Tasks">
            <ProjectTaskList
              tasks={tasks}
              projectId={project._id}
              projectTitle={project.title}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onToggleStatus={handleToggleTaskStatus}
              onDeleteTask={handleDeleteTask}
              onMessageFromTask={handleMessageFromTask}
              canEdit
              canDelete={isAdmin}
              canReorder={isAdmin}
              onReorderTasks={handleReorderTasks}
              memberMode={!isAdmin}
              embedded
              onPlayTask={(task) => setStartTask(task)}
              isTimerRunning={Boolean(activeTimer?.isRunning)}
              hasTaskTypes={taskTypes.length > 0}
            />
          </AdminPanel>
        </section>

        <section id="entries" className="scroll-mt-24">
          <AdminPanel title="Time entries">
            <ProjectEntriesSection
              project={project}
              entries={entries}
              taskTypes={taskTypes}
              projectTasks={tasks}
              activeTimer={activeTimer}
              showAmount={isAdmin}
              showRate={isAdmin}
              loading={entriesLoading}
              onStart={(projectId, taskTypeId, projectTaskId, description) => {
                void handleStart(projectId, taskTypeId, projectTaskId, description);
              }}
              onStop={handleStop}
              onAddEntry={() => {
                setEditingEntry(null);
                setEntryModalOpen(true);
              }}
              onEdit={(entry) => {
                setEditingEntry(entry);
                setEntryModalOpen(true);
              }}
              onDelete={handleDeleteEntry}
              onContinue={handleContinueEntry}
            />
          </AdminPanel>
        </section>

        <section id="files" className="scroll-mt-24">
          <AdminPanel title="Files">
            <ProjectAssetsPanel projectId={project._id} variant="team" />
          </AdminPanel>
        </section>

        <section id="documents" className="scroll-mt-24">
          <AdminPanel title="Documents">
            <ProjectDocumentsPanel projectId={project._id} variant="team" />
          </AdminPanel>
        </section>

        <section id="messages" className="scroll-mt-24">
          <AdminPanel title="Messages" padded={false}>
            <div className="p-4">
              <ProjectMessagesPanel
                projectId={project._id}
                projectTitle={project.title}
                memberMode={!isAdmin}
                defaultExpanded
                hideToggle
                composeFromTask={composeFromTask}
                onClearComposeFromTask={() => setComposeFromTask(null)}
                mentionableMembers={project.mentionableMembers || project.assignedMembers || []}
                currentUserAuth0Id={user?.auth0Id}
              />
            </div>
          </AdminPanel>
        </section>
      </div>

      {isAdmin && (
        <ProjectModal
          project={project}
          clients={clients}
          isOpen={modalOpen}
          initialTab={modalTab}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveProject}
        />
      )}

      <EntryModal
        entry={editingEntry}
        projects={[project]}
        taskTypes={taskTypes}
        projectTasks={tasks}
        isOpen={entryModalOpen}
        showRate={isAdmin}
        defaultProjectId={project._id}
        members={members}
        canAssign={isAdmin}
        currentUserAuth0Id={user?.auth0Id}
        isTimerRunning={Boolean(activeTimer?.isRunning)}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEntry}
        onStartTimer={handleStartTimerFromModal}
      />

      <StartTaskTimerModal
        isOpen={startTask !== null}
        project={project}
        projectTask={startTask}
        taskTypes={taskTypes}
        showRate={isAdmin}
        isTimerRunning={Boolean(activeTimer?.isRunning)}
        onClose={() => setStartTask(null)}
        onStart={handleStartFromTask}
      />
    </div>
  );
}

export default ProjectHub;
