import { Router, Response } from 'express';
import { checkJwt, AuthRequest, extractUserId, getWorkspaceOwnerId, requireAdmin } from '../middleware/auth';
import { asyncHandler, createError } from '../middleware/errorHandler';
import { TimeEntry, Client, IClient, ITimeEntry, IProject, ITaskType, LineItem, Project, User, SiteConfig, Invoice } from '../models';
import {
  parseDateStart,
  parseDateEnd,
  resolveBillableRate,
} from '../utils/calculations';
import { clientPrimaryName } from '../utils/clientDisplay';

const router = Router();

function normalizeIdList(multi: unknown, single?: unknown): string[] {
  if (Array.isArray(multi) && multi.length > 0) {
    return multi.map(String).filter(Boolean);
  }
  if (typeof multi === 'string' && multi.trim()) {
    return multi.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (typeof single === 'string' && single.trim()) {
    return [single.trim()];
  }
  return [];
}

// All routes require authentication + admin
router.use(checkJwt);
router.use(requireAdmin);

// POST /api/reports/generate-invoice - Generate invoice data (all workspace entries)
router.post(
  '/generate-invoice',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = extractUserId(req);
    if (!userId) throw createError('User ID not found in token', 401);

    const workspaceOwnerId = await getWorkspaceOwnerId(req);
    if (!workspaceOwnerId) throw createError('Workspace access required', 403);

    const {
      clientId,
      clientIds,
      projectId,
      projectIds,
      startDate,
      endDate,
      billingModes,
      memberAuth0Ids,
    } = req.body;
    const requestedClientIds = normalizeIdList(clientIds, clientId);
    const hasClientFilter = requestedClientIds.length > 0;
    const singleClientId = requestedClientIds.length === 1 ? requestedClientIds[0] : undefined;
    const requestedBillingModes = normalizeIdList(billingModes).filter(
      (m): m is 'HOURLY' | 'FIXED_PRICE' | 'HOUR_RETAINER' =>
        m === 'HOURLY' || m === 'FIXED_PRICE' || m === 'HOUR_RETAINER'
    );
    const requestedMemberIds = normalizeIdList(memberAuth0Ids);

    const hasStart = typeof startDate === 'string' && startDate.trim().length > 0;
    const hasEnd = typeof endDate === 'string' && endDate.trim().length > 0;
    if (hasStart !== hasEnd) {
      throw createError('Start date and end date are both required, or omit both for all time', 400);
    }
    const unboundedDates = !hasStart && !hasEnd;

    const workspaceProjectIds = await Project.find({ userId: workspaceOwnerId }).distinct('_id');

    const requestedIds = Array.isArray(projectIds) && projectIds.length > 0
      ? projectIds.map(String).filter(Boolean)
      : projectId
        ? [String(projectId)]
        : [];

    type SelectedProjectDoc = {
      _id: unknown;
      title: string;
      clientId: { toString(): string };
      billingMode?: string;
      agreedAmount?: number;
      fixedPriceInvoiceLabel?: string;
      retainerHoursTotal?: number;
      retainerHoursAdjustment?: number;
      retainerMonthlyFee?: number;
      retainerFeeInvoiceLabel?: string;
    };

    let selectedProjectDocs: SelectedProjectDoc[] = await Project.find({
      userId: workspaceOwnerId,
      ...(requestedIds.length > 0 ? { _id: { $in: requestedIds } } : {}),
    }).lean();

    if (requestedIds.length > 0 && selectedProjectDocs.length !== requestedIds.length) {
      throw createError('One or more projects not found', 400);
    }

    if (hasClientFilter) {
      const allowed = new Set(requestedClientIds);
      selectedProjectDocs = selectedProjectDocs.filter((p) => allowed.has(p.clientId.toString()));
    }

    if (requestedBillingModes.length > 0) {
      const allowedModes = new Set(requestedBillingModes);
      selectedProjectDocs = selectedProjectDocs.filter((p) =>
        allowedModes.has((p.billingMode ?? 'HOURLY') as 'HOURLY' | 'FIXED_PRICE' | 'HOUR_RETAINER')
      );
    }

    let effectiveProjectIds =
      selectedProjectDocs.length > 0
        ? selectedProjectDocs.map((p) => p._id)
        : requestedIds.length > 0 || hasClientFilter || requestedBillingModes.length > 0
          ? []
          : workspaceProjectIds;

    let isFixedPriceInvoice = false;
    let isRetainerReport = false;
    let mixedBillingModes = false;

    const modes = new Set(selectedProjectDocs.map((p) => p.billingMode ?? 'HOURLY'));
    mixedBillingModes = selectedProjectDocs.length > 0 && modes.size > 1;

    if (!mixedBillingModes && selectedProjectDocs.length > 0) {
      const mode = [...modes][0];
      if (mode === 'FIXED_PRICE') {
        isFixedPriceInvoice = true;
        const projectClientIdSet = new Set(
          selectedProjectDocs.map((p) => p.clientId.toString())
        );
        if (projectClientIdSet.size > 1) {
          throw createError(
            'Fixed-price invoicing requires projects for a single client.',
            400
          );
        }
        if (hasClientFilter && [...projectClientIdSet].some((id) => !requestedClientIds.includes(id))) {
          throw createError(
            'Selected projects do not match the selected client filter.',
            400
          );
        }
        for (const p of selectedProjectDocs) {
          if (p.agreedAmount === undefined || p.agreedAmount === null) {
            throw createError(
              `Project "${p.title}" is missing an agreed amount for fixed-price billing.`,
              400
            );
          }
        }
      }
      if (mode === 'HOUR_RETAINER') {
        isRetainerReport = true;
        const projectClientIdSet = new Set(
          selectedProjectDocs.map((p) => p.clientId.toString())
        );
        if (projectClientIdSet.size > 1) {
          throw createError(
            'Hour retainer reports require projects for a single client.',
            400
          );
        }
        if (hasClientFilter && [...projectClientIdSet].some((id) => !requestedClientIds.includes(id))) {
          throw createError(
            'Selected projects do not match the selected client filter.',
            400
          );
        }
        for (const p of selectedProjectDocs) {
          const pool = p.retainerHoursTotal;
          if (pool === undefined || pool === null || pool <= 0 || Number.isNaN(Number(pool))) {
            throw createError(
              `Project "${p.title}" is missing retainer hours (block size) for hour-retainer billing.`,
              400
            );
          }
        }
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query: any = {
      projectId: { $in: effectiveProjectIds },
      isRunning: false,
    };
    if (!unboundedDates) {
      query.startTime = {
        $gte: parseDateStart(startDate),
        $lte: parseDateEnd(endDate),
      };
    }

    const entries = await TimeEntry.find(query)
      .populate({
        path: 'projectId',
        populate: { path: 'clientId' },
      })
      .populate('taskTypeId');

    // Filter by client(s) if specified (need to check after population)
    let filteredEntries = entries;
    if (hasClientFilter) {
      const allowed = new Set(requestedClientIds);
      filteredEntries = entries.filter((entry) => {
        const project = entry.projectId as unknown as IProject & { clientId: { _id: string } };
        const cid = project?.clientId?._id?.toString();
        return Boolean(cid && allowed.has(cid));
      });
    }

    // Exclude internal (self-work) clients and internal task types from invoice candidates
    filteredEntries = filteredEntries.filter((entry) => {
      const project = entry.projectId as unknown as IProject & {
        clientId: { _id: string; isInternal?: boolean } | null;
      };
      const c = project?.clientId;
      if (!c || c.isInternal === true) return false;
      const taskType = entry.taskTypeId as unknown as ITaskType | null;
      if (taskType?.isInternal === true) return false;
      return true;
    });

    if (requestedMemberIds.length > 0) {
      const allowedMembers = new Set(requestedMemberIds);
      filteredEntries = filteredEntries.filter((entry) =>
        allowedMembers.has((entry as ITimeEntry).userId)
      );
    }

    // Build a cache of client documents (with full Mongoose doc for Map access)
    // We need the actual Mongoose documents to reliably read the Map field
    const clientCache = new Map<string, IClient>();

    // If specific clients are selected, pre-load them
    if (hasClientFilter) {
      const clients = await Client.find({
        _id: { $in: requestedClientIds },
        userId: workspaceOwnerId,
      });
      for (const c of clients) {
        clientCache.set(c._id.toString(), c);
      }
    }

    // Fixed-price / retainer preview without client filter: load the project's client for the header
    if ((isFixedPriceInvoice || isRetainerReport) && !hasClientFilter && selectedProjectDocs.length > 0) {
      const cid = selectedProjectDocs[0].clientId.toString();
      const inf = await Client.findOne({ _id: cid, userId: workspaceOwnerId });
      if (inf) clientCache.set(cid, inf);
    }

    // For "All Clients" / multi-client mode, collect unique client IDs from entries and load them
    if (!singleClientId) {
      const entryClientIds = new Set<string>();
      for (const entry of filteredEntries) {
        const project = entry.projectId as unknown as IProject & { clientId: { _id: string } };
        const cId = project?.clientId?._id?.toString();
        if (cId) entryClientIds.add(cId);
      }
      const missing = Array.from(entryClientIds).filter((id) => !clientCache.has(id));
      if (missing.length > 0) {
        const clients = await Client.find({
          _id: { $in: missing },
          userId: workspaceOwnerId,
        });
        for (const c of clients) {
          clientCache.set(c._id.toString(), c);
        }
      }
    }

    // Single client for invoice header: explicit one-client filter, or inferred from fixed-price / retainer selection
    const effectiveInvoiceClientId = singleClientId
      ? singleClientId
      : (isFixedPriceInvoice || isRetainerReport) && selectedProjectDocs.length > 0
        ? selectedProjectDocs[0].clientId.toString()
        : undefined;
    const invoiceClient = effectiveInvoiceClientId
      ? clientCache.get(effectiveInvoiceClientId) || null
      : null;

    // Load users for earned rate lookup (entry.userId -> User.earnedRates)
    const entryUserIds = [...new Set(filteredEntries.map((e) => (e as ITimeEntry).userId))];
    const users = await User.find({ auth0Id: { $in: entryUserIds } }).lean();
    const userMap = new Map(users.map((u) => [u.auth0Id, u]));

    // Group entries by task type (with earned amount tracking)
    const lineItems = new Map<
      string,
      {
        taskTypeName: string;
        taskTypeColor: string;
        baseRate: number;
        discount: number;
        effectiveRate: number;
        hours: number;
        amount: number;
        earnedAmount: number;
        descriptions: string[];
      }
    >();

    // Per-entry cost breakdown for detailed view
    const costBreakdown: Array<{
      userName: string;
      taskTypeName: string;
      hours: number;
      billed: number;
      earned: number;
      earnedRate: number;
      margin: number;
    }> = [];

    for (const entry of filteredEntries) {
      const taskType = entry.taskTypeId as unknown as ITaskType;
      if (!taskType) continue;

      // Resolve the client for THIS entry (each entry may belong to a different client)
      const project = entry.projectId as unknown as IProject & {
        _id: { toString(): string };
        title?: string;
        clientId: { _id: string };
        taskRates?: Map<string, number> | Record<string, number>;
      };
      const entryClientId = project?.clientId?._id?.toString();
      const entryClient = entryClientId ? clientCache.get(entryClientId) || null : null;
      const projectId = project?._id?.toString() || 'unknown';

      const taskTypeKey = taskType._id.toString();
      const resolved = resolveBillableRate(taskType, entryClient, project);
      const { baseRate, discount: clampedDiscount, effectiveRate } = resolved;
      const hours = (entry as ITimeEntry).duration / 3600;
      const amount = hours * effectiveRate;

      const entryUser = userMap.get((entry as ITimeEntry).userId);
      const earnedRate = entryUser?.earnedRates?.[taskTypeKey] ?? 0;
      const earnedAmount = hours * (typeof earnedRate === 'number' ? earnedRate : 0);
      const margin = amount - earnedAmount;

      costBreakdown.push({
        userName: entryUser?.name ?? 'Unknown',
        taskTypeName: taskType.name,
        hours,
        billed: amount,
        earned: earnedAmount,
        earnedRate: typeof earnedRate === 'number' ? earnedRate : 0,
        margin,
      });

      // Group by task type (+ client when multi-client). When a project override
      // is in play, also split by project so different absolute rates do not merge.
      const hasProjectOverride = resolved.source === 'PROJECT_OVERRIDE';
      const groupKey = singleClientId
        ? hasProjectOverride
          ? `${taskTypeKey}:p:${projectId}`
          : taskTypeKey
        : hasProjectOverride
          ? `${taskTypeKey}:${entryClientId || 'unknown'}:p:${projectId}`
          : `${taskTypeKey}:${entryClientId || 'unknown'}`;

      const lineName =
        hasProjectOverride && project?.title
          ? `${taskType.name} (${project.title})`
          : taskType.name;

      if (!lineItems.has(groupKey)) {
        lineItems.set(groupKey, {
          taskTypeName: lineName,
          taskTypeColor: taskType.color,
          baseRate,
          discount: clampedDiscount,
          effectiveRate,
          hours: 0,
          amount: 0,
          earnedAmount: 0,
          descriptions: [],
        });
      }

      const item = lineItems.get(groupKey)!;
      item.hours += hours;
      item.amount += amount;
      item.earnedAmount += earnedAmount;
      if ((entry as ITimeEntry).description) {
        item.descriptions.push((entry as ITimeEntry).description!);
      }
    }

    // Round values
    const items = Array.from(lineItems.values()).map((item) => ({
      ...item,
      hours: Math.round(item.hours * 100) / 100,
      amount: Math.round(item.amount * 100) / 100,
      earnedAmount: Math.round(item.earnedAmount * 100) / 100,
      isFixedCost: false,
    }));

    // Query fixed-cost line items for the same filters
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lineItemQuery: any = {
      userId: workspaceOwnerId,
    };
    if (!unboundedDates) {
      lineItemQuery.date = {
        $gte: parseDateStart(startDate),
        $lte: parseDateEnd(endDate),
      };
    }
    if (hasClientFilter) lineItemQuery.clientId = { $in: requestedClientIds };

    // Filter by selected projects: include line items assigned to one of
    // the selected projects OR line items with no project (client-level charges)
    if (requestedIds.length > 0 || requestedBillingModes.length > 0 || hasClientFilter) {
      lineItemQuery.$or = [
        { projectId: { $in: effectiveProjectIds } },
        { projectId: { $exists: false } },
        { projectId: null },
      ];
    }

    const fixedCostItems = await LineItem.find(lineItemQuery)
      .populate('projectId', 'title clientId')
      .sort({ date: -1 });

    // Scope ad-hoc line items: fixed-price selection always uses that project's client;
    // otherwise multi-client "All" mode uses clients seen in time entries
    let filteredFixedItems = fixedCostItems;
    if ((isFixedPriceInvoice || isRetainerReport) && selectedProjectDocs.length > 0) {
      const cid = selectedProjectDocs[0].clientId.toString();
      filteredFixedItems = fixedCostItems.filter(
        (fi) => fi.clientId.toString() === cid
      );
    } else if (!hasClientFilter && filteredEntries.length > 0) {
      const entryClientIds = new Set<string>();
      for (const entry of filteredEntries) {
        const project = entry.projectId as unknown as IProject & { clientId: { _id: string } };
        const cId = project?.clientId?._id?.toString();
        if (cId) entryClientIds.add(cId);
      }
      filteredFixedItems = fixedCostItems.filter((fi) =>
        entryClientIds.has(fi.clientId.toString())
      );
    }

    const fixedItems = filteredFixedItems.map((fi) => ({
      taskTypeName: fi.category || 'Fixed Cost',
      taskTypeColor: '#6B7280',
      baseRate: 0,
      discount: 0,
      effectiveRate: 0,
      hours: 0,
      amount: Math.round(fi.amount * 100) / 100,
      earnedAmount: 0,
      descriptions: [fi.description],
      isFixedCost: true,
    }));

    const tmEarnedUnrounded = Array.from(lineItems.values()).reduce(
      (s, item) => s + item.earnedAmount,
      0
    );
    const tmHoursUnrounded = Array.from(lineItems.values()).reduce(
      (s, item) => s + item.hours,
      0
    );

    let allItems = [...items, ...fixedItems];
    let invoiceKind: 'HOURLY' | 'FIXED_PRICE' | 'RETAINER_REPORT' | 'MIXED' = 'HOURLY';

    let total = Math.round(
      allItems.reduce((sum, item) => sum + item.amount, 0) * 100
    ) / 100;

    let totalHours = Math.round(tmHoursUnrounded * 100) / 100;

    let totalEarned = Math.round(tmEarnedUnrounded * 100) / 100;

    let totalMargin = Math.round((total - totalEarned) * 100) / 100;

    if (isFixedPriceInvoice && selectedProjectDocs.length > 0) {
      invoiceKind = 'FIXED_PRICE';
      const projectFeeLines = selectedProjectDocs.map((p) => {
        const amt = Math.round(Number(p.agreedAmount) * 100) / 100;
        const label = (p.fixedPriceInvoiceLabel?.trim() || p.title) as string;
        return {
          taskTypeName: label,
          taskTypeColor: '#0d9488',
          baseRate: 0,
          discount: 0,
          effectiveRate: 0,
          hours: 0,
          amount: amt,
          earnedAmount: 0,
          descriptions: [
            `Agreed project fee (${String(startDate).slice(0, 10)} – ${String(endDate).slice(0, 10)})`,
          ],
          isFixedCost: false,
          isAgreedProjectFee: true,
        };
      });
      allItems = [...projectFeeLines, ...fixedItems];
      const feesTotal = projectFeeLines.reduce((s, x) => s + x.amount, 0);
      const fixedSum = fixedItems.reduce((s, x) => s + x.amount, 0);
      total = Math.round((feesTotal + fixedSum) * 100) / 100;
      totalHours = Math.round(tmHoursUnrounded * 100) / 100;
      totalEarned = Math.round(tmEarnedUnrounded * 100) / 100;
      totalMargin = Math.round((total - totalEarned) * 100) / 100;
    }

    let retainerSummary:
      | {
          projects: Array<{
            projectId: string;
            title: string;
            poolHours: number;
            adjustmentHours: number;
            consumedHoursAllTime: number;
            remainingHours: number;
            consumedHoursThroughEnd: number;
            remainingHoursAsOfEnd: number;
            remainingHoursLive: number;
          }>;
        }
      | undefined;

    if (isRetainerReport && selectedProjectDocs.length > 0) {
      invoiceKind = 'RETAINER_REPORT';

      const periodEnd = unboundedDates ? new Date() : parseDateEnd(endDate);

      const consumptionEntries = await TimeEntry.find({
        projectId: { $in: requestedIds },
        isRunning: false,
      })
        .select('duration projectId startTime')
        .lean();

      const throughEndByProject = new Map<string, number>();
      const liveByProject = new Map<string, number>();
      for (const e of consumptionEntries) {
        const pid = e.projectId.toString();
        const h = (e.duration || 0) / 3600;
        liveByProject.set(pid, (liveByProject.get(pid) || 0) + h);
        if (new Date(e.startTime) <= periodEnd) {
          throughEndByProject.set(pid, (throughEndByProject.get(pid) || 0) + h);
        }
      }

      const roundHours = (n: number) => Math.round(n * 100) / 100;

      retainerSummary = {
        projects: selectedProjectDocs.map((p) => {
          const pid = (p._id as { toString(): string }).toString();
          const consumedThroughEnd = roundHours(throughEndByProject.get(pid) || 0);
          const consumedLive = roundHours(liveByProject.get(pid) || 0);
          const adj = Number(p.retainerHoursAdjustment ?? 0);
          const pool = Number(p.retainerHoursTotal) + adj;
          const remainingAsOfEnd = roundHours(pool - consumedThroughEnd);
          const remainingLive = roundHours(pool - consumedLive);
          return {
            projectId: pid,
            title: p.title,
            poolHours: Number(p.retainerHoursTotal),
            adjustmentHours: adj,
            consumedHoursThroughEnd: consumedThroughEnd,
            remainingHoursAsOfEnd: remainingAsOfEnd,
            consumedHoursAllTime: consumedLive,
            remainingHoursLive: remainingLive,
            remainingHours: remainingAsOfEnd,
          };
        }),
      };

      const basePeriodItems =
        items.length > 0
          ? items
          : [
              {
                taskTypeName: 'Activity in period',
                taskTypeColor: '#9ca3af',
                baseRate: 0,
                discount: 0,
                effectiveRate: 0,
                hours: 0,
                amount: 0,
                earnedAmount: 0,
                descriptions: ['No time entries in this date range'],
                isFixedCost: false,
              },
            ];

      const retainerPeriodLines = basePeriodItems.map((item) => ({
        ...item,
        amount: 0,
        baseRate: 0,
        discount: 0,
        effectiveRate: 0,
        earnedAmount: 0,
        isRetainerUtilizationRow: true,
      }));

      allItems = [...retainerPeriodLines, ...fixedItems];
      const fixedSum = fixedItems.reduce((s, x) => s + x.amount, 0);
      total = Math.round(fixedSum * 100) / 100;
      totalHours = Math.round(tmHoursUnrounded * 100) / 100;
      totalEarned = Math.round(tmEarnedUnrounded * 100) / 100;
      totalMargin = Math.round((total - totalEarned) * 100) / 100;
    }

    let retainerFeeInvoice:
      | {
          items: Array<{
            taskTypeName: string;
            taskTypeColor: string;
            baseRate: number;
            discount: number;
            effectiveRate: number;
            hours: number;
            amount: number;
            earnedAmount: number;
            descriptions: string[];
            isFixedCost: boolean;
            isAgreedProjectFee?: boolean;
            isRetainerMonthlyFee?: boolean;
          }>;
          total: number;
          totalHours: number;
          totalEarned: number;
          totalMargin: number;
        }
      | undefined;

    if (isRetainerReport && selectedProjectDocs.length > 0 && !mixedBillingModes) {
      const feeProjects = selectedProjectDocs.filter(
        (p) =>
          p.retainerMonthlyFee !== undefined &&
          p.retainerMonthlyFee !== null &&
          !Number.isNaN(Number(p.retainerMonthlyFee)) &&
          Number(p.retainerMonthlyFee) > 0
      );
      if (feeProjects.length > 0) {
        const feeLines = feeProjects.map((p) => {
          const amt = Math.round(Number(p.retainerMonthlyFee) * 100) / 100;
          const label = (p.retainerFeeInvoiceLabel?.trim() || p.title) as string;
          const rangeLabel = unboundedDates
            ? 'Monthly retainer fee'
            : `Monthly retainer fee (${String(startDate).slice(0, 10)} – ${String(endDate).slice(0, 10)})`;
          return {
            taskTypeName: label,
            taskTypeColor: '#7c3aed',
            baseRate: 0,
            discount: 0,
            effectiveRate: 0,
            hours: 0,
            amount: amt,
            earnedAmount: 0,
            descriptions: [rangeLabel],
            isFixedCost: false,
            isAgreedProjectFee: true,
            isRetainerMonthlyFee: true,
          };
        });
        const feesTotal = feeLines.reduce((s, x) => s + x.amount, 0);
        retainerFeeInvoice = {
          items: feeLines,
          total: Math.round(feesTotal * 100) / 100,
          totalHours: 0,
          totalEarned: 0,
          totalMargin: Math.round(feesTotal * 100) / 100,
        };
      }
    }

    if (mixedBillingModes) {
      invoiceKind = 'MIXED';
      allItems = [];
      retainerSummary = undefined;
      retainerFeeInvoice = undefined;
    }

    const projectsByMode = {
      HOURLY: selectedProjectDocs
        .filter((p) => (p.billingMode ?? 'HOURLY') === 'HOURLY')
        .map((p) => ({
          projectId: (p._id as { toString(): string }).toString(),
          title: p.title,
        })),
      FIXED_PRICE: selectedProjectDocs
        .filter((p) => p.billingMode === 'FIXED_PRICE')
        .map((p) => ({
          projectId: (p._id as { toString(): string }).toString(),
          title: p.title,
        })),
      HOUR_RETAINER: selectedProjectDocs
        .filter((p) => p.billingMode === 'HOUR_RETAINER')
        .map((p) => ({
          projectId: (p._id as { toString(): string }).toString(),
          title: p.title,
        })),
    };

    const compatibleOutputs = mixedBillingModes
      ? (['csv', 'data_report'] as string[])
      : invoiceKind === 'RETAINER_REPORT'
        ? retainerFeeInvoice
          ? ['csv', 'print', 'retainer_report', 'invoice', 'data_report']
          : ['csv', 'print', 'retainer_report', 'data_report']
        : ['csv', 'print', 'invoice', 'data_report'];
    if (requestedMemberIds.length === 1 && !unboundedDates) {
      compatibleOutputs.push('pay_stub');
    }

    const roundedBreakdown = costBreakdown.map((r) => ({
      ...r,
      hours: Math.round(r.hours * 100) / 100,
      billed: Math.round(r.billed * 100) / 100,
      earned: Math.round(r.earned * 100) / 100,
      margin: Math.round(r.margin * 100) / 100,
    }));

    // Company info from workspace owner's site config (for invoices)
    const siteConfig = await SiteConfig.findOne({ userId: workspaceOwnerId })
      .select('companyName companyAddress companyPhone companyEmail')
      .lean();
    const companyInfo = siteConfig
      ? {
          name: siteConfig.companyName,
          address: siteConfig.companyAddress,
          phone: siteConfig.companyPhone,
          email: siteConfig.companyEmail,
        }
      : undefined;

    // Serialize client with full fields (address, businessEntity, paymentPreference) for invoice
    const clientForInvoice = invoiceClient
      ? {
          _id: invoiceClient._id.toString(),
          name: invoiceClient.name,
          company: invoiceClient.company,
          email: invoiceClient.email,
          businessEntity: (invoiceClient as IClient & { businessEntity?: string }).businessEntity,
          address: (invoiceClient as IClient & { address?: string }).address,
          paymentPreference: (invoiceClient as IClient & { paymentPreference?: string }).paymentPreference || 'MAILED',
        }
      : undefined;

    res.json({
      client: clientForInvoice || undefined,
      companyInfo: companyInfo?.name || companyInfo?.address || companyInfo?.phone || companyInfo?.email ? companyInfo : undefined,
      items: allItems,
      total,
      totalHours,
      totalEarned,
      totalMargin,
      costBreakdown: roundedBreakdown,
      entryCount: filteredEntries.length,
      lineItemCount: mixedBillingModes ? 0 : fixedItems.length,
      dateRange: {
        start: unboundedDates ? '' : String(startDate),
        end: unboundedDates ? '' : String(endDate),
      },
      invoiceKind,
      retainerSummary,
      retainerFeeInvoice,
      mixedBillingModes,
      projectsByMode,
      compatibleOutputs,
    });
  })
);

// GET /api/reports/unfiled-retainer-hours — retainer hours not covered by a saved utilization report
router.get(
  '/unfiled-retainer-hours',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = await getWorkspaceOwnerId(req);
    if (!workspaceOwnerId) throw createError('Workspace access required', 403);

    const retainerProjects = await Project.find({
      userId: workspaceOwnerId,
      billingMode: 'HOUR_RETAINER',
    })
      .populate('clientId', 'name company')
      .lean();

    if (retainerProjects.length === 0) {
      res.json([]);
      return;
    }

    const projectIds = retainerProjects.map((p) => p._id);
    const [entries, reports] = await Promise.all([
      TimeEntry.find({
        projectId: { $in: projectIds },
        isRunning: false,
      })
        .select('projectId startTime duration')
        .lean(),
      Invoice.find({
        userId: workspaceOwnerId,
        documentKind: 'RETAINER_REPORT',
        projectIds: { $in: projectIds },
      })
        .select('projectIds dateRange')
        .lean(),
    ]);

    const reportsByProject = new Map<string, Array<{ start: Date; end: Date }>>();
    for (const report of reports) {
      const start = new Date(report.dateRange.start);
      const end = new Date(report.dateRange.end);
      for (const pid of report.projectIds || []) {
        const key = pid.toString();
        const list = reportsByProject.get(key) || [];
        list.push({ start, end });
        reportsByProject.set(key, list);
      }
    }

    const rows = retainerProjects
      .map((project) => {
        const pid = project._id.toString();
        const ranges = reportsByProject.get(pid) || [];
        let unfiledSeconds = 0;
        let unfiledEntryCount = 0;
        for (const entry of entries) {
          if (entry.projectId.toString() !== pid) continue;
          const t = new Date(entry.startTime).getTime();
          const filed = ranges.some((r) => t >= r.start.getTime() && t <= r.end.getTime());
          if (!filed) {
            unfiledSeconds += entry.duration || 0;
            unfiledEntryCount += 1;
          }
        }
        const populated =
          project.clientId && typeof project.clientId === 'object'
            ? (project.clientId as { name?: string; company?: string })
            : undefined;
        return {
          projectId: pid,
          title: project.title,
          clientName: clientPrimaryName(populated),
          unfiledHours: Math.round((unfiledSeconds / 3600) * 100) / 100,
          unfiledEntryCount,
        };
      })
      .filter((row) => row.unfiledHours > 0);

    res.json(rows);
  })
);

// GET /api/reports/summary - Get summary stats (all workspace entries)
router.get(
  '/summary',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const workspaceOwnerId = await getWorkspaceOwnerId(req);
    if (!workspaceOwnerId) throw createError('Workspace access required', 403);

    const { startDate, endDate } = req.query;

    const projectIds = await Project.find({ userId: workspaceOwnerId }).distinct('_id');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query: any = {
      projectId: { $in: projectIds },
      isRunning: false,
    };

    if (startDate || endDate) {
      query.startTime = {};
      if (startDate) {
        query.startTime.$gte = parseDateStart(startDate as string);
      }
      if (endDate) {
        query.startTime.$lte = parseDateEnd(endDate as string);
      }
    }

    const entries = await TimeEntry.find(query).lean();

    const totalSeconds = entries.reduce((sum, e) => sum + (e.duration || 0), 0);
    const totalHours = Math.round((totalSeconds / 3600) * 100) / 100;

    res.json({
      totalEntries: entries.length,
      totalHours,
      totalSeconds,
    });
  })
);

export default router;
