import mongoose from 'mongoose';
import {
  Client,
  Invoice,
  LineItem,
  Project,
  ProjectTask,
  TaskType,
  TimeEntry,
  User,
} from '../models';
import type { IClient } from '../models/Client';
import type { ITaskType } from '../models/TaskType';
import { payableDocumentKindMatch } from '../utils/invoiceKinds';
import { resolveBillableRate } from '../utils/calculations';

export type InsightBucket =
  | 'never_invoiced'
  | 'left_off_invoice'
  | 'agreed_fee'
  | 'on_open_invoice'
  | 'link_lost';

export type InsightModule = 'unbilled' | 'rates' | 'open';

export type InsightPresentation = 'figure' | 'comparison' | 'list';

export type InsightPeriodPreset = 'year' | 'all' | 'custom';

/** Empty lists mean the whole workspace. A project list limits rows to those jobs. */
export interface InsightScope {
  clientIds: string[];
  projectIds: string[];
}

export type InsightUnbilledBucketId = InsightBucket | 'headline';
export type InsightOpenBucketId = 'active' | 'paused' | 'tasks';

const HEADLINE_BUCKETS = new Set<InsightBucket>([
  'never_invoiced',
  'left_off_invoice',
  'agreed_fee',
]);

const BUCKET_LABELS: Record<InsightBucket, string> = {
  never_invoiced: 'Not invoiced',
  left_off_invoice: 'Left off an invoice',
  agreed_fee: 'Agreed fee not invoiced',
  on_open_invoice: 'On a draft or sent invoice',
  link_lost: 'Billed, link missing',
};

export interface InsightPeriod {
  start: string | null;
  end: string | null;
}

export interface InsightBucketSummary {
  id: InsightBucket;
  label: string;
  amount: number;
  hours: number;
  projectCount: number;
  entryCount: number;
  inHeadline: boolean;
}

export interface InsightRateSlice {
  list: number;
  billed: number;
  earned: number;
  hours: number;
}

export interface InsightSummary {
  period: InsightPeriod;
  unbilled: {
    headline: { amount: number; hours: number; projectCount: number; entryCount: number };
    buckets: InsightBucketSummary[];
    heldOut: { retainerHours: number; fixedPriceHours: number };
  };
  rates: {
    list: number;
    discount: number;
    billed: number;
    earned: number;
    margin: number;
    invoicedBilled: number;
    openBilled: number;
    hours: number;
    /** Charged dollars and catalog hours by bill type. Fees sit in billed; catalog hours sit in list. */
    mix: {
      hourly: InsightRateSlice;
      fixed: InsightRateSlice;
      retainer: InsightRateSlice;
      line: InsightRateSlice;
    };
  };
  openWork: {
    activeProjects: number;
    openTasks: number;
    pausedProjects: number;
  };
}

export interface InsightDetailRow {
  projectId: string | null;
  projectTitle: string;
  clientId: string;
  clientName: string;
  status: string | null;
  hours: number;
  list: number;
  discount: number;
  billed: number;
  earned: number;
  invoicedBilled: number;
  openBilled: number;
  bucket: InsightBucket | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  entryCount: number;
  openTaskCount: number;
  canRelink: boolean;
  /** Hourly, Fixed, Retainer, or Line item. Empty on unbilled and open-work rows. */
  billing: string | null;
}

export interface InsightDetail {
  module: InsightModule;
  bucket: string | null;
  rows: InsightDetailRow[];
}

interface DateRange {
  start: Date;
  end: Date;
}

interface PayableInvoice {
  id: string;
  number: string;
  status: 'DRAFT' | 'SENT' | 'PAID';
  clientId: string;
  projectIds: Set<string>;
  entryIds: Set<string>;
  lineItemIds: Set<string>;
  start: Date | null;
  end: Date | null;
  hasAgreedFee: boolean;
  /** Sum of agreed-fee lines (fixed price or retainer month). Utilization rows are omitted. */
  feeTotal: number;
}

type RateSource = 'hourly' | 'fixed' | 'retainer' | 'line';

interface MoneyItem {
  kind: 'entry' | 'line' | 'fee';
  bucket: InsightBucket | 'collected';
  projectId: string | null;
  projectTitle: string;
  projectStatus: string | null;
  clientId: string;
  clientName: string;
  seconds: number;
  list: number;
  billed: number;
  earned: number;
  hourly: boolean;
  /** Which bill type this row contributes to. Fees carry the charged amount and no catalog hours. */
  source: RateSource;
  invoice: { id: string; number: string; status: string } | null;
}

interface OpenProjectRow {
  projectId: string;
  projectTitle: string;
  clientId: string;
  clientName: string;
  status: string;
  openTaskCount: number;
}

