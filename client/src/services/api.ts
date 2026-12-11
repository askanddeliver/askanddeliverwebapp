import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { getPublicWorkspaceKey } from '../lib/publicWorkspace';
import type {
  User,
  Client,
  Project,
  ProjectStatus,
  ProjectCounts,
  TaskType,
  ProjectTask,
  TodoItem,
  TodoListResponse,
  TimeEntry,
  ExpandedTimeBlock,
  LineItem,
  FilterPreset,
  FilterPresetPayload,
  Invoice,
  InvoiceDocumentKind,
  UnfiledRetainerHoursRow,
  InvoiceStatus,
  PayoutRecordStatus,
  PayoutMethod,
  ProjectBudgetBurnResponse,
  SavedInvoice,
  InvoiceStats,
  SavedProposal,
  ProposalStats,
  ProposalStatus,
  ProposalPhase,
  ProposalInvestment,
  ThemeColors,
  PortfolioProject,
  PortfolioPitch,
  PublicPortfolioPitch,
  Lead,
  LeadStats,
  LeadStatus,
  LeadPriority,
  ConvertLeadPayload,
  SiteConfig,
  IntakeForm,
  PublicIntakeForm,
  UpdateIntakeFormPayload,
  IntakeAttachment,
  DisciplineDefinition,
  MemberDashboardResponse,
  ProjectMessage,
  PortalDashboardResponse,
  PortalProjectsResponse,
  PortalProjectDetailResponse,
  AdminDashboardSummary,
  DashboardPipelineResponse,
  DashboardCapacityResponse,
  InsightSummary,
  InsightDetail,
  InsightRelinkResult,
  SavedInsight,
  SavedInsightPayload,
  ProjectAsset,
  ProjectDocument,
  ProjectDocumentsResponse,
  ProjectTaskSuggestion,
  BusinessExpense,
  ExpenseSubscription,
  ExpenseSummary,
  ExpenseSettingsUpdate,
  RetirementContribution,
  OutsideIncome,
  ExpenseCategory,
  TravelKind,
  HomeOfficeTreatment,
  SubscriptionCadence,
  RetirementAccount,
  ExpenseSubscriptionOverride,
} from '../types';
import type { DashboardPeriodParams } from '../utils/calculations';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

/** Legacy key from older builds — remove once so tokens are not left in localStorage */
const LEGACY_AUTH_TOKEN_KEY = 'auth0_token';
try {
  localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
} catch {
  /* ignore */
}

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

type AccessTokenGetter = () => Promise<string | null>;

let getAccessTokenFromAuth: AccessTokenGetter | null = null;

/**
 * Registered from ApiAuthContext so axios can attach a fresh bearer token per request
 * without persisting tokens in localStorage.
 */
export function registerAccessTokenGetter(fn: AccessTokenGetter | null): void {
  getAccessTokenFromAuth = fn;
}

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
  },
});

/** Unauthenticated public API — attaches X-Public-Workspace when set. */
const publicApi = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

publicApi.interceptors.request.use((config) => {
  const key = getPublicWorkspaceKey();
  if (key) {
    config.headers['X-Public-Workspace'] = key;
  }
  return config;
});

api.interceptors.request.use(
  async (config) => {
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    if (!getAccessTokenFromAuth) {
      delete config.headers.Authorization;
      return config;
    }
    try {
      const token = await getAccessTokenFromAuth();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      } else {
        delete config.headers.Authorization;
      }
    } catch {
      delete config.headers.Authorization;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      getAccessTokenFromAuth
    ) {
      original._retry = true;
      try {
        const token = await getAccessTokenFromAuth();
        if (token) {
          original.headers.Authorization = `Bearer ${token}`;
          return api(original);
        }
      } catch {
        /* fall through */
      }
    }
    return Promise.reject(error);
  }
);

// ---- API Service Methods ----

// Users (current user profile + role)
export const usersApi = {
  getMe: () => api.get<User>('/users/me'),
  updateMe: (
    data: Partial<
      Pick<
        User,
        | 'name'
        | 'picture'
        | 'disciplines'
        | 'disciplineTasks'
        | 'availability'
        | 'bio'
        | 'notificationPreferences'
      >
    > & { payoutPreference?: User['payoutPreference'] | null }
  ) => api.put<User>('/users/me', data),
  // Admin only
  getAll: () => api.get<User[]>('/users'),
  addByEmail: (email: string) =>
    api.post<User>('/users/add-by-email', { email }),
  inviteClient: (email: string, clientId: string) =>
    api.post<User>('/users/invite-client', { email, clientId }),
  update: (
    id: string,
    data: Partial<Pick<User, 'role' | 'status' | 'earnedRates' | 'w9OnFile'>> & {
      payoutPreference?: User['payoutPreference'] | null;
    }
  ) =>
    api.put<User>(`/users/${id}`, data),
  delete: (id: string) => api.delete<{ message: string }>(`/users/${id}`),
};

