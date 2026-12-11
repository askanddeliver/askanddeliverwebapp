// User types
export type UserRole = 'admin' | 'member' | 'client' | 'pending';
export type UserStatus = 'active' | 'pending' | 'disabled';
export type AvailabilityDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface UserAvailability {
  hoursPerWeek?: number;
  preferredDays?: AvailabilityDay[];
  timezone?: string;
  notes?: string;
  outOfOffice?: {
    start: string;
    end: string;
    message?: string;
  };
}

export interface UserEmailNotificationPreferences {
  clientMessages?: boolean;
  projectAssignments?: boolean;
  clientVisibleReplies?: boolean;
  taskCompleted?: boolean;
  invoiceSent?: boolean;
  teamMessages?: boolean;
  allMessages?: boolean;
  mentionMessages?: boolean;
  taskSuggestions?: boolean;
  taskSuggestionApproved?: boolean;
  digest?: 'none' | 'daily' | 'weekly';
}

export interface UserNotificationPreferences {
  email?: UserEmailNotificationPreferences;
}

export type PayoutMethod = 'PAYPAL' | 'ZELLE' | 'VENMO' | 'OTHER';
export type PayoutRecordStatus = 'UNPAID' | 'PAID';

export interface UserPayoutPreference {
  method: PayoutMethod;
  handle: string;
  notes?: string;
}

export interface InvoicePayout {
  status: PayoutRecordStatus;
  payeeAuth0Id?: string;
  preferredMethod?: PayoutMethod;
  preferredHandle?: string;
  paidAt?: string;
  method?: PayoutMethod;
  confirmation?: string;
}

