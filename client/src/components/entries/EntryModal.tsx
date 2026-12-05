import { useState, useEffect } from 'react';
import { Play, X } from 'lucide-react';
import type { TimeEntry, Project, TaskType, ProjectTask, User } from '../../types';
import { projectClientId, uniqueClientsFromProjects } from '../../utils/projectClient';
import { clientOptionLabel } from '../../utils/clientDisplay';
import { taskProjectId } from '../../utils/projectTasks';
import { formatTaskTypeOptionLabel } from '../../utils/calculations';

export interface EntryModalSaveData {
  projectId: string;
  taskTypeId: string;
  projectTaskId?: string;
  description?: string;
  startTime: string;
  endTime: string;
  duration: number;
  userId?: string;
}

export interface EntryModalStartData {
  projectId: string;
  taskTypeId: string;
  projectTaskId?: string;
  description?: string;
}

interface EntryModalProps {
  entry?: TimeEntry | null;
  projects: Project[];
  taskTypes: TaskType[];
  projectTasks: ProjectTask[];
  isOpen: boolean;
  showRate?: boolean;
  defaultProjectId?: string;
  members?: User[];
  canAssign?: boolean;
  currentUserAuth0Id?: string;
  isTimerRunning?: boolean;
  onClose: () => void;
  onSave: (data: EntryModalSaveData) => void;
  onStartTimer?: (data: EntryModalStartData) => void;
}