// Clients
export const clientsApi = {
  getAll: () => api.get<Client[]>('/clients'),
  getOne: (id: string) => api.get<Client>(`/clients/${id}`),
  create: (data: Partial<Client>) => api.post<Client>('/clients', data),
  update: (id: string, data: Partial<Client> & { calendarColor?: string | null }) =>
    api.put<Client>(`/clients/${id}`, data),
  setPinned: (id: string, pinned: boolean) =>
    api.patch<Client>(`/clients/${id}/pin`, { pinned }),
  delete: (id: string) => api.delete(`/clients/${id}`),
};

// Projects
export const projectsApi = {
  getAll: (params?: {
    status?: ProjectStatus | 'ALL';
    search?: string;
    sort?: string;
    clientId?: string;
  }) => api.get<Project[]>('/projects', { params }),
  get: (id: string) => api.get<Project>(`/projects/${id}`),
  getCounts: () => api.get<ProjectCounts>('/projects/counts'),
  getByClient: (clientId: string) =>
    api.get<Project[]>(`/projects/client/${clientId}`),
  create: (data: Partial<Project>) => api.post<Project>('/projects', data),
  update: (id: string, data: Partial<Project>) =>
    api.put<Project>(`/projects/${id}`, data),
  archive: (id: string) => api.put<Project>(`/projects/${id}/archive`),
  delete: (id: string) => api.delete(`/projects/${id}`),
  getBudgetBurn: (params: {
    projectIds: string[];
    startDate?: string;
    endDate?: string;
  }) => {
    const { projectIds, startDate, endDate } = params;
    return api.get<ProjectBudgetBurnResponse>('/projects/budget-burn', {
      params: {
        projectIds: projectIds.join(','),
        startDate,
        endDate,
      },
    });
  },
};

// Task Types
export const taskTypesApi = {
  getAll: () => api.get<TaskType[]>('/task-types'),
  create: (data: Partial<TaskType>) =>
    api.post<TaskType>('/task-types', data),
  update: (id: string, data: Partial<TaskType>) =>
    api.put<TaskType>(`/task-types/${id}`, data),
  delete: (id: string) => api.delete(`/task-types/${id}`),
  seedDefaults: () => api.post<TaskType[]>('/task-types/seed'),
};

// Project Tasks
export const projectTasksApi = {
  getAll: (params?: { projectId?: string; scope?: 'all' | 'client-only' | 'internal-only' }) =>
    api.get<ProjectTask[]>('/project-tasks', { params }),
  getOne: (id: string) => api.get<ProjectTask>(`/project-tasks/${id}`),
  create: (data: {
    projectId: string;
    title: string;
    description?: string;
    status?: string;
    estimatedHours?: number;
    clientVisible?: boolean;
    assigneeAuth0Id?: string;
  }) => api.post<ProjectTask>('/project-tasks', data),
  update: (id: string, data: Partial<ProjectTask>) =>
    api.put<ProjectTask>(`/project-tasks/${id}`, data),
  updateStatus: (id: string, status: string) =>
    api.patch<ProjectTask>(`/project-tasks/${id}/status`, { status }),
  reorder: (projectId: string, taskIds: string[]) =>
    api.put<ProjectTask[]>('/project-tasks/reorder', { projectId, taskIds }),
  delete: (id: string) => api.delete(`/project-tasks/${id}`),
};

export const todoApi = {
  getAll: () => api.get<TodoListResponse>('/todo'),
  add: (data: { kind: 'PROJECT'; projectId: string } | { kind: 'TASK'; projectTaskId: string }) =>
    api.post<TodoItem>('/todo', data),
  remove: (id: string) => api.delete(`/todo/${id}`),
  reorder: (ids: string[]) => api.put<TodoListResponse>('/todo/reorder', { ids }),
};