export interface User {
  _id: string;
  auth0Id: string;
  email: string;
  name: string;
  picture?: string;
  role: UserRole;
  workspaceOwnerId?: string;
  clientId?: string;
  disciplines?: string[];
  disciplineTasks?: string[];
  availability?: UserAvailability;
  bio?: string;
  payoutPreference?: UserPayoutPreference;
  w9OnFile?: boolean;
  earnedRates?: Record<string, number>;
  notificationPreferences?: UserNotificationPreferences;
  status: UserStatus;
  invitedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDashboardStats {
  todaySeconds: number;
  weekSeconds: number;
  myProjectCount: number;
  openTaskCount: number;
}

export interface MemberDashboardResponse {
  stats: MemberDashboardStats;
}

// Client types
export type PaymentPreference = 'MAILED' | 'ACH';

export interface Client {
  _id: string;
  name: string;
  company?: string;
  email?: string;
  businessEntity?: string;
  address?: string;
  paymentPreference?: PaymentPreference;
  /** Self-work / internal workspace client */
  isInternal?: boolean;
  /** Pitch or placeholder client. Omits this client and its projects from Insights. */
  excludeFromInsights?: boolean;
  /** Hex color for Block Time (optional; UI may hash id when unset). Null clears on update. */
  calendarColor?: string | null;
  /** Workspace pin — floats this client’s card above A–Z on Projects. */
  pinned?: boolean;
  taskDiscounts: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

// Project types
export type ProjectBillingMode = 'HOURLY' | 'FIXED_PRICE' | 'HOUR_RETAINER';

export interface Project {
  _id: string;
  clientId: string | Client;
  title: string;
  description?: string;
  /** Rich-text brief notes (HTML) — projects screen only */
  brief?: string;
  /** Portfolio-aligned fields for easier conversion */
  excerpt?: string;
  year?: number;
  categories?: string[];
  disciplines?: string[];
  challenge?: string;
  solution?: string;
  results?: string[];
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
  /** Pitch or placeholder project. Omitted from Insights benchmarks. */
  excludeFromInsights?: boolean;
  budget?: number;
  billingMode?: ProjectBillingMode;
  agreedAmount?: number;
  retainerHoursTotal?: number;
  retainerHoursAdjustment?: number;
  /** Prepaid monthly fee for hour retainer (payable invoice separate from utilization) */
  retainerMonthlyFee?: number;
  /** Line label on retainer fee invoices */
  retainerFeeInvoiceLabel?: string;
  fixedPriceInvoiceLabel?: string;
  /**
   * Absolute $/hr overrides keyed by taskTypeId.
   * When set, wins over TaskType.rate × client discount (HOURLY).
   */
  taskRates?: Record<string, number>;
  assignedMemberIds?: string[];
  /** Shared Drive folder id once a Google Doc has been created. */
  googleFolderId?: string;
  /** Resolved on GET /api/projects/:id — not stored on the model */
  assignedMembers?: ProjectAssignedMember[];
  /** Admin + assigned members — hub compose @ picker */
  mentionableMembers?: ProjectAssignedMember[];
  /** Viewer-scoped; 0 when this user has never opened the thread */
  unreadMessageCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectAssignedMember {
  auth0Id: string;
  name: string;
  picture?: string;
  role: UserRole;
}

export type ProjectStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';

export interface ProjectCounts {
  ACTIVE: number;
  PAUSED: number;
  COMPLETED: number;
  ARCHIVED: number;
  TOTAL: number;
}

/** HOURLY standing budget vs effective billed (from time entries × rates); client-only enrichment */
export interface ProjectBudgetBurn {
  budget: number;
  billed: number;
  remaining: number;
  percentUsed: number;
}

export interface ProjectBudgetBurnResponse {
  periodLabel: string;
  byProject: Record<string, ProjectBudgetBurn>;
}

// Task Type types
export interface TaskType {
  _id: string;
  name: string;
  rate: number;
  color: string;
  /** Non-billable / internal tracking — excluded from client invoices */
  isInternal?: boolean;
  createdAt: string;
  updatedAt: string;
}

// Project Task types
export type TodoItemKind = 'PROJECT' | 'TASK';

export interface TodoItem {
  _id: string;
  kind: TodoItemKind;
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
}

export interface TodoListResponse {
  items: TodoItem[];
  hiddenCount: number;
}

export interface ProjectTask {
  _id: string;
  projectId: string | Project;
  title: string;
  description?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  order: number;
  estimatedHours?: number;
  clientVisible?: boolean;
  assigneeAuth0Id?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectTaskSuggestionStatus = 'PENDING' | 'APPROVED' | 'DECLINED';

export interface ProjectTaskSuggestion {
  _id: string;
  userId: string;
  projectId: string;
  clientId: string;
  suggestedByAuth0Id: string;
  suggestedByName: string;
  title: string;
  description?: string;
  status: ProjectTaskSuggestionStatus;
  createdTaskId?: string;
  reviewedByAuth0Id?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectMessageAuthorRole = 'admin' | 'member' | 'client';
export type ProjectMessageNotifyMode = 'none' | 'mentions' | 'team';

export interface ProjectMessage {
  _id: string;
  userId: string;
  projectId: string;
  authorAuth0Id: string;
  authorName: string;
  authorRole: ProjectMessageAuthorRole;
  body: string;
  clientVisible: boolean;
  projectTaskId?: string;
  taskTitle?: string;
  replyToMessageId?: string;
  notifyMode?: ProjectMessageNotifyMode;
  mentionedAuth0Ids?: string[];
  mentionedNames?: string[];
  createdAt: string;
  updatedAt: string;
}

export type ProjectAssetResourceType = 'image' | 'raw' | 'video';
export type ProjectAssetAuthorRole = 'admin' | 'member' | 'client';

export interface ProjectAsset {
  _id: string;
  userId: string;
  projectId: string;
  uploadedByAuth0Id: string;
  uploadedByName: string;
  uploadedByRole: ProjectAssetAuthorRole;
  originalName: string;
  mimeType: string;
  size: number;
  cloudinaryPublicId: string;
  resourceType: ProjectAssetResourceType;
  url: string;
  clientVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProjectFolderGrantSubject = 'admin' | 'member' | 'client';
export type ProjectFolderGrantStatus = 'granted' | 'pending' | 'failed';

export interface ProjectDocument {
  _id: string;
  projectId: string;
  googleFileId: string;
  title: string;
  mimeType: string;
  createdByAuth0Id: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  webViewLink: string;
}

export interface ProjectFolderGrant {
  _id: string;
  email: string;
  subject: ProjectFolderGrantSubject;
  role: 'writer';
  status: ProjectFolderGrantStatus;
  error?: string;
  auth0Id?: string;
  clientId?: string;
}

export interface ProjectDocumentsResponse {
  configured: boolean;
  documents: ProjectDocument[];
  grants?: ProjectFolderGrant[];
}

export interface MessageComposeFromTask {
  projectTaskId: string;
  taskTitle: string;
  taskClientVisible: boolean;
  assigneeAuth0Id?: string;
}

export interface PortalProjectSummary {
  _id: string;
  title: string;
  excerpt?: string;
  status: ProjectStatus;
  updatedAt: string;
  openTaskCount: number;
  unreadMessageCount?: number;
}

export interface PortalProjectDetail {
  _id: string;
  title: string;
  excerpt?: string;
  status: ProjectStatus;
  brief?: string;
  description?: string;
  updatedAt: string;
}

export interface PortalProjectDetailResponse {
  project: PortalProjectDetail;
  tasks: Array<{
    _id: string;
    title: string;
    description?: string;
    status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  }>;
}

export interface PortalDashboardResponse {
  companyName?: string;
  companyEmail?: string;
  activeProjects: PortalProjectSummary[];
  recentUpdates: Array<{
    _id: string;
    body: string;
    authorName: string;
    authorRole: ProjectMessageAuthorRole;
    createdAt: string;
    projectId: string;
    projectTitle?: string;
  }>;
}

export interface PortalProjectsResponse {
  projects: PortalProjectSummary[];
}

export interface AdminDashboardSummary {
  todaySeconds: number;
  weekSeconds: number;
  lastWeekSeconds: number;
  weekTrendPercent: number | null;
  activeProjects: number;
  pausedProjects: number;
  openTasks: number;
  openLeads: number;
  unbilledWip: { amount: number; entryCount: number };
  outstanding: { count: number; total: number };
  invoiceAging: { oldestSentDays: number | null; sentCount: number };
}

export type InsightBucketId =
  | 'never_invoiced'
  | 'left_off_invoice'
  | 'agreed_fee'
  | 'on_open_invoice'
  | 'link_lost';

export interface InsightBucketSummary {
  id: InsightBucketId;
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
  period: { start: string | null; end: string | null };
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
  bucket: InsightBucketId | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  entryCount: number;
  openTaskCount: number;
  canRelink: boolean;
  billing: string | null;
}

export interface InsightDetail {
  module: 'unbilled' | 'rates' | 'open';
  bucket: string | null;
  rows: InsightDetailRow[];
}

export interface InsightRelinkResult {
  invoiceId: string;
  invoiceNumber: string;
  entries: number;
  lineItems: number;
}

export type InsightModuleId = 'unbilled' | 'rates' | 'open';
export type InsightPresentation = 'figure' | 'comparison' | 'list';
export type InsightPeriodPreset = 'year' | 'all' | 'custom';

export interface SavedInsight {
  _id: string;
  name: string;
  module: InsightModuleId;
  bucket: string;
  period: InsightPeriodPreset;
  startDate: string;
  endDate: string;
  presentation: InsightPresentation;
  clientIds: string[];
  projectIds: string[];
  pinnedProjectId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedInsightPayload {
  name: string;
  module: InsightModuleId;
  bucket: string;
  period: InsightPeriodPreset;
  startDate: string;
  endDate: string;
  presentation: InsightPresentation;
  clientIds: string[];
  projectIds: string[];
  pinnedProjectId?: string | null;
}

export interface DashboardPipelineLead {
  _id: string;
  name: string;
  company?: string;
  status: LeadStatus;
  priority?: LeadPriority;
  updatedAt: string;
  createdAt: string;
}

export interface DashboardPipelineResponse {
  stats: LeadStats;
  recent: DashboardPipelineLead[];
}

export interface DashboardCapacityMember {
  auth0Id: string;
  name: string;
  disciplines: string[];
  hoursPerWeek?: number;
  preferredDays?: AvailabilityDay[];
  assignedProjectCount: number;
  openTaskCount: number;
  assignedEstimatedHours: number;
  loggedHoursThisWeek: number;
  scheduledBlockHoursThisWeek: number;
  utilizationPercent: number | null;
  outOfOffice?: UserAvailability['outOfOffice'];
}

export interface DashboardCapacityResponse {
  stub: boolean;
  members: DashboardCapacityMember[];
  totals: {
    memberCount: number;
    declaredHoursPerWeek: number;
    loggedHoursThisWeek: number;
    assignedOpenTasks: number;
  };
}

export type TimeBlockKind = 'WORK' | 'PERSONAL' | 'DOWNTIME' | 'MEETING' | 'ADMIN';

/** Expanded row from GET /api/time-blocks (includes recurring instances) */
export interface ExpandedTimeBlock {
  masterId: string;
  instanceKey: string;
  startTime: string;
  endTime: string;
  title: string;
  projectId?: string | Project;
  taskTypeId?: string | TaskType;
  projectTaskId?: string | ProjectTask;
  kind: TimeBlockKind;
  colorHint?: string;
  recurrenceRule?: string;
  notes?: string;
  launchedTimeEntryIds: string[];
  isRecurringInstance: boolean;
}

// Time Entry types
export interface TimeEntry {
  _id: string;
  userId?: string; // auth0Id of member who logged the entry
  projectId: string | Project;
  taskTypeId: string | TaskType;
  projectTaskId?: string | ProjectTask;
  blockId?: string;
  invoiceId?: string | { _id: string; invoiceNumber?: string };
  description?: string;
  startTime: string;
  endTime?: string;
  duration: number;
  isRunning: boolean;
  createdAt: string;
  updatedAt: string;
}

// Line Item (fixed-cost / ad-hoc charge)
export interface LineItem {
  _id: string;
  clientId: string | Client;
  projectId?: string | Project;
  invoiceId?: string;
  description: string;
  amount: number;
  category?: string;
  date: string;
  createdAt: string;
  updatedAt: string;
}

export type FilterPresetKind = 'REPORT' | 'BACKUP';

export type FilterPresetDatePreset =
  | 'all_time'
  | 'this_month'
  | 'last_month'
  | 'this_week'
  | 'last_week'
  | 'last_7'
  | 'last_30';

export interface FilterPreset {
  _id: string;
  userId: string;
  name: string;
  kind: FilterPresetKind;
  clientIds: string[];
  projectIds: string[];
  billingModes: ProjectBillingMode[];
  memberAuth0Ids: string[];
  datePreset?: FilterPresetDatePreset | null;
  startDate: string;
  endDate: string;
  columnIds: string[];
  includeTimeEntries: boolean;
  includeEntryDescriptions: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FilterPresetPayload {
  name: string;
  kind?: FilterPresetKind;
  clientIds: string[];
  projectIds: string[];
  billingModes: ProjectBillingMode[];
  memberAuth0Ids: string[];
  datePreset?: FilterPresetDatePreset | null;
  startDate: string;
  endDate: string;
  columnIds: string[];
  includeTimeEntries: boolean;
  includeEntryDescriptions: boolean;
}

// Computed types
export interface InvoiceLineItem {
  taskTypeName: string;
  taskTypeColor: string;
  baseRate: number;
  discount: number;
  effectiveRate: number;
  hours: number;
  amount: number;
  earnedAmount?: number;
  descriptions: string[];
  isFixedCost: boolean;
  /** Agreed project fee (FIXED_PRICE) — client line, not hours×rate */
  isAgreedProjectFee?: boolean;
  /** Prepaid monthly retainer fee line (HOUR_RETAINER payable invoice) */
  isRetainerMonthlyFee?: boolean;
  /** Period hours by task type on HOUR_RETAINER reports — no client $ */
  isRetainerUtilizationRow?: boolean;
}

export interface RetainerProjectSummary {
  projectId: string;
  title: string;
  poolHours: number;
  adjustmentHours: number;
  /** Live (uncapped) consumption at generate time */
  consumedHoursAllTime: number;
  /** Remaining as of period end (document figure) */
  remainingHours: number;
  consumedHoursThroughEnd?: number;
  remainingHoursAsOfEnd?: number;
  remainingHoursLive?: number;
}

export interface CostBreakdownEntry {
  userName: string;
  taskTypeName: string;
  hours: number;
  billed: number;
  earned: number;
  /** Member earned hourly rate for this row (pay stubs use this, not amount/hours). */
  earnedRate?: number;
  margin: number;
}

export interface CompanyInfo {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface Invoice {
  invoiceNumber?: string;
  client?: Client;
  companyInfo?: CompanyInfo;
  items: InvoiceLineItem[];
  total: number;
  totalHours: number;
  totalEarned?: number;
  totalMargin?: number;
  costBreakdown?: CostBreakdownEntry[];
  entryCount: number;
  lineItemCount?: number;
  dateRange: {
    start: string;
    end: string;
  };
  /** Stripe Payment Link URL when set (for PDF / client copy) */
  paymentLinkUrl?: string;
  /** Preview generator mode */
  invoiceKind?: 'HOURLY' | 'FIXED_PRICE' | 'RETAINER_REPORT' | 'MIXED';
  mixedBillingModes?: boolean;
  projectsByMode?: {
    HOURLY: Array<{ projectId: string; title: string }>;
    FIXED_PRICE: Array<{ projectId: string; title: string }>;
    HOUR_RETAINER: Array<{ projectId: string; title: string }>;
  };
  compatibleOutputs?: string[];
  /** Hour retainer: pool vs consumption (remainingHours = as of period end) */
  retainerSummary?: {
    projects: RetainerProjectSummary[];
  };
  /**
   * When HOUR_RETAINER projects have retainerMonthlyFee set: payable fee invoice
   * preview (save as documentKind INVOICE). Utilization stays on the parent preview.
   */
  retainerFeeInvoice?: {
    items: InvoiceLineItem[];
    total: number;
    totalHours: number;
    totalEarned: number;
    totalMargin: number;
  };
}

// Saved Invoice (persisted record)
export type InvoiceStatus = 'DRAFT' | 'SENT' | 'PAID';

export type InvoiceDocumentKind =
  | 'INVOICE'
  | 'RETAINER_REPORT'
  | 'DATA_REPORT'
  | 'BUDGET_REPORT'
  | 'PAY_STUB';

export interface UnfiledRetainerHoursRow {
  projectId: string;
  title: string;
  clientName: string;
  unfiledHours: number;
  unfiledEntryCount: number;
}

export interface SavedInvoice {
  _id: string;
  userId: string;
  invoiceNumber: string;
  clientId?: string | Client;
  projectIds: string[];
  status: InvoiceStatus;
  documentKind?: InvoiceDocumentKind;
  dateRange: { start: string; end: string };
  companyInfo: CompanyInfo;
  clientInfo: {
    name: string;
    company?: string;
    email?: string;
    businessEntity?: string;
    address?: string;
    paymentPreference?: string;
  };
  items: InvoiceLineItem[];
  subtotal: number;
  total: number;
  totalHours: number;
  totalEarned: number;
  totalMargin: number;
  timeEntryIds: string[];
  lineItemIds: string[];
  sentAt?: string;
  paidAt?: string;
  payout?: InvoicePayout;
  paymentLinkUrl?: string;
  stripePaymentLinkId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  retainerSummary?: {
    projects: RetainerProjectSummary[];
  };
}

export interface InvoiceStats {
  draft: { count: number; total: number };
  sent: { count: number; total: number };
  paid: { count: number; total: number };
}

// Proposals (admin proposal generator)
export type ProposalStatus = 'DRAFT' | 'FINALIZED';

export interface ProposalPhase {
  name: string;
  summary?: string;
  bullets: string[];
  estimatedHours?: number;
  estimatedCost?: number;
  /** Human-readable timeline (e.g. "2–3 weeks") */
  duration?: string;
  startDate?: string;
  endDate?: string;
}

export interface ProposalInvestmentLine {
  label: string;
  amount: number;
  hours?: number;
  duration?: string;
}

export interface ProposalInvestment {
  lineItems: ProposalInvestmentLine[];
  fees: number;
  notes?: string;
  subtotal: number;
  total: number;
}

export interface SavedProposal {
  _id: string;
  userId: string;
  proposalNumber: string;
  title: string;
  clientId: string | Client;
  projectId?: string | Project;
  projectTitle?: string;
  status: ProposalStatus;
  finalizedAt?: string;
  proposalDate: string;
  accentSnapshot: ThemeColors;
  companyInfo: CompanyInfo;
  clientInfo: {
    name: string;
    company?: string;
    email?: string;
    businessEntity?: string;
    address?: string;
  };
  introduction: string;
  challenge: string;
  solution: string;
  /** Assumptions, exclusions, open questions (markdown) */
  assumptions?: string;
  phases: ProposalPhase[];
  investment: ProposalInvestment;
  /** When true, server derives investment rows from phases on save */
  investmentSyncPhases?: boolean;
  terms: string;
  sourceMarkdown?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProposalStats {
  draft: { count: number };
  finalized: { count: number };
}

// API Response types
export interface ApiResponse<T> {
  data: T;
  message?: string;
}

export interface ApiError {
  message: string;
  status: number;
}

// Portfolio types
export type PortfolioMediaType = 'image' | 'video';
export type PortfolioMediaSource = 'cloudinary' | 'vimeo' | 'youtube';

export interface PortfolioImage {
  url: string;
  caption?: string;
  type?: PortfolioMediaType;
  source?: PortfolioMediaSource;
}

export interface PortfolioTestimonial {
  quote: string;
  author: string;
  role: string;
}

export interface PortfolioPitch {
  _id: string;
  slug: string;
  title: string;
  summary: string;
  projectIds: string[];
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPortfolioPitch {
  title: string;
  slug: string;
  summary: string;
  projects: PortfolioProject[];
}

export interface PortfolioProject {
  _id: string;
  slug: string;
  title: string;
  client: string;
  excerpt: string;
  description: string;
  categories: string[];
  disciplines: string[];
  year: number;
  featuredImage: string;
  clientLogo: string;
  images: PortfolioImage[];
  challenge?: string;
  solution?: string;
  results?: string[];
  testimonial?: PortfolioTestimonial;
  liveUrl?: string;
  featured: boolean;
  published: boolean;
  color: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

// Lead types
export type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'WON' | 'LOST';
export type LeadPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type ConfidenceLevel = 'YES' | 'MAYBE' | 'UNSURE';
export type LeadSource = 'public' | 'manual' | 'referral';

export interface LeadNote {
  _id: string;
  text: string;
  createdAt: string;
  createdBy: string;
}

export interface Lead {
  _id: string;
  userId: string;
  // Intake form data
  confidence: ConfidenceLevel;
  projectType: string;
  description: string;
  budget: string;
  timeline: string;
  name: string;
  email: string;
  company: string;
  message: string;
  responses?: Record<string, unknown>;
  intakeFormId?: string;
  intakeFormVersion?: number;
  source?: LeadSource;
  // Pipeline management
  status: LeadStatus;
  priority: LeadPriority;
  notes: LeadNote[];
  // Conversion tracking
  convertedClientId?: string | Client;
  convertedProjectId?: string | Project;
  suggestedMemberAuth0Id?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadStats {
  NEW: number;
  CONTACTED: number;
  QUALIFIED: number;
  PROPOSAL: number;
  WON: number;
  LOST: number;
  TOTAL: number;
}

export interface ConvertLeadPayload {
  clientName: string;
  clientCompany?: string;
  clientEmail?: string;
  projectTitle: string;
  projectDescription?: string;
  projectBudget?: number;
}

// Intake form types
export type IntakeFieldType =
  | 'text'
  | 'email'
  | 'textarea'
  | 'phone'
  | 'date'
  | 'single_select'
  | 'multi_select'
  | 'disciplines_needed'
  | 'file';

export type IntakeFormStatus = 'DRAFT' | 'PUBLISHED';

export interface IntakeFieldOption {
  value: string;
  label: string;
  description?: string;
}

export interface IntakeDisciplineOption {
  id: string;
  label: string;
}

export interface IntakeFieldShowWhen {
  fieldKey: string;
  equals: string | string[];
}

export interface IntakeField {
  key: string;
  type: IntakeFieldType;
  label: string;
  helpText?: string;
  required?: boolean;
  placeholder?: string;
  options?: IntakeFieldOption[];
  disciplineOptionIds?: string[];
  disciplineOptions?: IntakeDisciplineOption[];
  mapsTo?: string;
  showWhen?: IntakeFieldShowWhen;
  labelVariants?: Record<string, string>;
  placeholderVariants?: Record<string, string>;
  uiVariant?: 'cards' | 'pills' | 'default';
  accept?: string;
  maxFiles?: number;
}

export interface IntakeStepCopyVariant {
  title?: string;
  description?: string;
}

export interface IntakeStep {
  id: string;
  title: string;
  description?: string;
  copyVariants?: Record<string, IntakeStepCopyVariant>;
  fields: IntakeField[];
}

export interface IntakeForm {
  _id: string;
  userId: string;
  slug: string;
  status: IntakeFormStatus;
  version: number;
  publishedAt?: string;
  title: string;
  subtitle?: string;
  successMessage?: string;
  successCtaLabel?: string;
  successCtaUrl?: string;
  submitButtonLabel?: string;
  steps: IntakeStep[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicIntakeForm {
  _id: string;
  slug: string;
  version: number;
  title: string;
  subtitle?: string;
  successMessage?: string;
  successCtaLabel?: string;
  successCtaUrl?: string;
  submitButtonLabel?: string;
  steps: IntakeStep[];
  publishedAt?: string;
}

export interface UpdateIntakeFormPayload {
  title?: string;
  subtitle?: string;
  successMessage?: string;
  successCtaLabel?: string;
  successCtaUrl?: string;
  submitButtonLabel?: string;
  steps?: IntakeStep[];
}

export interface IntakeAttachment {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface DisciplineTask {
  id: string;
  name: string;
  taskTypeId: string;
  assignableToMember: boolean;
  sortOrder: number;
}

export interface DisciplineDefinition {
  id: string;
  name: string;
  description?: string;
  assignableToMember: boolean;
  showOnProject: boolean;
  sortOrder: number;
  tasks: DisciplineTask[];
}

// Site Config types
export interface ThemeColors {
  brandSage: string;
  brandSageLight: string;
  brandSageDark: string;
  brandCharcoal: string;
  brandCream: string;
  brandCreamDark: string;
  accentWarm: string;
  accentCool: string;
}

export interface ColorPalette {
  _id: string;
  name: string;
  colors: ThemeColors;
  createdAt: string;
}

export interface SiteConfig {
  _id?: string;
  colors: ThemeColors;
  palettes: ColorPalette[];
  disciplines?: DisciplineDefinition[];
  companyName?: string;
  companyAddress?: string;
  companyPhone?: string;
  companyEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Auth types
export interface AuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
  token: string | null;
}

export const EXPENSE_CATEGORIES = [
  'SOFTWARE',
  'EQUIPMENT',
  'TRAVEL',
  'MILEAGE',
  'HOME_OFFICE',
  'MEALS',
  'PHONE_INTERNET',
  'INSURANCE',
  'SUPPLIES',
  'ADVERTISING',
  'PROFESSIONAL_SERVICES',
  'PAYMENT_FEES',
  'EDUCATION',
  'OTHER',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const TRAVEL_KINDS = ['AIRFARE', 'LODGING', 'GROUND', 'OTHER'] as const;
export type TravelKind = (typeof TRAVEL_KINDS)[number];

export const HOME_OFFICE_TREATMENTS = ['INDIRECT', 'DIRECT'] as const;
export type HomeOfficeTreatment = (typeof HOME_OFFICE_TREATMENTS)[number];

export const SUBSCRIPTION_CADENCES = ['MONTHLY', 'ANNUAL'] as const;
export type SubscriptionCadence = (typeof SUBSCRIPTION_CADENCES)[number];

export const RETIREMENT_ACCOUNTS = [
  'SOLO_401K_EMPLOYEE',
  'SOLO_401K_EMPLOYER',
  'ROTH_IRA',
  'TRADITIONAL_IRA',
  'OTHER',
] as const;
export type RetirementAccount = (typeof RETIREMENT_ACCOUNTS)[number];

export interface ExpenseMileageBand {
  startMonth: number;
  startDay: number;
  centsPerMile: number;
}

export interface ExpenseSubscriptionOverride {
  year: number;
  month: number;
  skipped: boolean;
  amount?: number;
}

export interface BusinessExpense {
  _id: string;
  date: string;
  amount: number;
  category: ExpenseCategory;
  vendor?: string;
  description: string;
  deductiblePercent: number;
  travelKind?: TravelKind;
  homeOfficeTreatment?: HomeOfficeTreatment;
  miles?: number;
  mileageFrom?: string;
  mileageTo?: string;
  countsToward1099?: boolean;
  payeeAuth0Id?: string;
  reimbursedClientId?: string;
  receiptUrl?: string;
  receiptPublicId?: string;
  receiptOriginalName?: string;
  receiptMimeType?: string;
  status: 'RECORDED' | 'SUBMITTED' | 'APPROVED' | 'DECLINED';
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSubscription {
  _id: string;
  vendor: string;
  amount: number;
  cadence: SubscriptionCadence;
  billMonth?: number;
  startDate: string;
  endDate?: string;
  notes?: string;
  deductiblePercent: number;
  category: ExpenseCategory;
  homeOfficeTreatment?: HomeOfficeTreatment;
  overrides: ExpenseSubscriptionOverride[];
  createdAt: string;
  updatedAt: string;
}

export interface OutsideIncome {
  _id: string;
  date: string;
  amount: number;
  description: string;
  payer?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RetirementContribution {
  _id: string;
  date: string;
  amount: number;
  account: RetirementAccount;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpensePeriodTotals {
  key: string;
  label: string;
  dueLabel?: string;
  start: string;
  end: string;
  cashCollected: number;
  deductibleExpenses: number;
  profit: number;
  setAside: number | null;
}

export interface ExpenseSummaryLine {
  id: string;
  source: 'manual' | 'subscription' | 'mileage' | 'pay_stub';
  localDate: string;
  month: number;
  category: string;
  categoryLabel: string;
  vendor: string;
  description: string;
  amount: number;
  deductiblePercent: number;
  deductibleAmount: number;
  scheduleCHint: string;
  travelKind?: TravelKind;
  homeOfficeTreatment?: HomeOfficeTreatment;
  miles?: number;
  mileageFrom?: string;
  mileageTo?: string;
  countsToward1099?: boolean;
  reimbursedClientName?: string;
  subscriptionId?: string;
  expenseId?: string;
}

export interface ExpenseCategoryTotal {
  category: string;
  label: string;
  amount: number;
  deductible: number;
  scheduleCHint: string;
}

export interface OutsideCashLine {
  id: string;
  localDate: string;
  month: number;
  amount: number;
  description: string;
  payer: string;
}

export interface ContractorRollup {
  key: string;
  name: string;
  userId?: string;
  auth0Id?: string;
  paid: number;
  w9OnFile: boolean | null;
  needs1099: boolean;
}

export interface HomeOfficeComparison {
  indirectDeductible: number;
  directDeductible: number;
  simplifiedSquareFeet: number | null;
  simplifiedAmount: number | null;
}

export interface SubscriptionMonthState {
  subscriptionId: string;
  month: number;
  state: 'billed' | 'skipped' | 'inactive';
  amount: number | null;
  baseAmount: number;
}

export interface ExpenseRetirementTargets {
  solo401kEmployee: number;
  solo401kEmployer: number;
  rothIra: number;
}

export interface ExpenseYearSettingsView {
  year: number;
  homeSquareFeet: number | null;
  officeSquareFeet: number | null;
  businessUsePercent: number | null;
  mileageBands: ExpenseMileageBand[];
  mileageRateSource: 'default' | 'saved' | 'missing';
  setAsidePercent: number | null;
  form1099Threshold: number;
  form1099ThresholdSource: 'default' | 'saved';
  retirementTargets: ExpenseRetirementTargets;
  persisted: boolean;
}

export interface ExpenseSummary {
  year: number;
  timeZone: string;
  settings: ExpenseYearSettingsView;
  warnings: string[];
  paidInvoicesMissingPaidAt: number;
  payStubsMissingPaidAt: number;
  yearTotals: ExpensePeriodTotals;
  months: ExpensePeriodTotals[];
  calendarQuarters: ExpensePeriodTotals[];
  estimatedTaxWindows: ExpensePeriodTotals[];
  byCategory: ExpenseCategoryTotal[];
  lines: ExpenseSummaryLine[];
  subscriptionMonths: SubscriptionMonthState[];
  outsideCash: { total: number; lines: OutsideCashLine[] };
  contractors: ContractorRollup[];
  homeOffice: HomeOfficeComparison;
  retirement: {
    targets: ExpenseRetirementTargets;
    loggedByAccount: { account: RetirementAccount; label: string; amount: number }[];
    remaining: {
      solo401kEmployee: number | null;
      solo401kEmployer: number | null;
      rothIra: number | null;
    };
  };
}

export interface ExpenseSettingsUpdate {
  year: number;
  homeSquareFeet?: number | null;
  officeSquareFeet?: number | null;
  mileageBands?: ExpenseMileageBand[];
  setAsidePercent?: number | null;
  form1099Threshold?: number | null;
  retirementTargets?: {
    solo401kEmployee?: number | null;
    solo401kEmployer?: number | null;
    rothIra?: number | null;
  };
}
