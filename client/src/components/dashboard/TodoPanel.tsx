import { useEffect, useMemo, useState } from 'react';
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
import { GripVertical, Play, Plus, X } from 'lucide-react';
import { AdminPanel } from '../admin/AdminPanel';
import type { Project, ProjectTask, TodoItem } from '../../types';
import { clientPrimaryName } from '../../utils/clientDisplay';
import { taskProjectId } from '../../utils/projectTasks';

interface TodoPanelProps {
  items: TodoItem[];
  hiddenCount: number;
  projects: Project[];
  projectTasks: ProjectTask[];
  isTimerRunning: boolean;
  hasTaskTypes: boolean;
  onPlay: (item: TodoItem) => void;
  onRemove: (id: string) => void | Promise<void>;
  onReorder: (ids: string[]) => void | Promise<void>;
  onAdd: (
    body: { kind: 'PROJECT'; projectId: string } | { kind: 'TASK'; projectTaskId: string }
  ) => void | Promise<void>;
}

function projectClientName(project: Project): string {
  return typeof project.clientId === 'object' ? clientPrimaryName(project.clientId) : '';
}

function SortableTodoRow({
  item,
  isTimerRunning,
  hasTaskTypes,
  onPlay,
  onRemove,
}: {
  item: TodoItem;
  isTimerRunning: boolean;
  hasTaskTypes: boolean;
  onPlay: (item: TodoItem) => void;
  onRemove: (id: string) => void | Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item._id,
  });
  const playDisabled = isTimerRunning || !hasTaskTypes;
  const title = item.kind === 'TASK' ? item.task?.title || item.project.title : item.project.title;
  const secondary =
    item.kind === 'TASK'
      ? [item.project.clientName, item.project.title].filter(Boolean).join(' · ')
      : item.project.clientName;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-start gap-2 px-3 py-2.5 ${isDragging ? 'bg-primary-50' : 'bg-white'}`}
    >
      <button
        type="button"
        className="mt-0.5 cursor-grab text-gray-300 hover:text-gray-500 active:cursor-grabbing"
        aria-label="Drag to set priority"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            {item.kind === 'TASK' ? 'Task' : 'Project'}
          </span>
          {item.project.isInternal && (
            <span className="rounded-full border border-indigo-100 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
              Internal
            </span>
          )}
        </div>
        <div className="truncate text-sm font-medium text-gray-900">{title}</div>
        {secondary && <div className="truncate text-xs text-gray-500">{secondary}</div>}
      </div>
      <button
        type="button"
        title={
          !hasTaskTypes
            ? 'Configure task types first'
            : isTimerRunning
              ? 'Stop the current timer first'
              : 'Start timer'
        }
        disabled={playDisabled}
        onClick={() => onPlay(item)}
        className="flex-shrink-0 rounded-lg p-1.5 text-primary-600 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Play className="h-5 w-5" />
      </button>
      <button
        type="button"
        title="Remove from to-do"
        onClick={() => void onRemove(item._id)}
        className="flex-shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
      >
        <X className="h-4 w-4" />
      </button>
    </li>
  );
}

export function TodoPanel({
  items,
  hiddenCount,
  projects,
  projectTasks,
  isTimerRunning,
  hasTaskTypes,
  onPlay,
  onRemove,
  onReorder,
  onAdd,
}: TodoPanelProps) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const activeProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((project) => project.status === 'ACTIVE')
      .filter((project) => {
        if (!q) return true;
        const client = projectClientName(project).toLowerCase();
        return project.title.toLowerCase().includes(q) || client.includes(q);
      })
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }, [projects, query]);

  const pinnedProjectIds = useMemo(
    () => new Set(items.filter((item) => item.kind === 'PROJECT').map((item) => item.project._id)),
    [items]
  );
  const pinnedTaskIds = useMemo(
    () => new Set(items.flatMap((item) => (item.task ? [item.task._id] : []))),
    [items]
  );

  useEffect(() => {
    if (!adding) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAdding(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [adding]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((item) => item._id === active.id);
    const newIndex = items.findIndex((item) => item._id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(items, oldIndex, newIndex);
    void onReorder(next.map((item) => item._id));
  };

  const add = async (
    body: { kind: 'PROJECT'; projectId: string } | { kind: 'TASK'; projectTaskId: string }
  ) => {
    setBusy(true);
    try {
      await onAdd(body);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPanel
      title="To-do"
      headerActions={
        <button
          type="button"
          className="btn-outline px-2.5 py-1 text-sm"
          onClick={() => setAdding((open) => !open)}
          aria-expanded={adding}
        >
          <Plus className="mr-1 inline h-3.5 w-3.5" />
          Add
        </button>
      }
    >
      <div className="relative">
        {adding && (
          <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedProjectId(null);
              }}
              placeholder="Search active projects"
              className="input"
              autoFocus
            />
            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {activeProjects.length === 0 && (
                <li className="px-1 py-2 text-sm text-gray-500">No active projects match.</li>
              )}
              {activeProjects.map((project) => {
                const openTasks = projectTasks.filter(
                  (task) =>
                    taskProjectId(task) === project._id &&
                    (task.status === 'TODO' || task.status === 'IN_PROGRESS')
                );
                const projectPinned = pinnedProjectIds.has(project._id);
                const selected = selectedProjectId === project._id;
                const client = projectClientName(project);
                return (
                  <li key={project._id} className="rounded-md bg-white">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-gray-50"
                      onClick={() => setSelectedProjectId(selected ? null : project._id)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-gray-900">{project.title}</span>
                        {client && <span className="block truncate text-xs text-gray-500">{client}</span>}
                      </span>
                    </button>
                    {selected && (
                      <div className="space-y-1 border-t border-gray-100 px-2 py-2">
                        <button
                          type="button"
                          disabled={projectPinned || busy}
                          onClick={() => void add({ kind: 'PROJECT', projectId: project._id })}
                          className="text-xs font-medium text-primary-700 disabled:cursor-default disabled:text-gray-400"
                        >
                          {projectPinned ? 'Project is on your to-do' : 'Add project'}
                        </button>
                        {openTasks.length === 0 ? (
                          <p className="text-xs text-gray-400">No open tasks</p>
                        ) : (
                          <ul className="space-y-1">
                            {openTasks.map((task) => {
                              const taskPinned = pinnedTaskIds.has(task._id);
                              return (
                                <li key={task._id}>
                                  <button
                                    type="button"
                                    disabled={taskPinned || busy}
                                    onClick={() => void add({ kind: 'TASK', projectTaskId: task._id })}
                                    className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left text-sm hover:bg-gray-50 disabled:cursor-default disabled:text-gray-400"
                                  >
                                    <span className="truncate">{task.title}</span>
                                    <span className="flex-shrink-0 text-[10px] uppercase tracking-wide">
                                      {taskPinned ? 'On to-do' : 'Add'}
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-sm text-gray-500">
            Add a project or an open task to decide what is next.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((item) => item._id)} strategy={verticalListSortingStrategy}>
              <ul className="-mx-4 divide-y divide-gray-100">
                {items.map((item) => (
                  <SortableTodoRow
                    key={item._id}
                    item={item}
                    isTimerRunning={isTimerRunning}
                    hasTaskTypes={hasTaskTypes}
                    onPlay={onPlay}
                    onRemove={onRemove}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}

        {hiddenCount > 0 && (
          <p className="mt-3 text-xs text-gray-400">
            {hiddenCount} to-do {hiddenCount === 1 ? 'item is' : 'items are'} hidden because the
            project or task is no longer open.
          </p>
        )}
      </div>
    </AdminPanel>
  );
}
