import { Router, Response } from 'express';
import mongoose from 'mongoose';
import {
  checkJwt,
  AuthRequest,
  extractUserId,
  requireMemberOrAdmin,
  getWorkspaceOwnerId,
} from '../middleware/auth';
import { asyncHandler, createError } from '../middleware/errorHandler';
import { TodoItem, Project, ProjectTask, User, ITodoItem } from '../models';
import { getMemberProjectFilter } from '../lib/memberProjects';
import { clientPrimaryName } from '../utils/clientDisplay';

const TODO_CAP = 30;

const router = Router();
router.use(checkJwt);
router.use(requireMemberOrAdmin);

type TodoContext = {
  userId: string;
  workspaceOwnerId: string;
  isAdmin: boolean;
};

type PresentedTodo = {
  _id: string;
  kind: 'PROJECT' | 'TASK';
  order: number;
  project: {
    _id: string;
    title: string;
    status: 'ACTIVE';
    clientName: string;
    isInternal: boolean;
  };
  task?: {
    _id: string;
    title: string;
    status: 'TODO' | 'IN_PROGRESS';
  };
};

function isObjectId(value: unknown): value is string {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
}

async function todoContext(req: AuthRequest): Promise<TodoContext> {
  const userId = extractUserId(req);
  if (!userId) throw createError('Unauthorized', 401);
  const [user, workspaceOwnerId] = await Promise.all([
    User.findOne({ auth0Id: userId }).select('role').lean(),
    getWorkspaceOwnerId(req),
  ]);
  if (!user || !workspaceOwnerId) throw createError('Workspace access required', 403);
  if (user.role !== 'admin' && user.role !== 'member') {
    throw createError('Member access required', 403);
  }
  return { userId, workspaceOwnerId, isAdmin: user.role === 'admin' };
}

function readClient(clientId: unknown): { clientName: string; isInternal: boolean } {
  if (!clientId || typeof clientId !== 'object') {
    return { clientName: 'Unknown client', isInternal: false };
  }
  const client = clientId as { name?: string; company?: string; isInternal?: boolean };
  return {
    clientName: clientPrimaryName(client) || 'Unknown client',
    isInternal: Boolean(client.isInternal),
  };
}

function present(
  pin: { _id: unknown; kind: 'PROJECT' | 'TASK'; order: number },
  project: { _id: unknown; title: string; clientId?: unknown },
  task?: { _id: unknown; title: string; status: 'TODO' | 'IN_PROGRESS' } | null
): PresentedTodo {
  const client = readClient(project.clientId);
  const item: PresentedTodo = {
    _id: String(pin._id),
    kind: pin.kind,
    order: pin.order,
    project: {
      _id: String(project._id),
      title: project.title,
      status: 'ACTIVE',
      clientName: client.clientName,
      isInternal: client.isInternal,
    },
  };
  if (task) {
    item.task = {
      _id: String(task._id),
      title: task.title,
      status: task.status,
    };
  }
  return item;
}

async function listForUser(ctx: TodoContext): Promise<{ items: PresentedTodo[]; hiddenCount: number }> {
  const pins = await TodoItem.find({ userId: ctx.userId }).sort({ order: 1 });
  const projectIds = [...new Set(pins.map((pin) => String(pin.projectId)))];
  const taskIds = pins
    .map((pin) => (pin.projectTaskId ? String(pin.projectTaskId) : ''))
    .filter(Boolean);

  const [projects, tasks] = await Promise.all([
    Project.find({ _id: { $in: projectIds }, userId: ctx.workspaceOwnerId })
      .populate('clientId', 'name company isInternal')
      .lean(),
    ProjectTask.find({ _id: { $in: taskIds }, userId: ctx.workspaceOwnerId }).lean(),
  ]);

  const projectById = new Map(projects.map((project) => [String(project._id), project]));
  const taskById = new Map(tasks.map((task) => [String(task._id), task]));

  let accessible = new Set(projects.map((project) => String(project._id)));
  if (!ctx.isAdmin && projectIds.length > 0) {
    const filter = await getMemberProjectFilter(ctx.workspaceOwnerId, ctx.userId);
    const visible = await Project.find({ ...filter, _id: { $in: projectIds } })
      .select('_id')
      .lean();
    accessible = new Set(visible.map((project) => String(project._id)));
  }

  const deleteIds: mongoose.Types.ObjectId[] = [];
  const items: PresentedTodo[] = [];
  let hiddenCount = 0;

  for (const pin of pins) {
    const project = projectById.get(String(pin.projectId));
    if (!project) {
      deleteIds.push(pin._id);
      continue;
    }

    const task = pin.projectTaskId ? taskById.get(String(pin.projectTaskId)) : undefined;
    if (pin.kind === 'TASK' && (!task || String(task.projectId) !== String(project._id))) {
      deleteIds.push(pin._id);
      continue;
    }

    const taskOpen = task && (task.status === 'TODO' || task.status === 'IN_PROGRESS');
    const eligible =
      accessible.has(String(project._id)) &&
      project.status === 'ACTIVE' &&
      (pin.kind === 'PROJECT' || Boolean(taskOpen));

    if (!eligible) {
      hiddenCount += 1;
      continue;
    }

    items.push(
      present(
        pin,
        project,
        taskOpen
          ? { _id: task!._id, title: task!.title, status: task!.status as 'TODO' | 'IN_PROGRESS' }
          : null
      )
    );
  }

  if (deleteIds.length > 0) {
    await TodoItem.deleteMany({ _id: { $in: deleteIds }, userId: ctx.userId });
  }

  return { items, hiddenCount };
}

