import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth0 } from '@auth0/auth0-react';
import { useUserRole } from '../contexts/UserContext';
import { TimerDisplay } from '../components/timer/TimerDisplay';
import { TimerControls } from '../components/timer/TimerControls';
import { QuickEntry } from '../components/timer/QuickEntry';
import { StartTaskTimerModal } from '../components/timer/StartTaskTimerModal';
import { DashboardTaskList } from '../components/dashboard/DashboardTaskList';
import { TodoPanel } from '../components/dashboard/TodoPanel';
import { DashboardTabs } from '../components/dashboard/DashboardTabs';
import { useDashboardTab } from '../components/dashboard/dashboardTab';
import { useTodoPins } from '../components/dashboard/useTodoPins';
import { InternalWorkspaceTodoCard } from '../components/dashboard/InternalWorkspaceTodoCard';
import LeadPipelineSnippet from '../components/dashboard/LeadPipelineSnippet';
import CapacityWidget from '../components/dashboard/CapacityWidget';
import { AdminPageHeader } from '../components/admin/AdminPageHeader';
import { AdminStatStrip } from '../components/admin/AdminStatStrip';
import { AdminPanel } from '../components/admin/AdminPanel';
import { EntryList } from '../components/entries/EntryList';
import { EntryModal, type EntryModalSaveData, type EntryModalStartData } from '../components/entries/EntryModal';
import {
  timeEntriesApi,
  projectsApi,
  taskTypesApi,
  projectTasksApi,
  dashboardApi,
  usersApi,
} from '../services/api';
import { formatDurationHuman, formatCurrency, getDashboardPeriodParams } from '../utils/calculations';
import {
  assignableWorkspaceUsers,
  isOwnTimeEntry,
  populatedRefId,
  startPayloadFromEntry,
} from '../utils/timeEntries';
import type {
  TimeEntry,
  Project,
  TaskType,
  ProjectTask,
  LeadStats,
  AdminDashboardSummary,
  DashboardPipelineLead,
  DashboardCapacityResponse,
  User,
  TodoItem,
} from '../types';