// Time Entries
export const timeEntriesApi = {
  getAll: (params?: {
    startDate?: string;
    endDate?: string;
    projectId?: string;
    projectIds?: string[];
    billingStatus?: 'unbilled' | 'paid' | 'all';
    userIds?: string[];
  }) => api.get<TimeEntry[]>('/time-entries', { params }),
  getByIds: (ids: string[]) => api.post<TimeEntry[]>('/time-entries/by-ids', { ids }),
  getActive: () => api.get<TimeEntry | null>('/time-entries/active'),
  start: (data: {
    projectId: string;
    taskTypeId: string;
    projectTaskId?: string;
    description?: string;
    blockId?: string;
  }) => api.post<TimeEntry>('/time-entries/start', data),
  stop: () => api.post<TimeEntry>('/time-entries/stop'),
  continue: (id: string) => api.post<TimeEntry>(`/time-entries/${id}/continue`),
  create: (data: {
    projectId: string;
    taskTypeId: string;
    projectTaskId?: string;
    description?: string;
    startTime: string;
    endTime?: string;
    duration?: number;
    blockId?: string;
    userId?: string;
  }) => api.post<TimeEntry>('/time-entries', data),
  update: (id: string, data: Partial<TimeEntry>) =>
    api.put<TimeEntry>(`/time-entries/${id}`, data),
  delete: (id: string) => api.delete(`/time-entries/${id}`),
};

// Block Time (admin only)
export const timeBlocksApi = {
  getAll: (params: {
    start: string;
    end: string;
    projectIds?: string[];
    kinds?: string[];
  }) => api.get<ExpandedTimeBlock[]>('/time-blocks', { params }),
  getOne: (id: string) => api.get(`/time-blocks/${id}`),
  create: (data: {
    title: string;
    startTime: string;
    endTime: string;
    kind?: string;
    projectId?: string;
    taskTypeId?: string;
    projectTaskId?: string;
    colorHint?: string;
    recurrenceRule?: string;
    notes?: string;
  }) => api.post('/time-blocks', data),
  update: (
    id: string,
    data: Partial<{
      title: string;
      startTime: string;
      endTime: string;
      kind: string;
      projectId: string | null;
      taskTypeId: string | null;
      projectTaskId: string | null;
      colorHint: string;
      recurrenceRule: string;
      notes: string;
      exceptionDates: string[];
    }>
  ) => api.patch(`/time-blocks/${id}`, data),
  delete: (id: string) => api.delete(`/time-blocks/${id}`),
  launch: (id: string, body?: { description?: string }) =>
    api.post<{ timeEntry: TimeEntry; block: unknown }>(`/time-blocks/${id}/launch`, body ?? {}),
};

// Member personal block time (assigned projects/tasks only)
export const memberTimeBlocksApi = {
  getAll: (params: {
    start: string;
    end: string;
    projectIds?: string[];
    kinds?: string[];
  }) => api.get<ExpandedTimeBlock[]>('/member/time-blocks', { params }),
  create: (data: {
    title: string;
    startTime: string;
    endTime: string;
    kind?: string;
    projectId?: string;
    taskTypeId?: string;
    projectTaskId?: string;
    colorHint?: string;
    recurrenceRule?: string;
    notes?: string;
  }) => api.post('/member/time-blocks', data),
  update: (
    id: string,
    data: Partial<{
      title: string;
      startTime: string;
      endTime: string;
      kind: string;
      projectId: string | null;
      taskTypeId: string | null;
      projectTaskId: string | null;
      colorHint: string;
      recurrenceRule: string;
      notes: string;
      exceptionDates: string[];
    }>
  ) => api.patch(`/member/time-blocks/${id}`, data),
  delete: (id: string) => api.delete(`/member/time-blocks/${id}`),
  launch: (id: string, body?: { description?: string }) =>
    api.post<{ timeEntry: TimeEntry; block: unknown }>(
      `/member/time-blocks/${id}/launch`,
      body ?? {}
    ),
};

// Line Items (fixed-cost charges)
export const lineItemsApi = {
  getAll: (params?: {
    clientId?: string;
    clientIds?: string[];
    projectId?: string;
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
  }) => api.get<LineItem[]>('/line-items', { params }),
  create: (data: {
    clientId: string;
    projectId?: string;
    description: string;
    amount: number;
    category?: string;
    date: string;
  }) => api.post<LineItem>('/line-items', data),
  update: (id: string, data: Partial<LineItem>) =>
    api.put<LineItem>(`/line-items/${id}`, data),
  delete: (id: string) => api.delete(`/line-items/${id}`),
};

// Filter presets (admin, Pattern A)
export const filterPresetsApi = {
  getAll: (params?: { kind?: 'REPORT' | 'BACKUP' }) =>
    api.get<FilterPreset[]>('/filter-presets', { params }),
  create: (data: FilterPresetPayload) =>
    api.post<FilterPreset>('/filter-presets', data),
  update: (id: string, data: FilterPresetPayload) =>
    api.put<FilterPreset>(`/filter-presets/${id}`, data),
  delete: (id: string) => api.delete(`/filter-presets/${id}`),
};