async function loadActiveProject(ctx: TodoContext, projectId: string) {
  if (!isObjectId(projectId)) throw createError('Project not found', 404);
  const project = await Project.findOne({
    _id: projectId,
    userId: ctx.workspaceOwnerId,
  }).populate('clientId', 'name company isInternal');
  if (!project) throw createError('Project not found', 404);
  if (project.status !== 'ACTIVE') {
    throw createError('Only active projects can be added to your to-do', 400);
  }
  if (!ctx.isAdmin) {
    const filter = await getMemberProjectFilter(ctx.workspaceOwnerId, ctx.userId);
    const visible = await Project.findOne({ ...filter, _id: project._id }).select('_id').lean();
    if (!visible) throw createError('You do not have access to this project', 403);
  }
  return project;
}

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const ctx = await todoContext(req);
    res.json(await listForUser(ctx));
  })
);

router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const ctx = await todoContext(req);
    const kind = req.body?.kind;
    if (kind !== 'PROJECT' && kind !== 'TASK') {
      throw createError('kind must be PROJECT or TASK', 400);
    }

    let project;
    let task: { _id: mongoose.Types.ObjectId; title: string; status: 'TODO' | 'IN_PROGRESS' } | null =
      null;

    if (kind === 'PROJECT') {
      project = await loadActiveProject(ctx, req.body?.projectId);
    } else {
      if (!isObjectId(req.body?.projectTaskId)) throw createError('Task not found', 404);
      const found = await ProjectTask.findOne({
        _id: req.body.projectTaskId,
        userId: ctx.workspaceOwnerId,
      });
      if (!found) throw createError('Task not found', 404);
      if (found.status !== 'TODO' && found.status !== 'IN_PROGRESS') {
        throw createError('Only open tasks can be added to your to-do', 400);
      }
      project = await loadActiveProject(ctx, String(found.projectId));
      task = { _id: found._id, title: found.title, status: found.status };
    }

    const existing = await TodoItem.findOne(
      kind === 'PROJECT'
        ? { userId: ctx.userId, kind: 'PROJECT', projectId: project._id, projectTaskId: null }
        : { userId: ctx.userId, kind: 'TASK', projectTaskId: task!._id }
    );
    if (existing) {
      res.status(200).json(present(existing, project, task));
      return;
    }

    const count = await TodoItem.countDocuments({ userId: ctx.userId });
    if (count >= TODO_CAP) {
      throw createError('Your to-do list holds 30 items. Remove one to add another.', 400);
    }

    const last = await TodoItem.findOne({ userId: ctx.userId }).sort({ order: -1 }).select('order');
    const order = last ? last.order + 1 : 0;

    let created: ITodoItem;
    try {
      created = await TodoItem.create({
        userId: ctx.userId,
        workspaceOwnerId: ctx.workspaceOwnerId,
        kind,
        projectId: project._id,
        projectTaskId: task ? task._id : null,
        order,
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        const again = await TodoItem.findOne(
          kind === 'PROJECT'
            ? { userId: ctx.userId, kind: 'PROJECT', projectId: project._id, projectTaskId: null }
            : { userId: ctx.userId, kind: 'TASK', projectTaskId: task!._id }
        );
        if (again) {
          res.status(200).json(present(again, project, task));
          return;
        }
      }
      throw err;
    }

    res.status(201).json(present(created, project, task));
  })
);

router.put(
  '/reorder',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const ctx = await todoContext(req);
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
      throw createError('ids must be a list of to-do item ids', 400);
    }

    const current = await listForUser(ctx);
    const visibleIds = new Set(current.items.map((item) => item._id));
    const unique = new Set(ids as string[]);
    if (
      unique.size !== ids.length ||
      ids.length !== visibleIds.size ||
      (ids as string[]).some((id) => !visibleIds.has(id))
    ) {
      throw createError('Reorder must include every visible to-do item', 400);
    }

    const pins = await TodoItem.find({ userId: ctx.userId }).sort({ order: 1 }).select('_id');
    const queue = [...(ids as string[])];
    const nextIds = pins.map((pin) => {
      const id = String(pin._id);
      if (visibleIds.has(id)) return queue.shift() as string;
      return id;
    });

    await Promise.all(
      nextIds.map((id, order) => TodoItem.updateOne({ _id: id, userId: ctx.userId }, { $set: { order } }))
    );

    res.json(await listForUser(ctx));
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const ctx = await todoContext(req);
    if (!isObjectId(req.params.id)) throw createError('To-do item not found', 404);
    const removed = await TodoItem.findOneAndDelete({ _id: req.params.id, userId: ctx.userId });
    if (!removed) throw createError('To-do item not found', 404);
    res.status(204).send();
  })
);

export default router;
