import { useState, useEffect, useMemo } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  CheckCircle2,
  Circle,
  Clock,
  Pencil,
  Trash2,
  Plus,
  ListTodo,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MessageSquare,
  Play,
} from 'lucide-react';
import type { ProjectTask, User } from '../../types';
import { ProjectTaskModal } from './ProjectTaskModal';
import { usersApi } from '../../services/api';
import { sortProjectTasksByOrder } from '../../utils/projectTasks';
import { useUserRole } from '../../contexts/UserContext';
import { TodoToggle } from '../dashboard/TodoToggle';

interface ProjectTaskListProps {
  tasks: ProjectTask[];
  projectId: string;
  projectTitle: string;
  canEdit?: boolean;
  canDelete?: boolean;
  memberMode?: boolean;
  /** Admin-only: drag to set priority (persisted via reorder API). */
  canReorder?: boolean;
  /** Skip collapsible "Tasks" chrome when nested in a section heading. */
  embedded?: boolean;
  onReorderTasks?: (projectId: string, taskIds: string[]) => void | Promise<void>;
  onCreateTask: (data: {
    projectId: string;
    title: string;
    description?: string;
    status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
    estimatedHours?: number;
    clientVisible?: boolean;
    assigneeAuth0Id?: string;
  }) => void;
  onUpdateTask: (id: string, data: Partial<ProjectTask>) => void;
  onToggleStatus: (id: string, status: string) => void;
  onDeleteTask: (id: string) => void;
  onMessageFromTask?: (task: ProjectTask) => void;
  /** Start the timer for this project task. */
  onPlayTask?: (task: ProjectTask) => void;
  isTimerRunning?: boolean;
  hasTaskTypes?: boolean;
  isTaskOnTodo?: (taskId: string) => boolean;
  onToggleTaskTodo?: (task: ProjectTask) => void;
}

const statusIcons: Record<string, React.ReactNode> = {
  TODO: <Circle className="w-5 h-5 text-gray-400" />,
  IN_PROGRESS: <Clock className="w-5 h-5 text-blue-500" />,
  COMPLETED: <CheckCircle2 className="w-5 h-5 text-green-500" />,
};

const statusLabels: Record<string, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

function StartTaskButton({
  task,
  disabled,
  title,
  onPlay,
}: {
  task: ProjectTask;
  disabled: boolean;
  title: string;
  onPlay: (task: ProjectTask) => void;
}) {
  if (task.status === 'COMPLETED') return null;
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={() => onPlay(task)}
      className="flex-shrink-0 p-1.5 rounded-lg text-primary-600 hover:bg-primary-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
    >
      <Play className="w-4 h-4" />
    </button>
  );
}