// Reports
export const reportsApi = {
  generateInvoice: (data: {
    clientId?: string;
    clientIds?: string[];
    projectId?: string;
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
    billingModes?: string[];
    memberAuth0Ids?: string[];
  }) => api.post<Invoice>('/reports/generate-invoice', data),
  getSummary: (params?: { startDate?: string; endDate?: string }) =>
    api.get('/reports/summary', { params }),
  getUnfiledRetainerHours: () =>
    api.get<UnfiledRetainerHoursRow[]>('/reports/unfiled-retainer-hours'),
};

// Export
export const exportApi = {
  csv: (data: {
    clientId?: string;
    clientIds?: string[];
    projectId?: string;
    projectIds?: string[];
    startDate?: string;
    endDate?: string;
    billingModes?: string[];
    memberAuth0Ids?: string[];
    columns?: string[];
    includeEntryDescriptions?: boolean;
  }) =>
    api.post('/export/csv', data, {
      responseType: 'blob',
    }),
  backup: (data?: {
    presetId?: string;
    startDate?: string;
    endDate?: string;
  }) =>
    api.post('/export/backup', data || {}, {
      responseType: 'json',
    }),
};

// Invoices
export const invoicesApi = {
  getAll: (params?: {
    status?: InvoiceStatus | 'ALL';
    clientId?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    documentKind?: InvoiceDocumentKind | 'library' | 'payroll';
    payoutStatus?: PayoutRecordStatus;
  }) => api.get<SavedInvoice[]>('/invoices', { params }),
  getOne: (id: string) => api.get<SavedInvoice>(`/invoices/${id}`),
  getStats: () => api.get<InvoiceStats>('/invoices/stats'),
  getNextNumber: () => api.get<{ invoiceNumber: string }>('/invoices/next-number'),
  create: (data: {
    invoiceNumber?: string;
    clientId?: string;
    projectIds?: string[];
    dateRange: { start: string; end: string };
    items: Invoice['items'];
    subtotal?: number;
    total: number;
    totalHours?: number;
    totalEarned?: number;
    totalMargin?: number;
    timeEntryIds?: string[];
    lineItemIds?: string[];
    notes?: string;
    documentKind?: InvoiceDocumentKind;
    retainerSummary?: Invoice['retainerSummary'];
    payeeName?: string;
    payeeEmail?: string;
    payeeAuth0Id?: string;
  }) => api.post<SavedInvoice>('/invoices', data),
  update: (id: string, data: { invoiceNumber?: string; notes?: string }) =>
    api.put<SavedInvoice>(`/invoices/${id}`, data),
  updateStatus: (id: string, status: InvoiceStatus) =>
    api.patch<SavedInvoice>(`/invoices/${id}/status`, { status }),
  updatePayout: (
    id: string,
    data: {
      status: PayoutRecordStatus;
      method?: PayoutMethod;
      confirmation?: string;
      paidOn?: string;
    }
  ) => api.patch<SavedInvoice>(`/invoices/${id}/payout`, data),
  delete: (id: string) => api.delete<{ message: string }>(`/invoices/${id}`),
  getPaymentLinkConfig: () => api.get<{ enabled: boolean }>('/invoices/payment-link-config'),
  createPaymentLink: (id: string) =>
    api.post<SavedInvoice>(`/invoices/${id}/create-payment-link`),
};

// Proposals (admin)
export const proposalsApi = {
  getAll: (params?: {
    status?: ProposalStatus | 'ALL';
    clientId?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
  }) => api.get<SavedProposal[]>('/proposals', { params }),
  getOne: (id: string) => api.get<SavedProposal>(`/proposals/${id}`),
  getStats: () => api.get<ProposalStats>('/proposals/stats'),
  getNextNumber: () => api.get<{ proposalNumber: string }>('/proposals/next-number'),
  create: (data: {
    title?: string;
    clientId: string;
    projectId?: string;
    proposalDate?: string;
    accentSnapshot?: Partial<ThemeColors>;
    introduction?: string;
    challenge?: string;
    solution?: string;
    assumptions?: string;
    phases?: ProposalPhase[];
    investment?: Partial<ProposalInvestment>;
    investmentSyncPhases?: boolean;
    terms?: string;
    sourceMarkdown?: string;
  }) => api.post<SavedProposal>('/proposals', data),
  update: (
    id: string,
    data: Partial<{
      title: string;
      clientId: string;
      projectId: string | null;
      proposalDate: string;
      proposalNumber: string;
      introduction: string;
      challenge: string;
      solution: string;
      assumptions: string;
      phases: ProposalPhase[];
      investment: Partial<ProposalInvestment>;
      investmentSyncPhases: boolean;
      terms: string;
      accentSnapshot: Partial<ThemeColors>;
      sourceMarkdown: string;
      refreshCompanyInfo: boolean;
    }>
  ) => api.patch<SavedProposal>(`/proposals/${id}`, data),
  updateStatus: (id: string, status: ProposalStatus) =>
    api.patch<SavedProposal>(`/proposals/${id}/status`, { status }),
  delete: (id: string) => api.delete<{ message: string }>(`/proposals/${id}`),
};