function Dashboard() {
  const { user } = useAuth0();
  const { isAdmin, user: appUser } = useUserRole();
  const [activeTimer, setActiveTimer] = useState<TimeEntry | null>(null);
  const [allEntries, setAllEntries] = useState<TimeEntry[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [taskTypes, setTaskTypes] = useState<TaskType[]>([]);
  const [projectTasks, setProjectTasks] = useState<ProjectTask[]>([]);
  const [projectTasksClient, setProjectTasksClient] = useState<ProjectTask[]>([]);
  const [projectTasksInternal, setProjectTasksInternal] = useState<ProjectTask[]>([]);
  const [leadStats, setLeadStats] = useState<LeadStats | null>(null);
  const [adminSummary, setAdminSummary] = useState<AdminDashboardSummary | null>(null);
  const [pipelineRecent, setPipelineRecent] = useState<DashboardPipelineLead[]>([]);
  const [capacity, setCapacity] = useState<DashboardCapacityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const [startTaskContext, setStartTaskContext] = useState<{
    project: Project;
    task: ProjectTask | null;
  } | null>(null);
  const todo = useTodoPins();
  const [members, setMembers] = useState<User[]>([]);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsLoaded, setOperationsLoaded] = useState(false);
  const { tab, selectTab } = useDashboardTab(isAdmin);

  useEffect(() => {
    loadData();
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || tab !== 'operations' || operationsLoaded) return;
    let cancelled = false;
    const period = getDashboardPeriodParams();
    setOperationsLoading(true);
    Promise.all([
      dashboardApi.getPipeline().catch(() => ({ data: null })),
      dashboardApi
        .getCapacity({ weekStart: period.weekStart, weekEnd: period.weekEnd })
        .catch(() => ({ data: null })),
    ])
      .then(([pipelineRes, capacityRes]) => {
        if (cancelled) return;
        setPipelineRecent(pipelineRes.data?.recent || []);
        if (pipelineRes.data?.stats) setLeadStats(pipelineRes.data.stats);
        setCapacity(capacityRes.data);
        setOperationsLoaded(true);
      })
      .finally(() => {
        if (!cancelled) setOperationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, tab, operationsLoaded]);

  const loadData = async () => {
    try {
      setLoading(true);
      const period = getDashboardPeriodParams();
      const [timerRes, entriesRes, projectsRes, taskTypesRes, summaryRes, usersRes] =
        await Promise.all([
        timeEntriesApi.getActive(),
        timeEntriesApi.getAll(),
        projectsApi.getAll(),
        taskTypesApi.getAll(),
        isAdmin
          ? dashboardApi.getAdminSummary(period).catch(() => ({ data: null }))
          : Promise.resolve({ data: null }),
        isAdmin
          ? usersApi.getAll().catch(() => ({ data: [] as User[] }))
          : Promise.resolve({ data: [] as User[] }),
        todo.load(),
      ]);

      let clientTodo: ProjectTask[] = [];
      let internalTodo: ProjectTask[] = [];
      let allTodo: ProjectTask[] = [];

      if (isAdmin) {
        const [cRes, iRes, aRes] = await Promise.all([
          projectTasksApi.getAll({ scope: 'client-only' }),
          projectTasksApi.getAll({ scope: 'internal-only' }),
          projectTasksApi.getAll(),
        ]);
        clientTodo = cRes.data || [];
        internalTodo = iRes.data || [];
        allTodo = aRes.data || [];
      } else {
        const [cRes, aRes] = await Promise.all([
          projectTasksApi.getAll({ scope: 'client-only' }),
          projectTasksApi.getAll(),
        ]);
        clientTodo = cRes.data || [];
        allTodo = aRes.data || [];
      }

      setActiveTimer(timerRes.data);
      const entries = (entriesRes.data || []).filter((e: TimeEntry) => !e.isRunning);
      setAllEntries(entries);
      setProjects(projectsRes.data || []);
      setTaskTypes(taskTypesRes.data || []);
      setProjectTasksClient(clientTodo);
      setProjectTasksInternal(internalTodo);
      setProjectTasks(allTodo);
      setAdminSummary(summaryRes.data);
      setMembers(assignableWorkspaceUsers(usersRes.data || []));
      setError(null);
    } catch (err) {
      console.error('Failed to load data:', err);
      setError('Failed to load data. Make sure the server is running.');
    } finally {
      setLoading(false);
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

  const handleStop = async () => {
    try {
      const res = await timeEntriesApi.stop();
      setActiveTimer(null);
      setAllEntries([res.data, ...allEntries]);
      setError(null);
    } catch (err) {
      console.error('Failed to stop timer:', err);
      setError('Failed to stop timer');
    }
  };

  const handleManualEntry = async (data: {
    projectId: string;
    taskTypeId: string;
    projectTaskId?: string;
    description?: string;
    startTime: string;
    endTime: string;
    duration: number;
  }) => {
    try {
      const res = await timeEntriesApi.create(data);
      setAllEntries([res.data, ...allEntries]);
      setError(null);
    } catch (err) {
      console.error('Failed to create entry:', err);
      setError('Failed to create entry');
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      await timeEntriesApi.delete(id);
      setAllEntries(allEntries.filter((e) => e._id !== id));
    } catch (err) {
      console.error('Failed to delete entry:', err);
    }
  };

  const handleContinueEntry = async (entry: TimeEntry) => {
    try {
      if (isOwnTimeEntry(entry, appUser?.auth0Id)) {
        const res = await timeEntriesApi.continue(entry._id);
        setActiveTimer(res.data);
        setAllEntries((prev) => prev.filter((e) => e._id !== entry._id));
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

  const handleEditEntry = (entry: TimeEntry) => {
    setEditingEntry(entry);
    setEditModalOpen(true);
  };

  const handleStartFromTaskModal = async (
    projectId: string,
    taskTypeId: string,
    projectTaskId?: string,
    description?: string
  ) => {
    const ctx = startTaskContext;
    const ok = await handleStart(projectId, taskTypeId, projectTaskId, description);
    if (!ok || !ctx) return;

    if (ctx.task?.status === 'TODO') {
      try {
        const res = await projectTasksApi.updateStatus(ctx.task._id, 'IN_PROGRESS');
        applyTaskUpdate(res.data);
      } catch (e) {
        console.error('Could not mark task in progress:', e);
      }
    }
    setStartTaskContext(null);
  };

  const applyTaskUpdate = (updated: ProjectTask) => {
    const next = (prev: ProjectTask[]) =>
      prev.map((t) => (t._id === updated._id ? updated : t));
    setProjectTasks(next);
    setProjectTasksClient(next);
    setProjectTasksInternal(next);
    todo.applyTaskStatus(updated);
  };

  const handlePlayTodo = (item: TodoItem) => {
    const project = projects.find((entry) => entry._id === item.project._id);
    if (!project) {
      setError('That project is no longer available.');
      return;
    }
    if (item.kind === 'TASK') {
      const task = projectTasks.find((entry) => entry._id === item.task?._id);
      if (!task) {
        setError('That task is no longer open.');
        return;
      }
      setStartTaskContext({ project, task });
      return;
    }
    setStartTaskContext({ project, task: null });
  };

  const handleToggleTaskStatus = async (id: string, status: string) => {
    try {
      const res = await projectTasksApi.updateStatus(id, status);
      applyTaskUpdate(res.data);
    } catch (err) {
      console.error('Failed to update task status:', err);
      setError('Failed to update task status');
    }
  };

  const handleSaveEdit = async (data: EntryModalSaveData) => {
    if (!editingEntry) return;
    try {
      const res = await timeEntriesApi.update(editingEntry._id, data);
      setAllEntries(allEntries.map((e) => (e._id === editingEntry._id ? res.data : e)));
      setEditModalOpen(false);
      setEditingEntry(null);
      setError(null);
    } catch (err) {
      console.error('Failed to update entry:', err);
      setError('Failed to update entry');
    }
  };

  const handleStartTimerFromModal = async (data: EntryModalStartData) => {
    try {
      const own = editingEntry && isOwnTimeEntry(editingEntry, appUser?.auth0Id);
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
        setAllEntries((prev) => prev.filter((e) => e._id !== editingEntry._id));
      }
      setEditModalOpen(false);
      setEditingEntry(null);
      setError(null);
    } catch (err) {
      console.error('Failed to start timer:', err);
      setError('Failed to start timer');
    }
  };

  // --- Stats calculations ---
  const now = new Date();
  const todayStr = now.toDateString();

  const todayEntries = allEntries.filter(
    (e) => new Date(e.startTime).toDateString() === todayStr
  );
  const todaySeconds = todayEntries.reduce((sum, e) => sum + e.duration, 0);

  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  const weekEntries = allEntries.filter(
    (e) => new Date(e.startTime) >= startOfWeek
  );
  const weekSeconds = weekEntries.reduce((sum, e) => sum + e.duration, 0);

  const activeProjects = projects.filter((p) => p.status === 'ACTIVE').length;

  const recentEntries = allEntries.slice(0, 10);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="w-8 h-8 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  const statItems = isAdmin && adminSummary
    ? [
        {
          label: 'Today',
          value:
            adminSummary.todaySeconds > 0
              ? formatDurationHuman(adminSummary.todaySeconds)
              : '0h',
        },
        {
          label: 'This week',
          value:
            adminSummary.weekSeconds > 0
              ? formatDurationHuman(adminSummary.weekSeconds)
              : '0h',
          delta:
            adminSummary.weekTrendPercent != null
              ? {
                  text: `${adminSummary.weekTrendPercent >= 0 ? '+' : ''}${adminSummary.weekTrendPercent}% vs last week`,
                  tone:
                    adminSummary.weekTrendPercent >= 0
                      ? ('positive' as const)
                      : ('negative' as const),
                }
              : { text: 'First week of data', tone: 'neutral' as const },
        },
        {
          label: 'Active projects',
          value: adminSummary.activeProjects,
          delta:
            adminSummary.pausedProjects > 0
              ? {
                  text: `${adminSummary.pausedProjects} paused`,
                  tone: 'neutral' as const,
                }
              : undefined,
        },
        {
          label: 'Outstanding',
          value: formatCurrency(adminSummary.outstanding.total),
          delta: {
            text: `${adminSummary.outstanding.count} sent invoice${adminSummary.outstanding.count === 1 ? '' : 's'}`,
            tone: 'neutral' as const,
          },
        },
      ]
    : [
        {
          label: 'Today',
          value: todaySeconds > 0 ? formatDurationHuman(todaySeconds) : '0h',
        },
        {
          label: 'This week',
          value: weekSeconds > 0 ? formatDurationHuman(weekSeconds) : '0h',
        },
        {
          label: 'Active projects',
          value: activeProjects,
        },
      ];

  const pageSubtitle = isAdmin && adminSummary ? (
    <>
      {new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })}
      {adminSummary.activeProjects > 0 && (
        <>
          {' · '}
          <Link
            to="/reports/insights?period=all&module=open&bucket=active"
            className="text-primary-700 hover:underline"
          >
            {adminSummary.activeProjects} active project
            {adminSummary.activeProjects === 1 ? '' : 's'}
          </Link>
        </>
      )}
      {adminSummary.openTasks > 0 && (
        <>
          {' · '}
          <Link
            to="/reports/insights?period=all&module=open&bucket=tasks"
            className="text-primary-700 hover:underline"
          >
            {adminSummary.openTasks} open task
            {adminSummary.openTasks === 1 ? '' : 's'}
          </Link>
        </>
      )}
      {adminSummary.unbilledWip.amount > 0 && (
        <>
          {' · '}
          <Link
            to="/reports/insights?period=all&module=unbilled&bucket=headline"
            className="text-primary-700 hover:underline"
          >
            {formatCurrency(adminSummary.unbilledWip.amount)} unbilled WIP
          </Link>
        </>
      )}
    </>
  ) : todaySeconds > 0
    ? `${formatDurationHuman(todaySeconds)} tracked today · Use the timer or log entries below`
    : "Let's get to work — start the timer or add time when you're done.";

  return (
    <div className="w-full">
      <AdminPageHeader
        title={`Welcome back, ${user?.given_name || user?.name || 'User'}`}
        subtitle={pageSubtitle}
      />

      {/* Error */}
        {(error || todo.actionError) && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6">
          {error || todo.actionError}
          <button onClick={loadData} className="ml-4 underline">
            Retry
          </button>
        </div>
      )}

      <AdminStatStrip items={statItems} />

      <DashboardTabs active={tab} includeOperations={isAdmin} onSelect={selectTab} />

      {tab === 'today' && (
      <div
        role="tabpanel"
        id="dashboard-panel-today"
        aria-labelledby="dashboard-tab-today"
      >
      <div className="flex flex-col xl:grid xl:grid-cols-12 xl:items-start xl:gap-4">
      <div className="space-y-6 xl:col-span-5 xl:col-start-8 xl:row-start-1">
      {/* Setup Prompts (admin only - members can't configure task types) */}
      {isAdmin && taskTypes.length === 0 && (
        <div className="card bg-blue-50 border-blue-200 mb-6">
          <h3 className="font-bold text-blue-900 mb-2">
            Get started with task types
          </h3>
          <p className="text-blue-700 text-sm mb-3">
            Set up your task types and hourly rates before you can start tracking
            time.
          </p>
          <Link to="/task-types" className="btn-primary text-sm">
            Configure Task Types
          </Link>
        </div>
      )}

      {isAdmin && projects.length === 0 && taskTypes.length > 0 && (
        <div className="card bg-blue-50 border-blue-200 mb-6">
          <h3 className="font-bold text-blue-900 mb-2">
            Create your first project
          </h3>
          <p className="text-blue-700 text-sm mb-3">
            Add a client and project to start tracking time.
          </p>
          <div className="flex gap-3">
            <Link to="/clients" className="btn-primary text-sm">
              Add Client
            </Link>
            <Link to="/projects" className="btn-outline text-sm">
              Add Project
            </Link>
          </div>
        </div>
      )}

      {/* Timer Section */}
      {projects.length > 0 && taskTypes.length > 0 && (
        <AdminPanel title="Timer">
          <TimerDisplay
            startTime={activeTimer?.startTime}
            isRunning={activeTimer?.isRunning || false}
            initialDuration={activeTimer?.duration || 0}
          />

          {activeTimer?.isRunning && (
            <div className="text-center text-sm text-gray-500 mb-4">
              {typeof activeTimer.projectId === 'object'
                ? activeTimer.projectId.title
                : 'Project'}{' '}
              {activeTimer.projectTaskId &&
                typeof activeTimer.projectTaskId === 'object' && (
                  <span>
                    &rsaquo;{' '}
                    {(activeTimer.projectTaskId as ProjectTask).title}{' '}
                  </span>
                )}
              &mdash;{' '}
              {typeof activeTimer.taskTypeId === 'object'
                ? activeTimer.taskTypeId.name
                : 'Task'}
              {activeTimer.description && ` | ${activeTimer.description}`}
            </div>
          )}

          <TimerControls
            projects={projects}
            taskTypes={taskTypes}
            projectTasks={projectTasks}
            isRunning={activeTimer?.isRunning || false}
            onStart={handleStart}
            onStop={handleStop}
            showRate={isAdmin}
          />
        </AdminPanel>
      )}

      {/* Quick Manual Entry */}
      {projects.length > 0 && taskTypes.length > 0 && (
        <div>
          <QuickEntry
            projects={projects}
            taskTypes={taskTypes}
            projectTasks={projectTasks}
            onSubmit={handleManualEntry}
            showRate={isAdmin}
          />
        </div>
      )}
      </div>

      <div className="mt-6 space-y-6 xl:col-span-7 xl:col-start-1 xl:row-start-1 xl:mt-0">
        <TodoPanel
          items={todo.items}
          hiddenCount={todo.hiddenCount}
          projects={projects}
          projectTasks={projectTasks}
          isTimerRunning={Boolean(activeTimer?.isRunning)}
          hasTaskTypes={taskTypes.length > 0}
          onPlay={handlePlayTodo}
          onRemove={todo.remove}
          onReorder={todo.reorder}
          onAdd={todo.add}
        />
      </div>
      </div>

      {recentEntries.length > 0 && (
        <div className="mt-6 xl:mt-8">
          <AdminPanel
            title="Recent entries"
            headerActions={
              <Link to="/entries" className="link text-sm font-medium">
                View all
              </Link>
            }
          >
            <EntryList
              entries={recentEntries}
              onEdit={handleEditEntry}
              onDelete={handleDeleteEntry}
              onContinue={!activeTimer?.isRunning ? handleContinueEntry : undefined}
              showAmount={isAdmin}
            />
          </AdminPanel>
        </div>
      )}
      </div>
      )}

      {tab === 'work' && (
        <div
          role="tabpanel"
          id="dashboard-panel-work"
          aria-labelledby="dashboard-tab-work"
          className="space-y-6"
        >
          {projects.length > 0 ? (
            <>
              <DashboardTaskList
                projects={projects}
                projectTasks={projectTasksClient}
                isTimerRunning={Boolean(activeTimer?.isRunning)}
                hasTaskTypes={taskTypes.length > 0}
                onPlay={(project, task) => setStartTaskContext({ project, task })}
                onToggleStatus={handleToggleTaskStatus}
                isTaskOnTodo={todo.isTaskPinned}
                onToggleTaskTodo={(task) => void todo.toggleTask(task._id)}
                title="Open tasks"
              />
              {isAdmin && (
                <InternalWorkspaceTodoCard
                  projects={projects}
                  projectTasks={projectTasksInternal}
                  isTimerRunning={Boolean(activeTimer?.isRunning)}
                  hasTaskTypes={taskTypes.length > 0}
                  onPlay={(project, task) => setStartTaskContext({ project, task })}
                  onToggleStatus={handleToggleTaskStatus}
                  isTaskOnTodo={todo.isTaskPinned}
                  onToggleTaskTodo={(task) => void todo.toggleTask(task._id)}
                />
              )}
            </>
          ) : (
            <AdminPanel title="Open tasks">
              <p className="text-sm text-gray-500">No active projects yet.</p>
            </AdminPanel>
          )}
        </div>
      )}

      {tab === 'operations' && isAdmin && (
        <div
          role="tabpanel"
          id="dashboard-panel-operations"
          aria-labelledby="dashboard-tab-operations"
        >
          {operationsLoading && !operationsLoaded ? (
            <div className="flex h-32 items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-2">
              <LeadPipelineSnippet stats={leadStats} recent={pipelineRecent} />
              <CapacityWidget capacity={capacity} />
            </div>
          )}
        </div>
      )}

      <StartTaskTimerModal
        isOpen={startTaskContext !== null}
        project={startTaskContext?.project ?? null}
        projectTask={startTaskContext?.task ?? null}
        taskTypes={taskTypes}
        showRate={isAdmin}
        isTimerRunning={Boolean(activeTimer?.isRunning)}
        onClose={() => setStartTaskContext(null)}
        onStart={handleStartFromTaskModal}
      />

      <EntryModal
        entry={editingEntry}
        projects={projects}
        taskTypes={taskTypes}
        projectTasks={projectTasks}
        isOpen={editModalOpen}
        showRate={isAdmin}
        members={members}
        canAssign={isAdmin}
        currentUserAuth0Id={appUser?.auth0Id}
        isTimerRunning={Boolean(activeTimer?.isRunning)}
        onClose={() => {
          setEditModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEdit}
        onStartTimer={handleStartTimerFromModal}
      />
    </div>
  );
}

export default Dashboard;
