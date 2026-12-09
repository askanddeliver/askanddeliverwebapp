import { useCallback, useRef, useState } from 'react';
import { todoApi } from '../../services/api';
import type { ProjectTask, TodoItem } from '../../types';

type TodoAddBody =
  | { kind: 'PROJECT'; projectId: string }
  | { kind: 'TASK'; projectTaskId: string };

function apiMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } }).response?.data?.message || fallback
  );
}

export function useTodoPins() {
  const [items, setItems] = useState<TodoItem[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const load = useCallback(async () => {
    const res = await todoApi.getAll();
    setItems(res.data.items || []);
    setHiddenCount(res.data.hiddenCount || 0);
    setActionError(null);
  }, []);

  const isProjectPinned = useCallback(
    (projectId: string) =>
      items.some((item) => item.kind === 'PROJECT' && item.project._id === projectId),
    [items]
  );

  const isTaskPinned = useCallback(
    (taskId: string) => items.some((item) => item.task?._id === taskId),
    [items]
  );

  const add = useCallback(async (body: TodoAddBody) => {
    try {
      const res = await todoApi.add(body);
      setItems((prev) =>
        prev.some((item) => item._id === res.data._id) ? prev : [...prev, res.data]
      );
      setActionError(null);
    } catch (err) {
      const message = apiMessage(err, 'Failed to add to your to-do');
      setActionError(message);
      throw err;
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      await todoApi.remove(id);
      setItems((prev) => prev.filter((item) => item._id !== id));
      setActionError(null);
    } catch (err) {
      const message = apiMessage(err, 'Failed to remove that to-do item');
      setActionError(message);
      throw err;
    }
  }, []);

  const reorder = useCallback(async (ids: string[]) => {
    const previous = itemsRef.current;
    const byId = new Map(previous.map((item) => [item._id, item]));
    setItems(ids.map((id, order) => ({ ...byId.get(id)!, order })));
    try {
      const res = await todoApi.reorder(ids);
      setItems(res.data.items);
      setHiddenCount(res.data.hiddenCount);
      setActionError(null);
    } catch (err) {
      setItems(previous);
      setActionError(apiMessage(err, 'Failed to reorder your to-do'));
    }
  }, []);

  const toggleProject = useCallback(
    async (projectId: string) => {
      const existing = itemsRef.current.find(
        (item) => item.kind === 'PROJECT' && item.project._id === projectId
      );
      try {
        if (existing) await remove(existing._id);
        else await add({ kind: 'PROJECT', projectId });
      } catch {
        /* add/remove already recorded the message */
      }
    },
    [add, remove]
  );

  const toggleTask = useCallback(
    async (projectTaskId: string) => {
      const existing = itemsRef.current.find((item) => item.task?._id === projectTaskId);
      try {
        if (existing) await remove(existing._id);
        else await add({ kind: 'TASK', projectTaskId });
      } catch {
        /* add/remove already recorded the message */
      }
    },
    [add, remove]
  );

  const applyTaskStatus = useCallback((updated: ProjectTask) => {
    if (updated.status === 'COMPLETED') {
      setItems((prev) => {
        const next = prev.filter((item) => item.task?._id !== updated._id);
        const removed = prev.length - next.length;
        if (removed > 0) {
          queueMicrotask(() => setHiddenCount((count) => count + removed));
        }
        return next;
      });
      return;
    }
    if (updated.status === 'TODO' || updated.status === 'IN_PROGRESS') {
      const status = updated.status;
      setItems((prev) =>
        prev.map((item) =>
          item.task?._id === updated._id
            ? { ...item, task: { ...item.task, status } }
            : item
        )
      );
    }
  }, []);

  return {
    items,
    hiddenCount,
    actionError,
    load,
    isProjectPinned,
    isTaskPinned,
    add,
    remove,
    reorder,
    toggleProject,
    toggleTask,
    applyTaskStatus,
  };
}