// Portfolio (admin - authenticated)
export const portfolioApi = {
  getAll: () => api.get<PortfolioProject[]>('/portfolio'),
  getOne: (id: string) => api.get<PortfolioProject>(`/portfolio/${id}`),
  create: (data: Partial<PortfolioProject>) =>
    api.post<PortfolioProject>('/portfolio', data),
  update: (id: string, data: Partial<PortfolioProject>) =>
    api.put<PortfolioProject>(`/portfolio/${id}`, data),
  delete: (id: string) => api.delete(`/portfolio/${id}`),
  togglePublish: (id: string) =>
    api.patch<PortfolioProject>(`/portfolio/${id}/publish`),
  toggleFeature: (id: string) =>
    api.patch<PortfolioProject>(`/portfolio/${id}/feature`),
  reorder: (projectIds: string[]) =>
    api.put<PortfolioProject[]>('/portfolio/reorder', { projectIds }),
  seed: (projects: Partial<PortfolioProject>[]) =>
    api.post<PortfolioProject[]>('/portfolio/seed', { projects }),
};

// Portfolio (public - unauthenticated)
export const portfolioPitchApi = {
  getAll: () => api.get<PortfolioPitch[]>('/portfolio-pitches'),
  create: (data: {
    title: string;
    slug: string;
    summary: string;
    projectIds: string[];
    published: boolean;
  }) => api.post<PortfolioPitch>('/portfolio-pitches', data),
  update: (
    id: string,
    data: {
      title: string;
      slug: string;
      summary: string;
      projectIds: string[];
      published: boolean;
    }
  ) => api.put<PortfolioPitch>(`/portfolio-pitches/${id}`, data),
  delete: (id: string) => api.delete(`/portfolio-pitches/${id}`),
};

export const portfolioPitchPublicApi = {
  getBySlug: (slug: string) =>
    publicApi.get<PublicPortfolioPitch>(`/portfolio-pitches/public/${slug}`),
};

export const portfolioPublicApi = {
  getAll: () => api.get<PortfolioProject[]>('/portfolio/public'),
  getFeatured: () => api.get<PortfolioProject[]>('/portfolio/public/featured'),
  getBySlug: (slug: string) =>
    api.get<PortfolioProject>(`/portfolio/public/${slug}`),
};

// Leads (admin - authenticated)
export const leadsApi = {
  getAll: (params?: {
    status?: LeadStatus | 'ALL';
    priority?: LeadPriority;
    search?: string;
    sort?: string;
  }) => api.get<Lead[]>('/leads', { params }),
  getOne: (id: string) => api.get<Lead>(`/leads/${id}`),
  getStats: () => api.get<LeadStats>('/leads/stats'),
  update: (id: string, data: Partial<Lead>) =>
    api.put<Lead>(`/leads/${id}`, data),
  addNote: (id: string, text: string) =>
    api.post<Lead>(`/leads/${id}/notes`, { text }),
  convert: (
    id: string,
    data: ConvertLeadPayload
  ) =>
    api.post<{ message: string; lead: Lead; client: Client; project: Project }>(
      `/leads/${id}/convert`,
      data
    ),
  delete: (id: string) => api.delete(`/leads/${id}`),
};