export function EntryModal({
  entry,
  projects,
  taskTypes,
  projectTasks,
  isOpen,
  showRate = true,
  defaultProjectId,
  members = [],
  canAssign = false,
  currentUserAuth0Id,
  isTimerRunning = false,
  onClose,
  onSave,
  onStartTimer,
}: EntryModalProps) {
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [taskTypeId, setTaskTypeId] = useState('');
  const [projectTaskId, setProjectTaskId] = useState('');
  const [assignedUserId, setAssignedUserId] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');

  // Filter project tasks by selected project
  const filteredTasks = projectId
    ? projectTasks.filter((t) => taskProjectId(t) === projectId)
    : [];

  const assignedOptions = (() => {
    const list = [...members];
    if (assignedUserId && !list.some((m) => m.auth0Id === assignedUserId)) {
      list.push({
        _id: assignedUserId,
        auth0Id: assignedUserId,
        email: '',
        name: 'Assigned user',
        role: 'member',
        status: 'active',
        createdAt: '',
        updatedAt: '',
      });
    }
    return list;
  })();

  useEffect(() => {
    if (entry) {
      const populatedProject =
        typeof entry.projectId === 'object' ? entry.projectId : null;
      const taskType =
        typeof entry.taskTypeId === 'object' ? entry.taskTypeId : null;
      const projectTask =
        entry.projectTaskId && typeof entry.projectTaskId === 'object'
          ? entry.projectTaskId
          : null;

      const projectIdValue =
        populatedProject?._id || (entry.projectId as string);
      const resolvedProject =
        populatedProject ||
        projects.find((p) => p._id === projectIdValue) ||
        null;
      setClientId(resolvedProject ? projectClientId(resolvedProject) : '');
      setProjectId(projectIdValue);
      setTaskTypeId(taskType?._id || (entry.taskTypeId as string));
      setProjectTaskId(
        projectTask?._id || (entry.projectTaskId as string) || ''
      );
      setAssignedUserId(entry.userId || currentUserAuth0Id || '');
      setDescription(entry.description || '');

      // Extract date from startTime
      const entryDate = new Date(entry.startTime);
      setDate(entryDate.toISOString().split('T')[0]);

      // Extract hours/minutes from duration (in seconds)
      const totalMinutes = Math.round(entry.duration / 60);
      setHours(Math.floor(totalMinutes / 60).toString());
      setMinutes((totalMinutes % 60).toString());
    } else {
      const defaultProject = defaultProjectId
        ? projects.find((p) => p._id === defaultProjectId) || null
        : null;
      setClientId(defaultProject ? projectClientId(defaultProject) : '');
      setProjectId(defaultProjectId || '');
      setTaskTypeId('');
      setProjectTaskId('');
      setAssignedUserId(currentUserAuth0Id || '');
      setDescription('');
      setDate(new Date().toISOString().split('T')[0]);
      setHours('');
      setMinutes('');
    }
  }, [entry, isOpen, defaultProjectId, currentUserAuth0Id]);

  // Reset project task when project changes (only for new entries)
  useEffect(() => {
    if (!entry) {
      setProjectTaskId('');
    }
  }, [projectId, entry]);

  const applyProjectTask = (nextTaskId: string) => {
    setProjectTaskId(nextTaskId);
    if (entry || !canAssign || !nextTaskId) return;
    const task = filteredTasks.find((t) => t._id === nextTaskId);
    if (
      task?.assigneeAuth0Id &&
      members.some((m) => m.auth0Id === task.assigneeAuth0Id)
    ) {
      setAssignedUserId(task.assigneeAuth0Id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !taskTypeId) return;
    if (canAssign && members.length > 0 && !assignedUserId) return;

    const totalMinutes =
      parseInt(hours || '0') * 60 + parseInt(minutes || '0');
    const durationSeconds = totalMinutes * 60;

    if (durationSeconds <= 0) return;

    // Use selected date with a default start time of 9:00 AM
    const startTime = new Date(`${date}T09:00:00`);
    const endTime = new Date(startTime.getTime() + durationSeconds * 1000);

    onSave({
      projectId,
      taskTypeId,
      projectTaskId: projectTaskId || undefined,
      description: description.trim() || undefined,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      duration: durationSeconds,
      ...(canAssign && assignedUserId ? { userId: assignedUserId } : {}),
    });
  };

  const handleStartTimer = () => {
    if (!onStartTimer || !projectId || !taskTypeId || isTimerRunning) return;
    onStartTimer({
      projectId,
      taskTypeId,
      projectTaskId: projectTaskId || undefined,
      description: description.trim() || undefined,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">
            {entry ? 'Edit Entry' : 'New Time Entry'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Client *
            </label>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setProjectId('');
              }}
              className="input"
              required
            >
              <option value="">Select client...</option>
              {uniqueClientsFromProjects(projects).map((c) => (
                <option key={c._id} value={c._id}>
                  {clientOptionLabel(c)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Project *
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="input disabled:opacity-50"
              disabled={!clientId}
              required
            >
              <option value="">
                {clientId ? 'Select project...' : 'Select a client first'}
              </option>
              {projects
                .filter((p) => !clientId || projectClientId(p) === clientId)
                .map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.title}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Task Type *
            </label>
            <select
              value={taskTypeId}
              onChange={(e) => setTaskTypeId(e.target.value)}
              className="input"
              required
            >
              <option value="">Select task type...</option>
              {taskTypes.map((tt) => (
                <option key={tt._id} value={tt._id}>
                  {formatTaskTypeOptionLabel(tt, showRate)}
                </option>
              ))}
            </select>
          </div>

          {/* Project task dropdown */}
          {projectId && filteredTasks.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Project Task{' '}
                <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <select
                value={projectTaskId}
                onChange={(e) => applyProjectTask(e.target.value)}
                className="input"
              >
                <option value="">No specific task</option>
                {filteredTasks.map((task) => (
                  <option key={task._id} value={task._id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canAssign && assignedOptions.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Assigned *
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(e.target.value)}
                className="input"
                required
              >
                <option value="">Select teammate...</option>
                {assignedOptions.map((member) => (
                  <option key={member.auth0Id} value={member.auth0Id}>
                    {member.name || member.email}
                    {member.auth0Id === currentUserAuth0Id ? ' (you)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Hours
              </label>
              <input
                type="number"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="0"
                min="0"
                max="24"
                className="input"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Minutes
              </label>
              <input
                type="number"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                placeholder="0"
                min="0"
                max="59"
                className="input"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input"
              placeholder="What did you work on? (optional)"
            />
          </div>

          <div className="flex flex-col gap-3 pt-2">
            {onStartTimer && (
              <button
                type="button"
                onClick={handleStartTimer}
                disabled={!projectId || !taskTypeId || isTimerRunning}
                className="btn-secondary flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
                title={
                  isTimerRunning
                    ? 'Stop the current timer first'
                    : !projectId || !taskTypeId
                      ? 'Select a project and task type'
                      : 'Start a timer for yourself with these details'
                }
              >
                <Play className="w-4 h-4" />
                Start timer
              </button>
            )}
            <div className="flex gap-3">
              <button type="submit" className="btn-primary flex-1">
                {entry ? 'Save Changes' : 'Create Entry'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