interface InsightFacts {
  period: InsightPeriod;
  items: MoneyItem[];
  heldOut: { retainerSeconds: number; fixedPriceSeconds: number };
  openProjects: OpenProjectRow[];
}

function sid(value: unknown): string {
  if (value == null || value === '') return '';
  return String(value);
}

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function roundHours(seconds: number): number {
  return Math.round((seconds / 3600) * 100) / 100;
}

function clientLabel(company?: string, name?: string): string {
  const companyName = company?.trim();
  if (companyName) return companyName;
  return name?.trim() || 'Client';
}

function readEarned(rates: unknown, taskTypeId: string): number {
  if (!rates || typeof rates !== 'object') return 0;
  const mapLike = rates as { get?: (key: string) => unknown };
  const raw =
    typeof mapLike.get === 'function'
      ? mapLike.get(taskTypeId)
      : (rates as Record<string, unknown>)[taskTypeId];
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function inScope(
  clientId: string,
  projectId: string | null,
  scope?: InsightScope | null
): boolean {
  if (!scope) return true;
  if (scope.clientIds.length > 0 && !scope.clientIds.includes(clientId)) return false;
  if (scope.projectIds.length > 0 && (!projectId || !scope.projectIds.includes(projectId))) {
    return false;
  }
  return true;
}

function inRange(at: Date, range: DateRange | null): boolean {
  if (!range) return true;
  const time = at.getTime();
  return time >= range.start.getTime() && time <= range.end.getTime();
}

function overlapsRange(invoice: PayableInvoice, range: DateRange | null): boolean {
  if (!range) return true;
  if (!invoice.start || !invoice.end) return false;
  return invoice.start.getTime() <= range.end.getTime() && invoice.end.getTime() >= range.start.getTime();
}

function preferInvoice(list: PayableInvoice[]): PayableInvoice {
  const rank: Record<PayableInvoice['status'], number> = { PAID: 0, SENT: 1, DRAFT: 2 };
  return [...list].sort((a, b) => {
    const byStatus = rank[a.status] - rank[b.status];
    if (byStatus !== 0) return byStatus;
    return (b.end?.getTime() || 0) - (a.end?.getTime() || 0);
  })[0];
}

function bestCover(list: PayableInvoice[]): PayableInvoice {
  return [...list].sort((a, b) => {
    const spanA = (a.end?.getTime() || 0) - (a.start?.getTime() || 0);
    const spanB = (b.end?.getTime() || 0) - (b.start?.getTime() || 0);
    if (spanA !== spanB) return spanA - spanB;
    return (b.end?.getTime() || 0) - (a.end?.getTime() || 0);
  })[0];
}

function covers(invoice: PayableInvoice, at: Date): boolean {
  if (invoice.status !== 'SENT' && invoice.status !== 'PAID') return false;
  if (!invoice.start || !invoice.end) return false;
  const time = at.getTime();
  return invoice.start.getTime() <= time && time <= invoice.end.getTime();
}

function classifyRecord(
  recordId: string,
  at: Date,
  clientId: string,
  invoiceId: string,
  invoicesById: Map<string, PayableInvoice>,
  listedOn: Map<string, string[]>,
  invoicesByClient: Map<string, PayableInvoice[]>,
  listedSet: (invoice: PayableInvoice) => Set<string>
): { bucket: InsightBucket | 'collected'; invoice: PayableInvoice | null } {
  if (invoiceId) {
    const linked = invoicesById.get(invoiceId);
    if (linked) {
      if (linked.status === 'PAID') return { bucket: 'collected', invoice: linked };
      return { bucket: 'on_open_invoice', invoice: linked };
    }
  }

  const listings = (listedOn.get(recordId) || [])
    .map((id) => invoicesById.get(id))
    .filter((invoice): invoice is PayableInvoice => Boolean(invoice));
  const sentOrPaid = listings.filter(
    (invoice) => invoice.status === 'SENT' || invoice.status === 'PAID'
  );
  if (sentOrPaid.length > 0 && (!invoiceId || !invoicesById.has(invoiceId))) {
    return { bucket: 'link_lost', invoice: preferInvoice(sentOrPaid) };
  }

  const drafts = listings.filter((invoice) => invoice.status === 'DRAFT');
  if (drafts.length > 0) {
    return { bucket: 'on_open_invoice', invoice: preferInvoice(drafts) };
  }

  const covering = (invoicesByClient.get(clientId) || []).filter(
    (invoice) => covers(invoice, at) && !listedSet(invoice).has(recordId)
  );
  if (covering.length > 0) {
    return { bucket: 'left_off_invoice', invoice: bestCover(covering) };
  }

  return { bucket: 'never_invoiced', invoice: null };
}

function invoiceRef(invoice: PayableInvoice | null): MoneyItem['invoice'] {
  if (!invoice) return null;
  return { id: invoice.id, number: invoice.number, status: invoice.status };
}

function countsAsInvoiced(item: MoneyItem): boolean {
  if (item.bucket === 'collected' || item.bucket === 'link_lost') return true;
  return item.bucket === 'on_open_invoice' && item.invoice?.status === 'SENT';
}

function emptyRateSlice(): InsightRateSlice {
  return { list: 0, billed: 0, earned: 0, hours: 0 };
}

function roundRateSlice(slice: InsightRateSlice): InsightRateSlice {
  return {
    list: roundMoney(slice.list),
    billed: roundMoney(slice.billed),
    earned: roundMoney(slice.earned),
    hours: roundMoney(slice.hours),
  };
}

function billingLabel(sources: Set<RateSource>): string {
  if (sources.has('retainer')) return 'Retainer';
  if (sources.has('fixed')) return 'Fixed';
  if (sources.has('line') && !sources.has('hourly')) return 'Line item';
  return 'Hourly';
}

function emptyBucket(id: InsightBucket): InsightBucketSummary {
  return {
    id,
    label: BUCKET_LABELS[id],
    amount: 0,
    hours: 0,
    projectCount: 0,
    entryCount: 0,
    inHeadline: HEADLINE_BUCKETS.has(id),
  };
}

export async function loadInsightFacts(
  workspaceOwnerId: string,
  range: DateRange | null,
  scope: InsightScope | null = null
): Promise<InsightFacts> {
  const [clients, projects, invoices, taskTypes, users, openTasks] = await Promise.all([
    Client.find({ userId: workspaceOwnerId })
      .select('name company isInternal excludeFromInsights taskDiscounts')
      .lean(),
    Project.find({ userId: workspaceOwnerId })
      .select(
        'title clientId status billingMode agreedAmount retainerMonthlyFee excludeFromInsights taskRates createdAt'
      )
      .lean(),
    Invoice.find({ userId: workspaceOwnerId, ...payableDocumentKindMatch })
      .select('invoiceNumber status clientId projectIds timeEntryIds lineItemIds dateRange items')
      .lean(),
    TaskType.find({ userId: workspaceOwnerId }).select('name rate isInternal').lean(),
    User.find({
      $or: [{ auth0Id: workspaceOwnerId }, { workspaceOwnerId }],
    })
      .select('auth0Id earnedRates')
      .lean(),
    ProjectTask.find({
      userId: workspaceOwnerId,
      status: { $in: ['TODO', 'IN_PROGRESS'] },
    })
      .select('projectId')
      .lean(),
  ]);

  const clientById = new Map(clients.map((client) => [sid(client._id), client]));
  const projectById = new Map(projects.map((project) => [sid(project._id), project]));
  const taskById = new Map(taskTypes.map((task) => [sid(task._id), task]));
  const earnedByUser = new Map(users.map((user) => [user.auth0Id, user.earnedRates]));

  const excludedProject = (projectId: string): boolean => {
    const project = projectById.get(projectId);
    if (!project) return true;
    if (project.excludeFromInsights === true) return true;
    const client = clientById.get(sid(project.clientId));
    if (!client) return true;
    if (client.isInternal === true || client.excludeFromInsights === true) return true;
    return false;
  };

  const payable: PayableInvoice[] = invoices.map((invoice) => {
    const lines = (invoice.items || []) as Array<{
      isAgreedProjectFee?: boolean;
      isRetainerUtilizationRow?: boolean;
      amount?: number;
    }>;
    const feeTotal = lines.reduce((sum, item) => {
      if (item.isAgreedProjectFee !== true || item.isRetainerUtilizationRow === true) return sum;
      return sum + (item.amount || 0);
    }, 0);
    return {
      id: sid(invoice._id),
      number: invoice.invoiceNumber,
      status: invoice.status as PayableInvoice['status'],
      clientId: sid(invoice.clientId),
      projectIds: new Set((invoice.projectIds || []).map((id) => sid(id))),
      entryIds: new Set((invoice.timeEntryIds || []).map((id) => sid(id))),
      lineItemIds: new Set((invoice.lineItemIds || []).map((id) => sid(id))),
      start: asDate(invoice.dateRange?.start),
      end: asDate(invoice.dateRange?.end),
      hasAgreedFee: feeTotal > 0,
      feeTotal,
    };
  });

  const invoicesById = new Map(payable.map((invoice) => [invoice.id, invoice]));
  const invoicesByClient = new Map<string, PayableInvoice[]>();
  const entryListedOn = new Map<string, string[]>();
  const lineListedOn = new Map<string, string[]>();
  for (const invoice of payable) {
    const clientList = invoicesByClient.get(invoice.clientId) || [];
    clientList.push(invoice);
    invoicesByClient.set(invoice.clientId, clientList);
    for (const entryId of invoice.entryIds) {
      const list = entryListedOn.get(entryId) || [];
      list.push(invoice.id);
      entryListedOn.set(entryId, list);
    }
    for (const lineId of invoice.lineItemIds) {
      const list = lineListedOn.get(lineId) || [];
      list.push(invoice.id);
      lineListedOn.set(lineId, list);
    }
  }

  const entryFilter: Record<string, unknown> = {
    projectId: { $in: projects.map((project) => project._id) },
    isRunning: false,
  };
  if (range) {
    entryFilter.startTime = { $gte: range.start, $lte: range.end };
  }

  const lineFilter: Record<string, unknown> = { userId: workspaceOwnerId };
  if (range) {
    lineFilter.date = { $gte: range.start, $lte: range.end };
  }

  const [entries, lineItems] = await Promise.all([
    TimeEntry.find(entryFilter)
      .select('userId projectId taskTypeId invoiceId startTime duration')
      .lean(),
    LineItem.find(lineFilter).select('clientId projectId invoiceId description amount date').lean(),
  ]);

  const projectsWithActivity = new Set(entries.map((entry) => sid(entry.projectId)));
  const items: MoneyItem[] = [];
  let retainerSeconds = 0;
  let fixedPriceSeconds = 0;

  const feeBasis = (project: {
    billingMode?: string;
    agreedAmount?: number;
    retainerMonthlyFee?: number;
  }): number => {
    const mode = project.billingMode || 'HOURLY';
    if (mode === 'FIXED_PRICE') return project.agreedAmount || 0;
    if (mode === 'HOUR_RETAINER') return project.retainerMonthlyFee || 0;
    return 0;
  };

  const feeShare = (invoice: PayableInvoice, projectId: string): number => {
    if (invoice.feeTotal <= 0) return 0;
    const participants = [...invoice.projectIds]
      .map((id) => projectById.get(id))
      .filter((project): project is NonNullable<typeof project> => Boolean(project));
    const basisSum = participants.reduce((sum, project) => sum + feeBasis(project), 0);
    const project = projectById.get(projectId);
    if (!project) return 0;
    const basis = feeBasis(project);
    if (basisSum > 0) return invoice.feeTotal * (basis / basisSum);
    return invoice.projectIds.size === 1 ? invoice.feeTotal : 0;
  };

  for (const entry of entries) {
    const projectId = sid(entry.projectId);
    if (excludedProject(projectId)) continue;
    const project = projectById.get(projectId);
    const client = project ? clientById.get(sid(project.clientId)) : undefined;
    const task = taskById.get(sid(entry.taskTypeId));
    if (!project || !client || !task || task.isInternal === true) continue;
    if (!inScope(sid(project.clientId), projectId, scope)) continue;

    const mode = project.billingMode || 'HOURLY';
    const seconds = entry.duration || 0;
    if (mode === 'HOUR_RETAINER' || mode === 'FIXED_PRICE') {
      if (mode === 'HOUR_RETAINER') retainerSeconds += seconds;
      else fixedPriceSeconds += seconds;
      const effortHours = seconds / 3600;
      items.push({
        kind: 'entry',
        bucket: 'collected',
        projectId,
        projectTitle: project.title,
        projectStatus: project.status,
        clientId: sid(project.clientId),
        clientName: clientLabel(client.company, client.name),
        seconds,
        list: effortHours * (task.rate || 0),
        billed: 0,
        earned: effortHours * readEarned(earnedByUser.get(entry.userId), sid(entry.taskTypeId)),
        hourly: false,
        source: mode === 'HOUR_RETAINER' ? 'retainer' : 'fixed',
        invoice: null,
      });
      continue;
    }

    const started = asDate(entry.startTime) || new Date(0);
    const resolved = resolveBillableRate(
      task as unknown as ITaskType,
      client as unknown as IClient,
      project
    );
    const hours = seconds / 3600;
    const list = hours * (task.rate || 0);
    const billed = hours * resolved.effectiveRate;
    const earned = hours * readEarned(earnedByUser.get(entry.userId), sid(entry.taskTypeId));
    const classified = classifyRecord(
      sid(entry._id),
      started,
      sid(project.clientId),
      sid(entry.invoiceId),
      invoicesById,
      entryListedOn,
      invoicesByClient,
      (invoice) => invoice.entryIds
    );

    items.push({
      kind: 'entry',
      bucket: classified.bucket,
      projectId,
      projectTitle: project.title,
      projectStatus: project.status,
      clientId: sid(project.clientId),
      clientName: clientLabel(client.company, client.name),
      seconds,
      list,
      billed,
      earned,
      hourly: true,
      source: 'hourly',
      invoice: invoiceRef(classified.invoice),
    });
  }

  for (const line of lineItems) {
    const clientId = sid(line.clientId);
    const client = clientById.get(clientId);
    if (!client || client.isInternal === true || client.excludeFromInsights === true) continue;
    const projectId = sid(line.projectId);
    if (projectId && excludedProject(projectId)) continue;
    if (!inScope(clientId, projectId || null, scope)) continue;
    const project = projectId ? projectById.get(projectId) : undefined;
    const dated = asDate(line.date) || new Date(0);
    const classified = classifyRecord(
      sid(line._id),
      dated,
      clientId,
      sid(line.invoiceId),
      invoicesById,
      lineListedOn,
      invoicesByClient,
      (invoice) => invoice.lineItemIds
    );
    const amount = line.amount || 0;
    items.push({
      kind: 'line',
      bucket: classified.bucket,
      projectId: projectId || null,
      projectTitle: project?.title || line.description || 'Line item',
      projectStatus: project?.status || null,
      clientId,
      clientName: clientLabel(client.company, client.name),
      seconds: 0,
      list: amount,
      billed: amount,
      earned: 0,
      hourly: false,
      source: 'line',
      invoice: invoiceRef(classified.invoice),
    });
  }

  for (const project of projects) {
    const projectId = sid(project._id);
    if ((project.billingMode || 'HOURLY') !== 'FIXED_PRICE') continue;
    if (excludedProject(projectId)) continue;
    if (!inScope(sid(project.clientId), projectId, scope)) continue;
    const agreed = project.agreedAmount || 0;
    if (agreed <= 0) continue;
    const client = clientById.get(sid(project.clientId));
    if (!client) continue;
    const created = asDate(project.createdAt);
    const inPeriod =
      !range ||
      projectsWithActivity.has(projectId) ||
      (created != null && inRange(created, range));
    const related = payable.filter(
      (invoice) => invoice.projectIds.has(projectId) && invoice.hasAgreedFee
    );
    for (const invoice of related) {
      if (invoice.status !== 'PAID' || !overlapsRange(invoice, range)) continue;
      const share = feeShare(invoice, projectId);
      if (share <= 0) continue;
      items.push({
        kind: 'fee',
        bucket: 'collected',
        projectId,
        projectTitle: project.title,
        projectStatus: project.status,
        clientId: sid(project.clientId),
        clientName: clientLabel(client.company, client.name),
        seconds: 0,
        list: 0,
        billed: share,
        earned: 0,
        hourly: false,
        source: 'fixed',
        invoice: invoiceRef(invoice),
      });
    }
    if (related.some((invoice) => invoice.status === 'PAID') || !inPeriod) continue;
    const sent = related.find((invoice) => invoice.status === 'SENT');
    const draft = related.find((invoice) => invoice.status === 'DRAFT');
    const invoice = sent || draft || null;
    items.push({
      kind: 'fee',
      bucket: invoice ? 'on_open_invoice' : 'agreed_fee',
      projectId,
      projectTitle: project.title,
      projectStatus: project.status,
      clientId: sid(project.clientId),
      clientName: clientLabel(client.company, client.name),
      seconds: 0,
      list: 0,
      billed: agreed,
      earned: 0,
      hourly: false,
      source: 'fixed',
      invoice: invoiceRef(invoice),
    });
  }

  for (const invoice of payable) {
    if (invoice.feeTotal <= 0 || !overlapsRange(invoice, range)) continue;
    for (const projectId of invoice.projectIds) {
      if (excludedProject(projectId)) continue;
      const project = projectById.get(projectId);
      if (!project || (project.billingMode || 'HOURLY') !== 'HOUR_RETAINER') continue;
      if (!inScope(sid(project.clientId), projectId, scope)) continue;
      const client = clientById.get(sid(project.clientId));
      if (!client) continue;
      const share = feeShare(invoice, projectId);
      if (share <= 0) continue;
      items.push({
        kind: 'fee',
        bucket: invoice.status === 'PAID' ? 'collected' : 'on_open_invoice',
        projectId,
        projectTitle: project.title,
        projectStatus: project.status,
        clientId: sid(project.clientId),
        clientName: clientLabel(client.company, client.name),
        seconds: 0,
        list: 0,
        billed: share,
        earned: 0,
        hourly: false,
        source: 'retainer',
        invoice: invoiceRef(invoice),
      });
    }
  }

  const openTaskCountByProject = new Map<string, number>();
  for (const task of openTasks) {
    const projectId = sid(task.projectId);
    openTaskCountByProject.set(projectId, (openTaskCountByProject.get(projectId) || 0) + 1);
  }

  const openProjects: OpenProjectRow[] = [];
  for (const project of projects) {
    const projectId = sid(project._id);
    if (excludedProject(projectId)) continue;
    const client = clientById.get(sid(project.clientId));
    if (!client) continue;
    if (!inScope(sid(project.clientId), projectId, scope)) continue;
    openProjects.push({
      projectId,
      projectTitle: project.title,
      clientId: sid(project.clientId),
      clientName: clientLabel(client.company, client.name),
      status: project.status,
      openTaskCount: openTaskCountByProject.get(projectId) || 0,
    });
  }

  return {
    period: {
      start: range ? range.start.toISOString() : null,
      end: range ? range.end.toISOString() : null,
    },
    items,
    heldOut: { retainerSeconds, fixedPriceSeconds },
    openProjects,
  };
}

function projectKey(item: MoneyItem): string {
  return item.projectId || `line:${item.clientId}:${item.projectTitle}`;
}

export function summarizeInsights(facts: InsightFacts): InsightSummary {
  const bucketOrder: InsightBucket[] = [
    'never_invoiced',
    'left_off_invoice',
    'agreed_fee',
    'on_open_invoice',
    'link_lost',
  ];
  const buckets = new Map(bucketOrder.map((id) => [id, emptyBucket(id)]));
  const bucketProjects = new Map<InsightBucket, Set<string>>(
    bucketOrder.map((id) => [id, new Set<string>()])
  );
  const headlineProjects = new Set<string>();
  let headlineAmount = 0;
  let headlineSeconds = 0;
  let headlineEntries = 0;

  let list = 0;
  let billed = 0;
  let earned = 0;
  let invoicedBilled = 0;
  let openBilled = 0;
  let rateSeconds = 0;
  const mix: InsightSummary['rates']['mix'] = {
    hourly: emptyRateSlice(),
    fixed: emptyRateSlice(),
    retainer: emptyRateSlice(),
    line: emptyRateSlice(),
  };

  for (const item of facts.items) {
    list += item.list;
    billed += item.billed;
    earned += item.earned;
    rateSeconds += item.seconds;
    if (countsAsInvoiced(item)) invoicedBilled += item.billed;
    else openBilled += item.billed;
    const slice = mix[item.source];
    slice.list += item.list;
    slice.billed += item.billed;
    slice.earned += item.earned;
    slice.hours += item.seconds / 3600;

    if (item.bucket === 'collected') continue;
    const bucket = buckets.get(item.bucket);
    if (!bucket) continue;
    bucket.amount += item.billed;
    bucket.hours += item.seconds / 3600;
    if (item.kind !== 'fee') bucket.entryCount += 1;
    bucketProjects.get(item.bucket)?.add(projectKey(item));
    if (HEADLINE_BUCKETS.has(item.bucket)) {
      headlineAmount += item.billed;
      headlineSeconds += item.seconds;
      if (item.kind !== 'fee') headlineEntries += 1;
      headlineProjects.add(projectKey(item));
    }
  }

  for (const [id, projects] of bucketProjects) {
    const bucket = buckets.get(id);
    if (bucket) bucket.projectCount = projects.size;
  }

  const roundedBuckets = bucketOrder.map((id) => {
    const bucket = buckets.get(id)!;
    return {
      ...bucket,
      amount: roundMoney(bucket.amount),
      hours: roundMoney(bucket.hours),
    };
  });

  return {
    period: facts.period,
    unbilled: {
      headline: {
        amount: roundMoney(headlineAmount),
        hours: roundHours(headlineSeconds),
        projectCount: headlineProjects.size,
        entryCount: headlineEntries,
      },
      buckets: roundedBuckets,
      heldOut: {
        retainerHours: roundHours(facts.heldOut.retainerSeconds),
        fixedPriceHours: roundHours(facts.heldOut.fixedPriceSeconds),
      },
    },
    rates: {
      list: roundMoney(list),
      discount: roundMoney(list - billed),
      billed: roundMoney(billed),
      earned: roundMoney(earned),
      margin: roundMoney(billed - earned),
      invoicedBilled: roundMoney(invoicedBilled),
      openBilled: roundMoney(openBilled),
      hours: roundHours(rateSeconds),
      mix: {
        hourly: roundRateSlice(mix.hourly),
        fixed: roundRateSlice(mix.fixed),
        retainer: roundRateSlice(mix.retainer),
        line: roundRateSlice(mix.line),
      },
    },
    openWork: {
      activeProjects: facts.openProjects.filter((project) => project.status === 'ACTIVE').length,
      pausedProjects: facts.openProjects.filter((project) => project.status === 'PAUSED').length,
      openTasks: facts.openProjects.reduce((sum, project) => sum + project.openTaskCount, 0),
    },
  };
}

function rowFromGroup(group: {
  projectId: string | null;
  projectTitle: string;
  clientId: string;
  clientName: string;
  status: string | null;
  seconds: number;
  list: number;
  billed: number;
  earned: number;
  invoicedBilled: number;
  openBilled: number;
  bucket: InsightBucket | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  entryCount: number;
  openTaskCount: number;
  canRelink: boolean;
  billing: string | null;
}): InsightDetailRow {
  const list = roundMoney(group.list);
  const billed = roundMoney(group.billed);
  return {
    projectId: group.projectId,
    projectTitle: group.projectTitle,
    clientId: group.clientId,
    clientName: group.clientName,
    status: group.status,
    hours: roundHours(group.seconds),
    list,
    discount: roundMoney(list - billed),
    billed,
    earned: roundMoney(group.earned),
    invoicedBilled: roundMoney(group.invoicedBilled),
    openBilled: roundMoney(group.openBilled),
    bucket: group.bucket,
    invoiceId: group.invoiceId,
    invoiceNumber: group.invoiceNumber,
    invoiceStatus: group.invoiceStatus,
    entryCount: group.entryCount,
    openTaskCount: group.openTaskCount,
    canRelink: group.canRelink,
    billing: group.billing,
  };
}

export function detailInsights(
  facts: InsightFacts,
  module: InsightModule,
  bucket: string | null
): InsightDetail {
  if (module === 'open') {
    const selected = bucket === 'paused' || bucket === 'tasks' ? bucket : 'active';
    const rows = facts.openProjects
      .filter((project) => {
        if (selected === 'paused') return project.status === 'PAUSED';
        if (selected === 'tasks') return project.openTaskCount > 0;
        return project.status === 'ACTIVE';
      })
      .sort((a, b) => b.openTaskCount - a.openTaskCount || a.projectTitle.localeCompare(b.projectTitle))
      .map((project) =>
        rowFromGroup({
          projectId: project.projectId,
          projectTitle: project.projectTitle,
          clientId: project.clientId,
          clientName: project.clientName,
          status: project.status,
          seconds: 0,
          list: 0,
          billed: 0,
          earned: 0,
          invoicedBilled: 0,
          openBilled: 0,
          bucket: null,
          invoiceId: null,
          invoiceNumber: null,
          invoiceStatus: null,
          entryCount: project.openTaskCount,
          openTaskCount: project.openTaskCount,
          canRelink: false,
          billing: null,
        })
      );
    return { module, bucket: selected, rows };
  }

  if (module === 'rates') {
    const groups = new Map<
      string,
      {
        projectId: string | null;
        projectTitle: string;
        clientId: string;
        clientName: string;
        status: string | null;
        seconds: number;
        list: number;
        billed: number;
        earned: number;
        invoicedBilled: number;
        openBilled: number;
        sources: Set<RateSource>;
      }
    >();
    for (const item of facts.items) {
      const key = projectKey(item);
      const group = groups.get(key) || {
        projectId: item.projectId,
        projectTitle: item.projectTitle,
        clientId: item.clientId,
        clientName: item.clientName,
        status: item.projectStatus,
        seconds: 0,
        list: 0,
        billed: 0,
        earned: 0,
        invoicedBilled: 0,
        openBilled: 0,
        sources: new Set<RateSource>(),
      };
      group.seconds += item.seconds;
      group.list += item.list;
      group.billed += item.billed;
      group.earned += item.earned;
      group.sources.add(item.source);
      if (countsAsInvoiced(item)) group.invoicedBilled += item.billed;
      else group.openBilled += item.billed;
      groups.set(key, group);
    }
    const rows = [...groups.values()]
      .sort(
        (a, b) => b.billed - a.billed || b.list - a.list || a.projectTitle.localeCompare(b.projectTitle)
      )
      .map((group) =>
        rowFromGroup({
          ...group,
          bucket: null,
          invoiceId: null,
          invoiceNumber: null,
          invoiceStatus: null,
          entryCount: 0,
          openTaskCount: 0,
          canRelink: false,
          billing: billingLabel(group.sources),
        })
      );
    return { module, bucket: null, rows };
  }

  const selected: InsightUnbilledBucketId =
    bucket === 'never_invoiced' ||
    bucket === 'left_off_invoice' ||
    bucket === 'agreed_fee' ||
    bucket === 'on_open_invoice' ||
    bucket === 'link_lost'
      ? bucket
      : 'headline';

  const groups = new Map<
    string,
    {
      projectId: string | null;
      projectTitle: string;
      clientId: string;
      clientName: string;
      status: string | null;
      seconds: number;
      list: number;
      billed: number;
      earned: number;
      bucket: InsightBucket;
      invoiceId: string | null;
      invoiceNumber: string | null;
      invoiceStatus: string | null;
      entryCount: number;
      canRelink: boolean;
    }
  >();

  for (const item of facts.items) {
    if (item.bucket === 'collected') continue;
    if (selected === 'headline') {
      if (!HEADLINE_BUCKETS.has(item.bucket)) continue;
    } else if (item.bucket !== selected) {
      continue;
    }
    const invoiceId = item.invoice?.id || '';
    const key = `${projectKey(item)}|${item.bucket}|${invoiceId}`;
    const group = groups.get(key) || {
      projectId: item.projectId,
      projectTitle: item.projectTitle,
      clientId: item.clientId,
      clientName: item.clientName,
      status: item.projectStatus,
      seconds: 0,
      list: 0,
      billed: 0,
      earned: 0,
      bucket: item.bucket,
      invoiceId: item.invoice?.id || null,
      invoiceNumber: item.invoice?.number || null,
      invoiceStatus: item.invoice?.status || null,
      entryCount: 0,
      canRelink:
        item.bucket === 'link_lost' &&
        (item.invoice?.status === 'SENT' || item.invoice?.status === 'PAID'),
    };
    group.seconds += item.seconds;
    group.list += item.list;
    group.billed += item.billed;
    group.earned += item.earned;
    if (item.kind !== 'fee') group.entryCount += 1;
    groups.set(key, group);
  }

  const rows = [...groups.values()]
    .sort((a, b) => b.billed - a.billed || a.projectTitle.localeCompare(b.projectTitle))
    .map((group) =>
      rowFromGroup({
        ...group,
        invoicedBilled: 0,
        openBilled: 0,
        openTaskCount: 0,
        billing: null,
      })
    );

  return { module: 'unbilled', bucket: selected, rows };
}

export async function computeInsightSummary(
  workspaceOwnerId: string,
  range: DateRange | null = null,
  scope: InsightScope | null = null
): Promise<InsightSummary> {
  const facts = await loadInsightFacts(workspaceOwnerId, range, scope);
  return summarizeInsights(facts);
}

export async function computeInsightDetail(
  workspaceOwnerId: string,
  module: InsightModule,
  bucket: string | null,
  range: DateRange | null,
  scope: InsightScope | null = null
): Promise<InsightDetail> {
  const facts = await loadInsightFacts(workspaceOwnerId, range, scope);
  return detailInsights(facts, module, bucket);
}

export function parseInsightScope(query: Record<string, unknown>): InsightScope {
  return {
    clientIds: parseIdList(query.clientIds),
    projectIds: parseIdList(query.projectIds),
  };
}

function parseIdList(raw: unknown): string[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : raw && typeof raw === 'object'
        ? Object.values(raw as Record<string, unknown>)
        : [];
  const ids = values
    .map((value) => String(value).trim())
    .filter((id) => mongoose.Types.ObjectId.isValid(id));
  return [...new Set(ids)];
}

export function parseInsightRange(query: Record<string, unknown>): DateRange | null {
  const startRaw = typeof query.start === 'string' ? query.start.trim() : '';
  const endRaw = typeof query.end === 'string' ? query.end.trim() : '';
  if (!startRaw && !endRaw) return null;
  if (!startRaw || !endRaw) {
    throw new Error('start and end must be sent together');
  }
  const start = new Date(startRaw.includes('T') ? startRaw : `${startRaw}T00:00:00.000Z`);
  const end = new Date(endRaw.includes('T') ? endRaw : `${endRaw}T23:59:59.999Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('Invalid date range');
  }
  return { start, end };
}

export async function relinkInvoiceEntries(
  workspaceOwnerId: string,
  invoiceId: string
): Promise<{ invoiceId: string; invoiceNumber: string; entries: number; lineItems: number }> {
  if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
    throw new Error('Invalid invoice');
  }
  const invoice = await Invoice.findOne({
    _id: invoiceId,
    userId: workspaceOwnerId,
    ...payableDocumentKindMatch,
  });
  if (!invoice) throw new Error('Invoice not found');
  if (invoice.status !== 'SENT' && invoice.status !== 'PAID') {
    throw new Error('Only sent or paid invoices can have links restored');
  }

  const unlinked = {
    $or: [{ invoiceId: null }, { invoiceId: { $exists: false } }],
  };
  const [entries, lineItems] = await Promise.all([
    TimeEntry.updateMany(
      { _id: { $in: invoice.timeEntryIds }, ...unlinked },
      { $set: { invoiceId: invoice._id } }
    ),
    LineItem.updateMany(
      { _id: { $in: invoice.lineItemIds }, ...unlinked },
      { $set: { invoiceId: invoice._id } }
    ),
  ]);

  return {
    invoiceId: sid(invoice._id),
    invoiceNumber: invoice.invoiceNumber,
    entries: entries.modifiedCount,
    lineItems: lineItems.modifiedCount,
  };
}
