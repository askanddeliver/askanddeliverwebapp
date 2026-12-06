import { Router, Response } from 'express';
import {
  checkJwt,
  AuthRequest,
  getWorkspaceOwnerId,
  requireAdmin,
} from '../middleware/auth';
import { asyncHandler, createError } from '../middleware/errorHandler';
import { Client, Project, SavedInsight } from '../models';
import {
  computeInsightDetail,
  computeInsightSummary,
  parseInsightRange,
  parseInsightScope,
  relinkInvoiceEntries,
  type InsightModule,
  type InsightPeriodPreset,
  type InsightPresentation,
} from '../lib/insights';

const router = Router();

router.use(checkJwt);
router.use(requireAdmin);

function workspaceOrThrow(workspaceOwnerId: string | null): string {
  if (!workspaceOwnerId) throw createError('Workspace access required', 403);
  return workspaceOwnerId;
}

function rangeFromQuery(query: Record<string, unknown>) {
  try {
    return parseInsightRange(query);
  } catch (err) {
    throw createError(err instanceof Error ? err.message : 'Invalid date range', 400);
  }
}

function parseModule(raw: unknown): InsightModule {
  if (raw === 'rates' || raw === 'open') return raw;
  return 'unbilled';
}

// GET /api/insights — module summaries for the selected period
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const query = req.query as Record<string, unknown>;
    const summary = await computeInsightSummary(
      workspaceOwnerId,
      rangeFromQuery(query),
      parseInsightScope(query)
    );
    res.json(summary);
  })
);

// GET /api/insights/detail — project rows behind a module or bucket
router.get(
  '/detail',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const query = req.query as Record<string, unknown>;
    const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : null;
    const detail = await computeInsightDetail(
      workspaceOwnerId,
      parseModule(req.query.module),
      bucket,
      rangeFromQuery(query),
      parseInsightScope(query)
    );
    res.json(detail);
  })
);

const MODULES = new Set(['unbilled', 'rates', 'open']);
const PERIODS = new Set(['year', 'all', 'custom']);
const PRESENTATIONS = new Set(['figure', 'comparison', 'list']);
const BUCKETS = new Set([
  '',
  'headline',
  'never_invoiced',
  'left_off_invoice',
  'agreed_fee',
  'on_open_invoice',
  'link_lost',
  'active',
  'paused',
  'tasks',
]);

function idList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((value) => String(value).trim()).filter(Boolean))];
}

async function savedPayload(workspaceOwnerId: string, body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) throw createError('Name is required', 400);
  const moduleName = body.module;
  if (typeof moduleName !== 'string' || !MODULES.has(moduleName)) {
    throw createError('Invalid module', 400);
  }
  const period = body.period;
  if (typeof period !== 'string' || !PERIODS.has(period)) {
    throw createError('Invalid period', 400);
  }
  const presentation = body.presentation;
  if (typeof presentation !== 'string' || !PRESENTATIONS.has(presentation)) {
    throw createError('Invalid presentation', 400);
  }
  const bucket = typeof body.bucket === 'string' ? body.bucket : '';
  if (!BUCKETS.has(bucket)) throw createError('Invalid bucket', 400);
  const startDate = typeof body.startDate === 'string' ? body.startDate : '';
  const endDate = typeof body.endDate === 'string' ? body.endDate : '';
  if (period === 'custom' && (!startDate || !endDate)) {
    throw createError('Custom views need a start and end date', 400);
  }

  const clientIds = idList(body.clientIds);
  const projectIds = idList(body.projectIds);
  if (clientIds.length > 0) {
    const found = await Client.countDocuments({ _id: { $in: clientIds }, userId: workspaceOwnerId });
    if (found !== clientIds.length) throw createError('Unknown client', 400);
  }
  if (projectIds.length > 0) {
    const found = await Project.countDocuments({ _id: { $in: projectIds }, userId: workspaceOwnerId });
    if (found !== projectIds.length) throw createError('Unknown project', 400);
  }

  let pinnedProjectId: string | null = null;
  if (body.pinnedProjectId != null && body.pinnedProjectId !== '') {
    pinnedProjectId = String(body.pinnedProjectId);
    if (!projectIds.includes(pinnedProjectId)) {
      throw createError('A pinned module must be limited to that project', 400);
    }
  }

  return {
    name,
    module: moduleName as InsightModule,
    bucket,
    period: period as InsightPeriodPreset,
    startDate: period === 'custom' ? startDate : '',
    endDate: period === 'custom' ? endDate : '',
    presentation: presentation as InsightPresentation,
    clientIds,
    projectIds,
    pinnedProjectId,
  };
}

router.get(
  '/saved',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const filter: Record<string, unknown> = { userId: workspaceOwnerId };
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
    if (projectId) filter.pinnedProjectId = projectId;
    const saved = await SavedInsight.find(filter).sort({ updatedAt: -1 }).lean();
    res.json(saved);
  })
);

router.post(
  '/saved',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const payload = await savedPayload(workspaceOwnerId, req.body || {});
    const existing = await SavedInsight.findOne({ userId: workspaceOwnerId, name: payload.name });
    if (existing) throw createError('A saved module with that name already exists', 400);
    const saved = await SavedInsight.create({ ...payload, userId: workspaceOwnerId });
    res.status(201).json(saved);
  })
);

router.put(
  '/saved/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const payload = await savedPayload(workspaceOwnerId, req.body || {});
    const clash = await SavedInsight.findOne({
      userId: workspaceOwnerId,
      name: payload.name,
      _id: { $ne: req.params.id },
    });
    if (clash) throw createError('A saved module with that name already exists', 400);
    const saved = await SavedInsight.findOneAndUpdate(
      { _id: req.params.id, userId: workspaceOwnerId },
      payload,
      { new: true, runValidators: true }
    );
    if (!saved) throw createError('Saved module not found', 404);
    res.json(saved);
  })
);

router.delete(
  '/saved/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const saved = await SavedInsight.findOneAndDelete({
      _id: req.params.id,
      userId: workspaceOwnerId,
    });
    if (!saved) throw createError('Saved module not found', 404);
    res.json({ message: 'Saved module removed' });
  })
);

// POST /api/insights/relink — restore entry links an invoice still lists
router.post(
  '/relink',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = workspaceOrThrow(await getWorkspaceOwnerId(req));
    const invoiceId = typeof req.body?.invoiceId === 'string' ? req.body.invoiceId : '';
    try {
      const result = await relinkInvoiceEntries(workspaceOwnerId, invoiceId);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to restore links';
      const status = message === 'Invoice not found' ? 404 : 400;
      throw createError(message, status);
    }
  })
);

export default router;