// Leads (public - unauthenticated)
export const leadsPublicApi = {
  submit: (data: {
    confidence: string;
    projectType?: string;
    description?: string;
    budget?: string;
    timeline?: string;
    name: string;
    email: string;
    company?: string;
    message?: string;
    responses?: Record<string, unknown>;
    intakeFormId?: string;
    intakeFormVersion?: number;
  }) =>
    publicApi.post<{ message: string; leadId: string }>('/leads/public', data),
  uploadAttachments: (leadId: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    return publicApi.post<{ message: string; attachments: IntakeAttachment[] }>(
      `/leads/public/${leadId}/attachments`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
  },
};

// Intake forms (admin)
export const intakeFormsApi = {
  getAll: () => api.get<IntakeForm[]>('/intake-forms'),
  getDefault: () => api.get<IntakeForm>('/intake-forms/default'),
  getOne: (id: string) => api.get<IntakeForm>(`/intake-forms/${id}`),
  update: (id: string, data: UpdateIntakeFormPayload) =>
    api.put<IntakeForm>(`/intake-forms/${id}`, data),
  publish: (id: string) => api.post<IntakeForm>(`/intake-forms/${id}/publish`),
};

// Intake forms (public)
export const intakeFormsPublicApi = {
  getPublished: (slug = 'default') =>
    publicApi.get<PublicIntakeForm>('/intake-forms/public', {
      params: { slug },
    }),
};

// Uploads
export interface UploadedFile {
  filename: string;
  originalName: string;
  mimetype: string;
  size: number;
  url: string;
}

export const uploadsApi = {
  uploadSingle: (projectSlug: string, file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post<UploadedFile>(`/uploads/portfolio/${projectSlug}/single`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  uploadMultiple: (projectSlug: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return api.post<{ message: string; files: UploadedFile[] }>(
      `/uploads/portfolio/${projectSlug}`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
  },
  listFiles: (projectSlug: string) =>
    api.get<{ files: { filename: string; url: string; size: number; modified: string }[] }>(
      `/uploads/portfolio/${projectSlug}`
    ),
  deleteFile: (projectSlug: string, filename: string) =>
    api.delete(`/uploads/portfolio/${projectSlug}/${filename}`),
};

// Site Config (admin - authenticated)
export const siteConfigApi = {
  get: () => api.get<SiteConfig>('/site-config'),
  updateColors: (colors: ThemeColors) =>
    api.put<SiteConfig>('/site-config/colors', { colors }),
  updateCompany: (data: {
    companyName?: string;
    companyAddress?: string;
    companyPhone?: string;
    companyEmail?: string;
  }) => api.put<SiteConfig>('/site-config/company', data),
  updateDisciplines: (disciplines: DisciplineDefinition[]) =>
    api.put<SiteConfig>('/site-config/disciplines', { disciplines }),
  reset: () => api.put<SiteConfig>('/site-config/reset'),
  savePalette: (name: string, colors: ThemeColors) =>
    api.post<SiteConfig>('/site-config/palettes', { name, colors }),
  renamePalette: (paletteId: string, name: string) =>
    api.put<SiteConfig>(`/site-config/palettes/${paletteId}`, { name }),
  deletePalette: (paletteId: string) =>
    api.delete<SiteConfig>(`/site-config/palettes/${paletteId}`),
};

// Admin dashboard aggregates
export const dashboardApi = {
  getAdminSummary: (params?: DashboardPeriodParams) =>
    api.get<AdminDashboardSummary>('/dashboard/admin-summary', { params }),
  getPipeline: () => api.get<DashboardPipelineResponse>('/dashboard/pipeline'),
  getCapacity: (params?: Pick<DashboardPeriodParams, 'weekStart' | 'weekEnd'>) =>
    api.get<DashboardCapacityResponse>('/dashboard/capacity', { params }),
};

export const insightsApi = {
  getSummary: (params?: {
    start?: string;
    end?: string;
    clientIds?: string;
    projectIds?: string;
  }) => api.get<InsightSummary>('/insights', { params }),
  getDetail: (params: {
    module: 'unbilled' | 'rates' | 'open';
    bucket?: string;
    start?: string;
    end?: string;
    clientIds?: string;
    projectIds?: string;
  }) => api.get<InsightDetail>('/insights/detail', { params }),
  relink: (invoiceId: string) =>
    api.post<InsightRelinkResult>('/insights/relink', { invoiceId }),
  listSaved: (projectId?: string) =>
    api.get<SavedInsight[]>('/insights/saved', {
      params: projectId ? { projectId } : undefined,
    }),
  createSaved: (data: SavedInsightPayload) =>
    api.post<SavedInsight>('/insights/saved', data),
  updateSaved: (id: string, data: SavedInsightPayload) =>
    api.put<SavedInsight>(`/insights/saved/${id}`, data),
  deleteSaved: (id: string) => api.delete(`/insights/saved/${id}`),
};

// Project messages (admin/member on Projects page)
export const projectMessagesApi = {
  list: (projectId: string) =>
    api.get<ProjectMessage[]>(`/projects/${projectId}/messages`),
  markRead: (projectId: string) =>
    api.post<{ lastReadAt: string }>(`/projects/${projectId}/messages/read`),
  create: (
    projectId: string,
    data: {
      body: string;
      clientVisible?: boolean;
      projectTaskId?: string;
      replyToMessageId?: string;
      notifyMode?: ProjectMessage['notifyMode'];
      mentionedAuth0Ids?: string[];
    }
  ) => api.post<ProjectMessage>(`/projects/${projectId}/messages`, data),
  updateVisibility: (projectId: string, messageId: string, clientVisible: boolean) =>
    api.patch<ProjectMessage>(`/projects/${projectId}/messages/${messageId}`, {
      clientVisible,
    }),
};

export const projectTaskSuggestionsApi = {
  list: (projectId: string) =>
    api.get<ProjectTaskSuggestion[]>(`/projects/${projectId}/task-suggestions`),
  approve: (
    projectId: string,
    suggestionId: string,
    data?: {
      title?: string;
      description?: string;
      clientVisible?: boolean;
      assigneeAuth0Id?: string;
      estimatedHours?: number;
    }
  ) =>
    api.post<{ suggestion: ProjectTaskSuggestion; task: ProjectTask }>(
      `/projects/${projectId}/task-suggestions/${suggestionId}/approve`,
      data || {}
    ),
  decline: (projectId: string, suggestionId: string) =>
    api.post<ProjectTaskSuggestion>(
      `/projects/${projectId}/task-suggestions/${suggestionId}/decline`
    ),
};

export const projectDocumentsApi = {
  list: (projectId: string) =>
    api.get<ProjectDocumentsResponse>(`/projects/${projectId}/documents`),
  create: (projectId: string, title: string) =>
    api.post<ProjectDocument>(`/projects/${projectId}/documents`, { title }),
  retryAccess: (projectId: string) =>
    api.post<{ grants: NonNullable<ProjectDocumentsResponse['grants']> }>(
      `/projects/${projectId}/documents/access/retry`
    ),
};

export const projectAssetsApi = {
  list: (projectId: string) =>
    api.get<ProjectAsset[]>(`/projects/${projectId}/assets`),
  upload: (projectId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post<ProjectAsset>(`/projects/${projectId}/assets`, formData);
  },
  updateVisibility: (projectId: string, assetId: string, clientVisible: boolean) =>
    api.patch<ProjectAsset>(`/projects/${projectId}/assets/${assetId}`, {
      clientVisible,
    }),
  remove: (projectId: string, assetId: string) =>
    api.delete(`/projects/${projectId}/assets/${assetId}`),
};

// Client portal
export const portalApi = {
  getDashboard: () => api.get<PortalDashboardResponse>('/portal/dashboard'),
  getProjects: (params?: { status?: ProjectStatus | 'ALL' }) =>
    api.get<PortalProjectsResponse>('/portal/projects', { params }),
  getProject: (id: string) =>
    api.get<PortalProjectDetailResponse>(`/portal/projects/${id}`),
  getMessages: (projectId: string) =>
    api.get<ProjectMessage[]>(`/portal/projects/${projectId}/messages`),
  markMessagesRead: (projectId: string) =>
    api.post<{ lastReadAt: string }>(`/portal/projects/${projectId}/messages/read`),
  postMessage: (
    projectId: string,
    body: string,
    meta?: { projectTaskId?: string; replyToMessageId?: string }
  ) =>
    api.post<ProjectMessage>(`/portal/projects/${projectId}/messages`, {
      body,
      projectTaskId: meta?.projectTaskId,
      replyToMessageId: meta?.replyToMessageId,
    }),
  getAssets: (projectId: string) =>
    api.get<ProjectAsset[]>(`/portal/projects/${projectId}/assets`),
  uploadAsset: (projectId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post<ProjectAsset>(`/portal/projects/${projectId}/assets`, formData);
  },
  deleteAsset: (projectId: string, assetId: string) =>
    api.delete(`/portal/projects/${projectId}/assets/${assetId}`),
  getDocuments: (projectId: string) =>
    api.get<ProjectDocumentsResponse>(`/portal/projects/${projectId}/documents`),
  createDocument: (projectId: string, title: string) =>
    api.post<ProjectDocument>(`/portal/projects/${projectId}/documents`, { title }),
  getTaskSuggestions: (projectId: string) =>
    api.get<ProjectTaskSuggestion[]>(`/portal/projects/${projectId}/task-suggestions`),
  createTaskSuggestion: (
    projectId: string,
    data: { title: string; description?: string }
  ) =>
    api.post<ProjectTaskSuggestion>(
      `/portal/projects/${projectId}/task-suggestions`,
      data
    ),
};

export interface ExpenseWritePayload {
  date: string;
  amount?: number;
  category: ExpenseCategory;
  vendor?: string;
  description: string;
  deductiblePercent?: number;
  travelKind?: TravelKind;
  homeOfficeTreatment?: HomeOfficeTreatment;
  miles?: number;
  mileageFrom?: string;
  mileageTo?: string;
  countsToward1099?: boolean;
  payeeAuth0Id?: string;
  reimbursedClientId?: string;
}

export interface SubscriptionWritePayload {
  vendor: string;
  amount: number;
  cadence: SubscriptionCadence;
  billMonth?: number;
  startDate: string;
  endDate?: string;
  notes?: string;
  deductiblePercent?: number;
  category: ExpenseCategory;
  homeOfficeTreatment?: HomeOfficeTreatment;
  overrides?: ExpenseSubscriptionOverride[];
}

export const expensesApi = {
  summary: (params: { year: number; startDate: string; endDate: string; timeZone: string }) =>
    api.get<ExpenseSummary>('/expenses/summary', { params }),
  list: (params?: { startDate?: string; endDate?: string; category?: ExpenseCategory }) =>
    api.get<BusinessExpense[]>('/expenses', { params }),
  create: (data: ExpenseWritePayload) => api.post<BusinessExpense>('/expenses', data),
  update: (id: string, data: Partial<ExpenseWritePayload>) =>
    api.put<BusinessExpense>(`/expenses/${id}`, data),
  delete: (id: string) => api.delete(`/expenses/${id}`),
  uploadReceipt: (id: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post<BusinessExpense>(`/expenses/${id}/receipt`, formData);
  },
  deleteReceipt: (id: string) => api.delete<BusinessExpense>(`/expenses/${id}/receipt`),
  listSubscriptions: () => api.get<ExpenseSubscription[]>('/expenses/subscriptions'),
  createSubscription: (data: SubscriptionWritePayload) =>
    api.post<ExpenseSubscription>('/expenses/subscriptions', data),
  updateSubscription: (id: string, data: Partial<SubscriptionWritePayload>) =>
    api.put<ExpenseSubscription>(`/expenses/subscriptions/${id}`, data),
  deleteSubscription: (id: string) => api.delete(`/expenses/subscriptions/${id}`),
  listRetirement: (params?: { startDate?: string; endDate?: string }) =>
    api.get<RetirementContribution[]>('/expenses/retirement', { params }),
  createRetirement: (data: {
    date: string;
    amount: number;
    account: RetirementAccount;
    notes?: string;
  }) => api.post<RetirementContribution>('/expenses/retirement', data),
  updateRetirement: (
    id: string,
    data: Partial<{ date: string; amount: number; account: RetirementAccount; notes?: string }>
  ) => api.put<RetirementContribution>(`/expenses/retirement/${id}`, data),
  deleteRetirement: (id: string) => api.delete(`/expenses/retirement/${id}`),
  listOutsideCash: (params?: { startDate?: string; endDate?: string }) =>
    api.get<OutsideIncome[]>('/expenses/outside-cash', { params }),
  createOutsideCash: (data: { date: string; amount: number; description: string; payer?: string }) =>
    api.post<OutsideIncome>('/expenses/outside-cash', data),
  updateOutsideCash: (
    id: string,
    data: Partial<{ date: string; amount: number; description: string; payer?: string }>
  ) => api.put<OutsideIncome>(`/expenses/outside-cash/${id}`, data),
  deleteOutsideCash: (id: string) => api.delete(`/expenses/outside-cash/${id}`),
  updateSettings: (data: ExpenseSettingsUpdate) => api.put('/expenses/settings', data),
};

// Member hub (member + admin dogfooding)
export const memberApi = {
  getDashboard: (params?: Pick<DashboardPeriodParams, 'todayStart' | 'todayEnd' | 'weekStart' | 'weekEnd'>) =>
    api.get<MemberDashboardResponse>('/member/dashboard', { params }),
  getProjects: () => api.get<Project[]>('/member/projects'),
  getDisciplines: () => api.get<DisciplineDefinition[]>('/member/disciplines'),
};

// Site Config (public - unauthenticated)
export const siteConfigPublicApi = {
  getColors: () =>
    axios.get<ThemeColors>(`${API_URL}/site-config/public`),
};

export default api;