function TaskRowActions({
  task,
  canEditTask,
  canDeleteTask,
  onEdit,
  onDelete,
  onMessage,
}: {
  task: ProjectTask;
  canEditTask: boolean;
  canDeleteTask: boolean;
  onEdit: (task: ProjectTask) => void;
  onDelete: (task: ProjectTask) => void;
  onMessage?: (task: ProjectTask) => void;
}) {
  if (!canEditTask && !canDeleteTask && !onMessage) return null;

  return (
    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
      {onMessage && (
        <button
          type="button"
          onClick={() => onMessage(task)}
          className="p-1 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded transition-colors"
          title="Message about this task"
        >
          <MessageSquare className="w-3.5 h-3.5" />
        </button>
      )}
      {canEditTask && (
        <button
          type="button"
          onClick={() => onEdit(task)}
          className="p-1 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded transition-colors"
          title="Edit task"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}
      {canDeleteTask && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`Delete task "${task.title}"?`)) {
              onDelete(task);
            }
          }}
          className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
          title="Delete task"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function SortableTaskRow({
  task,
  canToggleStatus,
  canEditTask,
  canDeleteTask,
  canReorder,
  onCycleStatus,
  onEdit,
  onDelete,
  onMessage,
  onPlay,
  playDisabled,
  playTitle,
  onTodo,
  todoPressed,
}: {
  task: ProjectTask;
  canToggleStatus: boolean;
  canEditTask: boolean;
  canDeleteTask: boolean;
  canReorder: boolean;
  onCycleStatus: (task: ProjectTask) => void;
  onEdit: (task: ProjectTask) => void;
  onDelete: (task: ProjectTask) => void;
  onMessage?: (task: ProjectTask) => void;
  onPlay?: (task: ProjectTask) => void;
  playDisabled?: boolean;
  playTitle?: string;
  onTodo?: (task: ProjectTask) => void;
  todoPressed?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task._id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-start gap-2 py-2 px-2 rounded-lg hover:bg-gray-50 transition-colors ${
        task.status === 'COMPLETED' ? 'opacity-60' : ''
      } ${isDragging ? 'shadow-md ring-2 ring-primary-100 z-10 bg-white relative' : ''}`}
    >
      {canReorder && (
        <button
          type="button"
          className="flex-shrink-0 mt-0.5 text-gray-300 hover:text-gray-500 cursor-grab active:cursor-grabbing touch-none"
          {...attributes}
          {...listeners}
          aria-label="Drag to set priority"
        >
          <GripVertical className="w-4 h-4" />
        </button>
      )}

      {canToggleStatus ? (
        <button
          type="button"
          onClick={() => onCycleStatus(task)}
          className="flex-shrink-0 mt-0.5 hover:scale-110 transition-transform"
          title={`Status: ${statusLabels[task.status]} — Click to change`}
        >
          {statusIcons[task.status]}
        </button>
      ) : (
        <span className="flex-shrink-0 mt-0.5">{statusIcons[task.status]}</span>
      )}

      <div className="flex-1 min-w-0">
        <div
          className={`text-sm font-medium ${
            task.status === 'COMPLETED'
              ? 'line-through text-gray-400'
              : 'text-gray-900'
          }`}
        >
          {task.title}
        </div>
        {task.description && (
          <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">
            {task.description}
          </p>
        )}
        {task.estimatedHours && (
          <span className="text-xs text-gray-400">Est: {task.estimatedHours}h</span>
        )}
      </div>

      {onTodo && task.status !== 'COMPLETED' && (
        <TodoToggle pressed={Boolean(todoPressed)} onToggle={() => onTodo(task)} />
      )}

      {onPlay && (
        <StartTaskButton
          task={task}
          disabled={Boolean(playDisabled)}
          title={playTitle || 'Start timer for this task'}
          onPlay={onPlay}
        />
      )}

      <TaskRowActions
        task={task}
        canEditTask={canEditTask}
        canDeleteTask={canDeleteTask}
        onEdit={onEdit}
        onDelete={onDelete}
        onMessage={onMessage}
      />
    </div>
  );
}

function StaticTaskRow({
  task,
  canToggleStatus,
  canEditTask,
  canDeleteTask,
  onCycleStatus,
  onEdit,
  onDelete,
  onMessage,
  onPlay,
  playDisabled,
  playTitle,
  onTodo,
  todoPressed,
}: {
  task: ProjectTask;
  canToggleStatus: boolean;
  canEditTask: boolean;
  canDeleteTask: boolean;
  onCycleStatus: (task: ProjectTask) => void;
  onEdit: (task: ProjectTask) => void;
  onDelete: (task: ProjectTask) => void;
  onMessage?: (task: ProjectTask) => void;
  onPlay?: (task: ProjectTask) => void;
  playDisabled?: boolean;
  playTitle?: string;
  onTodo?: (task: ProjectTask) => void;
  todoPressed?: boolean;
}) {
  return (
    <div
      className={`group flex items-start gap-2 py-2 px-2 rounded-lg hover:bg-gray-50 transition-colors ${
        task.status === 'COMPLETED' ? 'opacity-60' : ''
      }`}
    >
      {canToggleStatus ? (
        <button
          type="button"
          onClick={() => onCycleStatus(task)}
          className="flex-shrink-0 mt-0.5 hover:scale-110 transition-transform"
          title={`Status: ${statusLabels[task.status]} — Click to change`}
        >
          {statusIcons[task.status]}
        </button>
      ) : (
        <span className="flex-shrink-0 mt-0.5">{statusIcons[task.status]}</span>
      )}

      <div className="flex-1 min-w-0">
        <div
          className={`text-sm font-medium ${
            task.status === 'COMPLETED'
              ? 'line-through text-gray-400'
              : 'text-gray-900'
          }`}
        >
          {task.title}
        </div>
        {task.description && (
          <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">
            {task.description}
          </p>
        )}
        {task.estimatedHours && (
          <span className="text-xs text-gray-400">Est: {task.estimatedHours}h</span>
        )}
      </div>

      {onTodo && task.status !== 'COMPLETED' && (
        <TodoToggle pressed={Boolean(todoPressed)} onToggle={() => onTodo(task)} />
      )}

      {onPlay && (
        <StartTaskButton
          task={task}
          disabled={Boolean(playDisabled)}
          title={playTitle || 'Start timer for this task'}
          onPlay={onPlay}
        />
      )}

      <TaskRowActions
        task={task}
        canEditTask={canEditTask}
        canDeleteTask={canDeleteTask}
        onEdit={onEdit}
        onDelete={onDelete}
        onMessage={onMessage}
      />
    </div>
  );
}

export function ProjectTaskList({
  tasks,
  projectId,
  projectTitle: _projectTitle,
  canEdit = true,
  canDelete,
  memberMode = false,
  canReorder = false,
  embedded = false,
  onReorderTasks,
  onCreateTask,
  onUpdateTask,
  onToggleStatus,
  onDeleteTask,
  onMessageFromTask,
  onPlayTask,
  isTimerRunning = false,
  hasTaskTypes = true,
  isTaskOnTodo,
  onToggleTaskTodo,
}: ProjectTaskListProps) {
  const { user } = useUserRole();
  const memberAuth0Id = user?.auth0Id;
  const deleteTasks = canDelete ?? canEdit;
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [teamMembers, setTeamMembers] = useState<User[]>([]);

  useEffect(() => {
    if (!canEdit || memberMode) return;
    usersApi
      .getAll()
      .then((res) =>
        setTeamMembers((res.data || []).filter((u) => u.role === 'member' && u.status === 'active'))
      )
      .catch(() => setTeamMembers([]));
  }, [canEdit, memberMode]);

  const canMemberEditTask = (task: ProjectTask) => {
    if (!memberAuth0Id) return false;
    return !task.assigneeAuth0Id || task.assigneeAuth0Id === memberAuth0Id;
  };

  const taskCanEdit = (task: ProjectTask) =>
    memberMode ? canMemberEditTask(task) : canEdit;

  const taskCanDelete = (_task: ProjectTask) =>
    deleteTasks && !memberMode;

  const sortedFromProps = useMemo(() => sortProjectTasksByOrder(tasks), [tasks]);
  const [items, setItems] = useState<ProjectTask[]>(sortedFromProps);

  useEffect(() => {
    setItems(sortedFromProps);
  }, [sortedFromProps]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;
  const totalCount = tasks.length;

  const reorderEnabled = Boolean(canReorder && onReorderTasks && canEdit);
  const playDisabled = isTimerRunning || !hasTaskTypes;
  const playTitle = !hasTaskTypes
    ? 'Configure task types first'
    : isTimerRunning
      ? 'Stop the current timer first'
      : 'Start timer for this task';

  const handleDragEnd = (event: DragEndEvent) => {
    if (!onReorderTasks) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((t) => t._id === active.id);
    const newIndex = items.findIndex((t) => t._id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const next = arrayMove(items, oldIndex, newIndex);
    setItems(next);
    void onReorderTasks(projectId, next.map((t) => t._id));
  };

  const handleSave = (data: {
    projectId: string;
    title: string;
    description?: string;
    status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
    estimatedHours?: number;
    clientVisible?: boolean;
    assigneeAuth0Id?: string;
  }) => {
    if (editingTask) {
      onUpdateTask(editingTask._id, data);
    } else {
      onCreateTask(data);
    }
    setModalOpen(false);
    setEditingTask(null);
  };

  const handleEdit = (task: ProjectTask) => {
    setEditingTask(task);
    setModalOpen(true);
  };

  const cycleStatus = (task: ProjectTask) => {
    const nextStatus: Record<string, string> = {
      TODO: 'IN_PROGRESS',
      IN_PROGRESS: 'COMPLETED',
      COMPLETED: 'TODO',
    };
    onToggleStatus(task._id, nextStatus[task.status]);
  };

  const listBody = reorderEnabled ? (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={items.map((t) => t._id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-1">
          {items.map((task) => (
            <SortableTaskRow
              key={task._id}
              task={task}
              canToggleStatus={canEdit}
              canEditTask={taskCanEdit(task)}
              canDeleteTask={taskCanDelete(task)}
              canReorder
              onCycleStatus={cycleStatus}
              onEdit={handleEdit}
              onDelete={(t) => onDeleteTask(t._id)}
              onMessage={onMessageFromTask}
              onPlay={onPlayTask}
              playDisabled={playDisabled}
              playTitle={playTitle}
              onTodo={onToggleTaskTodo}
              todoPressed={isTaskOnTodo?.(task._id)}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  ) : (
    <div className="space-y-1">
      {items.map((task) => (
        <StaticTaskRow
          key={task._id}
          task={task}
          canToggleStatus={canEdit}
          canEditTask={taskCanEdit(task)}
          canDeleteTask={taskCanDelete(task)}
          onCycleStatus={cycleStatus}
          onEdit={handleEdit}
          onDelete={(t) => onDeleteTask(t._id)}
          onMessage={onMessageFromTask}
          onPlay={onPlayTask}
          playDisabled={playDisabled}
          playTitle={playTitle}
          onTodo={onToggleTaskTodo}
          todoPressed={isTaskOnTodo?.(task._id)}
        />
      ))}
    </div>
  );

  return (
    <div className={embedded ? '' : 'mt-4'}>
      <div className="flex items-center justify-between mb-3">
        {embedded ? (
          <span className="text-xs font-normal text-gray-500">
            {totalCount > 0 ? `${completedCount}/${totalCount} complete` : 'No tasks yet'}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-2 text-sm font-bold text-gray-700 hover:text-gray-900 transition-colors"
          >
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            <ListTodo className="w-4 h-4" />
            Tasks
            {totalCount > 0 && (
              <span className="text-xs font-normal text-gray-500">
                ({completedCount}/{totalCount})
              </span>
            )}
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Task
          </button>
        )}
      </div>

      {reorderEnabled && (
        <p className="text-[11px] text-gray-400 mb-2">
          Drag tasks by the handle to set priority (order shown on the dashboard).
        </p>
      )}

      {totalCount > 0 && (
        <div className="w-full bg-gray-100 rounded-full h-1.5 mb-3">
          <div
            className="bg-green-500 h-1.5 rounded-full transition-all duration-300"
            style={{
              width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%`,
            }}
          />
        </div>
      )}

      {(embedded || expanded) && (
        <>
          {items.length === 0 && (
            <p className="text-xs text-gray-400 py-2">
              No tasks yet. Add tasks to track deliverables.
            </p>
          )}
          {items.length > 0 && listBody}
        </>
      )}

      <ProjectTaskModal
        task={editingTask}
        projectId={projectId}
        members={teamMembers}
        memberMode={memberMode}
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSave}
      />
    </div>
  );
}
