import { useState } from 'react';
import { Circle, Clock, Play, Square } from 'lucide-react';
import { AdminPanel } from '../admin/AdminPanel';
import { EntryList } from '../entries/EntryList';
import { TimerDisplay } from '../timer/TimerDisplay';
import { formatTaskTypeOptionLabel } from '../../utils/calculations';
import { populatedRefId } from '../../utils/timeEntries';
import type { Project, ProjectTask, TaskType, TimeEntry } from '../../types';

const RECENT_LIMIT = 5;
const OPEN_TASK_LIMIT = 8;

interface ProjectDashboardProps {
  project: Project;
  tasks: ProjectTask[];
  entries: TimeEntry[];
  taskTypes: TaskType[];
  activeTimer: TimeEntry | null;
  entriesLoading: boolean;
  showAmount: boolean;
  showRate: boolean;
  onPlayTask: (task: ProjectTask) => void;
  onOpenTasks: () => void;
  onOpenTime: () => void;
  onStart: (
    projectId: string,
    taskTypeId: string,
    projectTaskId?: string,
    description?: string
  ) => void | Promise<void>;
  onStop: () => void | Promise<void>;
  onAddEntry: () => void;
  onEditEntry: (entry: TimeEntry) => void;
  onDeleteEntry: (id: string) => void;
  onContinueEntry: (entry: TimeEntry) => void;
}

function statusRank(status: ProjectTask['status']): number {
  if (status === 'IN_PROGRESS') return 0;
  if (status === 'TODO') return 1;
  return 2;
}

export function ProjectDashboard({
  project,
  tasks,
  entries,
  taskTypes,
  activeTimer,
  entriesLoading,
  showAmount,
  showRate,
  onPlayTask,
  onOpenTasks,
  onOpenTime,
  onStart,
  onStop,
  onAddEntry,
  onEditEntry,
  onDeleteEntry,
  onContinueEntry,
}: ProjectDashboardProps) {
  const [taskTypeId, setTaskTypeId] = useState('');
  const [projectTaskId, setProjectTaskId] = useState('');
  const [description, setDescription] = useState('');

  const openTasks = tasks
    .filter((task) => task.status !== 'COMPLETED')
    .sort((a, b) => statusRank(a.status) - statusRank(b.status) || (a.order ?? 0) - (b.order ?? 0));
  const visibleTasks = openTasks.slice(0, OPEN_TASK_LIMIT);
  const recent = entries.slice(0, RECENT_LIMIT);
  const isRunning = Boolean(activeTimer);
  const timerProjectId = populatedRefId(activeTimer?.projectId);
  const timerOnThisProject = !activeTimer || timerProjectId === project._id;
  const timerProjectTitle =
    activeTimer && typeof activeTimer.projectId === 'object' ? activeTimer.projectId.title : null;

  const handleStart = async () => {
    if (!taskTypeId || isRunning) return;
    await onStart(
      project._id,
      taskTypeId,
      projectTaskId || undefined,
      description.trim() || undefined
    );
    setDescription('');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <AdminPanel
            title="Open tasks"
            headerExtra={
              <span className="text-xs text-[var(--admin-text-3)]">{openTasks.length}</span>
            }
            headerActions={
              <button type="button" onClick={onOpenTasks} className="link text-sm">
                All tasks
              </button>
            }
          >
            {visibleTasks.length === 0 ? (
              <p className="text-sm italic text-[var(--admin-text-3)]">
                Nothing open. Add a task from the workspace when you are ready to track it.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--admin-border)]">
                {visibleTasks.map((task) => (
                  <li key={task._id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                    {task.status === 'IN_PROGRESS' ? (
                      <Clock className="h-4 w-4 shrink-0 text-blue-500" aria-hidden />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--admin-text)]">
                        {task.title}
                      </p>
                      <p className="text-xs text-[var(--admin-text-3)]">
                        {task.status === 'IN_PROGRESS' ? 'In progress' : 'To do'}
                        {task.estimatedHours ? ` · ${task.estimatedHours}h est.` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      title="Start timer"
                      disabled={isRunning || taskTypes.length === 0}
                      onClick={() => onPlayTask(task)}
                      className="shrink-0 rounded-lg p-1.5 text-primary-600 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {openTasks.length > OPEN_TASK_LIMIT && (
              <button type="button" onClick={onOpenTasks} className="link mt-3 text-sm">
                {openTasks.length - OPEN_TASK_LIMIT} more open tasks
              </button>
            )}
          </AdminPanel>
        </div>

        <div className="lg:col-span-2">
          <AdminPanel
            title="Timer"
            headerActions={
              <button type="button" onClick={onAddEntry} className="link text-sm">
                Add entry
              </button>
            }
          >
            {isRunning && activeTimer ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-primary-700">
                    Timer running
                  </p>
                  {!timerOnThisProject && (
                    <p className="mt-1 text-sm text-[var(--admin-text-2)]">
                      On {timerProjectTitle || 'another project'}
                    </p>
                  )}
                  <TimerDisplay
                    startTime={activeTimer.startTime}
                    isRunning
                    initialDuration={activeTimer.duration}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void onStop()}
                  className="btn-outline flex items-center gap-2"
                >
                  <Square className="h-4 w-4" />
                  Stop
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Task type</label>
                  <select
                    value={taskTypeId}
                    onChange={(e) => setTaskTypeId(e.target.value)}
                    className="input"
                  >
                    <option value="">Select task type...</option>
                    {taskTypes.map((taskType) => (
                      <option key={taskType._id} value={taskType._id}>
                        {formatTaskTypeOptionLabel(taskType, showRate)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Project task</label>
                  <select
                    value={projectTaskId}
                    onChange={(e) => setProjectTaskId(e.target.value)}
                    className="input"
                  >
                    <option value="">None</option>
                    {openTasks.map((task) => (
                      <option key={task._id} value={task._id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Description</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What are you working on?"
                    className="input"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleStart()}
                  disabled={!taskTypeId || taskTypes.length === 0}
                  className="btn-primary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Start timer
                </button>
              </div>
            )}
          </AdminPanel>
        </div>
      </div>

      <AdminPanel
        title="Recent time"
        headerActions={
          <button type="button" onClick={onOpenTime} className="link text-sm">
            All time
          </button>
        }
      >
        {entriesLoading ? (
          <div className="flex justify-center py-6">
            <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
          </div>
        ) : recent.length === 0 ? (
          <p className="text-sm italic text-[var(--admin-text-3)]">
            No time logged on this project yet.
          </p>
        ) : (
          <EntryList
            entries={recent}
            onEdit={onEditEntry}
            onDelete={onDeleteEntry}
            onContinue={onContinueEntry}
            showAmount={showAmount}
          />
        )}
        {entries.length > RECENT_LIMIT && (
          <button type="button" onClick={onOpenTime} className="link mt-3 text-sm">
            View all {entries.length} entries
          </button>
        )}
      </AdminPanel>
    </div>
  );
}
