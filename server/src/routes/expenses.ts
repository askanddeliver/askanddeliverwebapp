import { Router, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import {
  checkJwt,
  AuthRequest,
  extractUserId,
  requireAdmin,
  getWorkspaceOwnerId,
} from '../middleware/auth';
import { asyncHandler, createError } from '../middleware/errorHandler';
import {
  BusinessExpense,
  Client,
  ExpenseSubscription,
  ExpenseYearSettings,
  Invoice,
  OutsideIncome,
  RetirementContribution,
  User,
} from '../models';
import { payableDocumentKindMatch } from '../utils/invoiceKinds';
import { parseDateStart } from '../utils/calculations';
import { clientPrimaryName } from '../utils/clientDisplay';
import {
  defaultDeductiblePercent,
  isExpenseCategory,
  isHomeOfficeTreatment,
  isRetirementAccount,
  type HomeOfficeTreatment,
  isSubscriptionCadence,
  isSubscriptionCategory,
  isTravelKind,
  SUMMARY_EXPENSE_STATUSES,
  type ExpenseCategory,
  type SubscriptionCadence,
} from '../utils/expenseCategories';
import {
  buildExpenseSummary,
  defaultMileageBands,
  isValidTimeZone,
  type MileageBand,
  type SummaryExpenseInput,
  type SummarySubscriptionInput,
} from '../utils/expenseSummary';
import {
  destroyCloudinaryUpload,
  uploadBufferToCloudinary,
  type CloudinaryResourceType,
} from '../lib/cloudinaryUpload';

const router = Router();

router.use(checkJwt);
router.use(requireAdmin);

const RECEIPT_MAX_BYTES = 15 * 1024 * 1024;
const RECEIPT_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf']);
const RECEIPT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

const receiptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: RECEIPT_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split('.').pop()?.toLowerCase() || '';
    if (RECEIPT_EXT.has(ext) && (RECEIPT_MIMES.has(file.mimetype) || file.mimetype === 'application/octet-stream')) {
      cb(null, true);
      return;
    }
    cb(new Error('Receipt must be a JPEG, PNG, GIF, WebP, or PDF'));
  },
});

function receiptUploader(req: AuthRequest, res: Response, next: (err?: unknown) => void) {
  receiptUpload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    const multerErr = err as { code?: string; message?: string };
    if (multerErr.code === 'LIMIT_FILE_SIZE') {
      next(createError('Receipt is too large (max 15 MB)', 400));
      return;
    }
    next(createError(multerErr.message || 'Upload failed', 400));
  });
}

async function requireWorkspace(req: AuthRequest): Promise<{ userId: string; actorId: string }> {
  const actorId = extractUserId(req);
  if (!actorId) throw createError('Unauthorized', 401);
  const userId = await getWorkspaceOwnerId(req);
  if (!userId) throw createError('No workspace found', 403);
  return { userId, actorId };
}

function assertObjectId(id: string): void {
  if (!mongoose.Types.ObjectId.isValid(id)) throw createError('Not found', 404);
}

function requireText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw createError(`${label} is required`, 400);
  const trimmed = value.trim();
  if (trimmed.length > max) throw createError(`${label} is too long`, 400);
  return trimmed;
}

function optionalText(value: unknown, label: string, max: number): string | undefined {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string') throw createError(`${label} must be text`, 400);
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) throw createError(`${label} is too long`, 400);
  return trimmed;
}

function requireFinite(value: unknown, label: string): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) throw createError(`${label} must be a number`, 400);
  return n;
}

function requirePercent(value: unknown, label: string): number {
  const n = requireFinite(value, label);
  if (n < 0 || n > 100) throw createError(`${label} must be between 0 and 100`, 400);
  return Math.round(n * 100) / 100;
}

function requireDate(value: unknown, label: string): Date {
  if (typeof value !== 'string' || !value.trim()) throw createError(`${label} is required`, 400);
  const date = parseDateStart(value.trim());
  if (Number.isNaN(date.getTime())) throw createError(`${label} is invalid`, 400);
  return date;
}

function optionalDate(value: unknown, label: string): Date | undefined {
  if (value == null || value === '') return undefined;
  return requireDate(value, label);
}

function parseYear(value: unknown): number {
  const year = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw createError('Year must be between 2000 and 2100', 400);
  }
  return year;
}

function parseCategory(value: unknown): ExpenseCategory {
  if (!isExpenseCategory(value)) throw createError('Category is invalid', 400);
  return value;
}

function parseMileageBands(value: unknown): MileageBand[] {
  if (!Array.isArray(value)) throw createError('Mileage rates must be a list', 400);
  if (value.length > 6) throw createError('At most 6 mileage rates per year', 400);
  const bands: MileageBand[] = value.map((raw) => {
    if (!raw || typeof raw !== 'object') throw createError('Mileage rate is invalid', 400);
    const band = raw as Record<string, unknown>;
    const startMonth = requireFinite(band.startMonth, 'Mileage rate month');
    const startDay = requireFinite(band.startDay, 'Mileage rate day');
    const centsPerMile = requireFinite(band.centsPerMile, 'Cents per mile');
    if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) {
      throw createError('Mileage rate month must be 1–12', 400);
    }
    if (!Number.isInteger(startDay) || startDay < 1 || startDay > 31) {
      throw createError('Mileage rate day must be 1–31', 400);
    }
    if (centsPerMile < 0 || centsPerMile > 500) {
      throw createError('Cents per mile must be between 0 and 500', 400);
    }
    return { startMonth, startDay, centsPerMile: Math.round(centsPerMile * 1000) / 1000 };
  });
  const keys = new Set(bands.map((band) => `${band.startMonth}-${band.startDay}`));
  if (keys.size !== bands.length) throw createError('Mileage rates share a start date', 400);
  bands.sort((a, b) => a.startMonth - b.startMonth || a.startDay - b.startDay);
  return bands;
}

function parseOverrides(value: unknown) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw createError('Overrides must be a list', 400);
  if (value.length > 240) throw createError('Too many month overrides', 400);
  const byKey = new Map<string, { year: number; month: number; skipped: boolean; amount?: number }>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') throw createError('Override is invalid', 400);
    const row = raw as Record<string, unknown>;
    const year = parseYear(row.year);
    const month = requireFinite(row.month, 'Override month');
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw createError('Override month must be 1–12', 400);
    }
    const skipped = row.skipped === true;
    let amount: number | undefined;
    if (row.amount != null && row.amount !== '') {
      amount = requireFinite(row.amount, 'Override amount');
    }
    byKey.set(`${year}-${month}`, { year, month, skipped, amount });
  }
  return [...byKey.values()];
}

function applyExpenseFields(
  expense: InstanceType<typeof BusinessExpense>,
  body: Record<string, unknown>,
  partial: boolean
) {
  const category = body.category === undefined && partial
    ? expense.category
    : parseCategory(body.category);

  if (body.date !== undefined || !partial) expense.date = requireDate(body.date, 'Date');
  if (body.vendor !== undefined || !partial) expense.vendor = optionalText(body.vendor, 'Vendor', 200);
  if (body.description !== undefined || !partial) {
    expense.description = requireText(body.description, category === 'MILEAGE' ? 'Purpose' : 'Description', 500);
  }
  if (body.deductiblePercent !== undefined || !partial) {
    expense.deductiblePercent = body.deductiblePercent == null || body.deductiblePercent === ''
      ? defaultDeductiblePercent(category)
      : requirePercent(body.deductiblePercent, 'Deductible percent');
  } else if (body.category !== undefined && body.deductiblePercent === undefined) {
    // Keep the stored percent when only the category changes.
  }

  if (category === 'MILEAGE') {
    const milesSource = body.miles !== undefined || !partial ? body.miles : expense.miles;
    const miles = requireFinite(milesSource, 'Miles');
    if (miles < 0) throw createError('Miles cannot be negative', 400);
    expense.miles = Math.round(miles * 100) / 100;
    expense.amount = 0;
    expense.mileageFrom = body.mileageFrom !== undefined || !partial
      ? optionalText(body.mileageFrom, 'From', 120)
      : expense.mileageFrom;
    expense.mileageTo = body.mileageTo !== undefined || !partial
      ? optionalText(body.mileageTo, 'To', 120)
      : expense.mileageTo;
    expense.travelKind = undefined;
    expense.homeOfficeTreatment = undefined;
  } else {
    const amountSource = body.amount !== undefined || !partial ? body.amount : expense.amount;
    expense.amount = requireFinite(amountSource, 'Amount');
    expense.miles = undefined;
    expense.mileageFrom = undefined;
    expense.mileageTo = undefined;
  }

  if (category === 'TRAVEL') {
    const kind = body.travelKind !== undefined || !partial ? body.travelKind : expense.travelKind;
    if (!isTravelKind(kind)) throw createError('Travel type is required', 400);
    expense.travelKind = kind;
  } else {
    expense.travelKind = undefined;
  }

  if (category === 'HOME_OFFICE') {
    const treatment = body.homeOfficeTreatment !== undefined || !partial
      ? body.homeOfficeTreatment
      : expense.homeOfficeTreatment;
    if (!isHomeOfficeTreatment(treatment)) {
      throw createError('Home office costs are indirect or direct', 400);
    }
    expense.homeOfficeTreatment = treatment;
  } else {
    expense.homeOfficeTreatment = undefined;
  }

  expense.category = category;
  expense.status = 'RECORDED';
}

async function applyLinkedFields(
  expense: InstanceType<typeof BusinessExpense>,
  body: Record<string, unknown>,
  partial: boolean,
  userId: string
) {
  if (body.countsToward1099 !== undefined || !partial) {
    expense.countsToward1099 = body.countsToward1099 === true;
  }
  if (!expense.countsToward1099) {
    expense.payeeAuth0Id = undefined;
  } else if (body.payeeAuth0Id !== undefined || !partial) {
    const payeeAuth0Id = optionalText(body.payeeAuth0Id, 'Payee', 200);
    if (!payeeAuth0Id) {
      expense.payeeAuth0Id = undefined;
    } else {
      const member = await User.findOne({
        auth0Id: payeeAuth0Id,
        role: { $in: ['admin', 'member'] },
        $or: [{ auth0Id: userId }, { workspaceOwnerId: userId }],
      }).select('_id');
      if (!member) throw createError('Payee is not on this team', 400);
      expense.payeeAuth0Id = payeeAuth0Id;
    }
  }
  if (expense.category === 'MILEAGE' || expense.category === 'HOME_OFFICE') {
    expense.countsToward1099 = false;
    expense.payeeAuth0Id = undefined;
  }
  if (expense.countsToward1099 && !expense.vendor?.trim()) {
    throw createError('A 1099 payee needs a vendor name', 400);
  }

  if (body.reimbursedClientId !== undefined || !partial) {
    const raw = body.reimbursedClientId;
    if (raw == null || raw === '') {
      expense.reimbursedClientId = undefined;
    } else {
      const id = String(raw);
      if (!mongoose.Types.ObjectId.isValid(id)) throw createError('Client is invalid', 400);
      const client = await Client.findOne({ _id: id, userId }).select('_id');
      if (!client) throw createError('Client not found', 404);
      expense.reimbursedClientId = client._id;
    }
  }
  if (expense.category === 'MILEAGE') {
    expense.reimbursedClientId = undefined;
  }
}

function subscriptionFields(body: Record<string, unknown>, partial: boolean, current?: InstanceType<typeof ExpenseSubscription>) {
  const vendor = body.vendor !== undefined || !partial
    ? requireText(body.vendor, 'Vendor', 200)
    : current!.vendor;
  const amount = body.amount !== undefined || !partial
    ? requireFinite(body.amount, 'Amount')
    : current!.amount;
  let cadence: SubscriptionCadence;
  if (body.cadence !== undefined || !partial) {
    if (!isSubscriptionCadence(body.cadence)) {
      throw createError('Cadence must be monthly or annual', 400);
    }
    cadence = body.cadence;
  } else {
    cadence = current!.cadence;
  }
  const category = body.category !== undefined || !partial
    ? parseCategory(body.category ?? 'SOFTWARE')
    : current!.category;
  if (!isSubscriptionCategory(category)) {
    throw createError('Mileage is recorded as individual trips', 400);
  }
  let homeOfficeTreatment: HomeOfficeTreatment | undefined;
  if (category === 'HOME_OFFICE') {
    const treatment = body.homeOfficeTreatment !== undefined || !partial
      ? body.homeOfficeTreatment
      : current?.homeOfficeTreatment;
    if (!isHomeOfficeTreatment(treatment)) {
      throw createError('Home office costs are indirect or direct', 400);
    }
    homeOfficeTreatment = treatment;
  }
  let billMonth = body.billMonth !== undefined || !partial
    ? body.billMonth
    : current?.billMonth;
  if (cadence === 'ANNUAL') {
    const month = requireFinite(billMonth, 'Billing month');
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw createError('Annual plans need a billing month from 1 to 12', 400);
    }
    billMonth = month;
  } else {
    billMonth = undefined;
  }
  const startDate = body.startDate !== undefined || !partial
    ? requireDate(body.startDate, 'Start date')
    : current!.startDate;
  const endDate = body.endDate !== undefined || !partial
    ? optionalDate(body.endDate, 'End date')
    : current?.endDate;
  if (endDate && endDate.getTime() < startDate.getTime()) {
    throw createError('End date is before the start date', 400);
  }
  const deductiblePercent = body.deductiblePercent !== undefined || !partial
    ? (body.deductiblePercent == null || body.deductiblePercent === ''
      ? defaultDeductiblePercent(category)
      : requirePercent(body.deductiblePercent, 'Deductible percent'))
    : current!.deductiblePercent;
  const notes = body.notes !== undefined || !partial
    ? optionalText(body.notes, 'Notes', 500)
    : current?.notes;
  const overrides = body.overrides !== undefined ? parseOverrides(body.overrides) : current?.overrides ?? [];
  return {
    vendor,
    amount,
    cadence,
    category,
    billMonth: billMonth as number | undefined,
    startDate,
    endDate,
    deductiblePercent,
    notes,
    overrides,
    homeOfficeTreatment,
  };
}

function summaryDateRange(query: Record<string, unknown>): { start: Date; end: Date; year: number; timeZone: string } {
  const year = parseYear(query.year);
  const timeZone = typeof query.timeZone === 'string' ? query.timeZone.trim() : '';
  if (!timeZone || !isValidTimeZone(timeZone)) throw createError('A valid timezone is required', 400);
  if (typeof query.startDate !== 'string' || typeof query.endDate !== 'string') {
    throw createError('startDate and endDate are required', 400);
  }
  const start = parseDateStart(query.startDate);
  const end = parseDateStart(query.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    throw createError('Date range is invalid', 400);
  }
  return { start, end, year, timeZone };
}

router.get(
  '/summary',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const { start, end, year, timeZone } = summaryDateRange(req.query as Record<string, unknown>);

    const [expenses, subscriptions, retirement, invoices, stubs, outsideCash, payees, clients, settings, paidInvoicesMissingPaidAt, payStubsMissingPaidAt] =
      await Promise.all([
        BusinessExpense.find({
          userId,
          status: { $in: SUMMARY_EXPENSE_STATUSES },
          date: { $gte: start, $lte: end },
        }).lean(),
        ExpenseSubscription.find({ userId }).lean(),
        RetirementContribution.find({ userId, date: { $gte: start, $lte: end } }).lean(),
        Invoice.find({
          userId,
          status: 'PAID',
          paidAt: { $gte: start, $lte: end },
          ...payableDocumentKindMatch,
        })
          .select('total paidAt')
          .lean(),
        Invoice.find({
          userId,
          documentKind: 'PAY_STUB',
          'payout.status': 'PAID',
          'payout.paidAt': { $gte: start, $lte: end },
        })
          .select('totalEarned payout invoiceNumber clientInfo.name')
          .lean(),
        OutsideIncome.find({ userId, date: { $gte: start, $lte: end } }).lean(),
        User.find({
          role: { $in: ['admin', 'member'] },
          $or: [{ auth0Id: userId }, { workspaceOwnerId: userId }],
        })
          .select('auth0Id name w9OnFile')
          .lean(),
        Client.find({ userId }).select('name company').lean(),
        ExpenseYearSettings.findOne({ userId, year }).lean(),
        Invoice.countDocuments({
          userId,
          status: 'PAID',
          paidAt: null,
          ...payableDocumentKindMatch,
        }),
        Invoice.countDocuments({
          userId,
          documentKind: 'PAY_STUB',
          'payout.status': 'PAID',
          'payout.paidAt': null,
        }),
      ]);

    const clientNames = new Map(clients.map((client) => [client._id.toString(), clientPrimaryName(client)]));

    const summary = buildExpenseSummary({
      year,
      timeZone,
      expenses: expenses.map((expense): SummaryExpenseInput => ({
        _id: expense._id.toString(),
        date: expense.date,
        amount: expense.amount,
        category: expense.category,
        vendor: expense.vendor,
        description: expense.description,
        deductiblePercent: expense.deductiblePercent,
        travelKind: expense.travelKind,
        homeOfficeTreatment: expense.homeOfficeTreatment,
        miles: expense.miles,
        mileageFrom: expense.mileageFrom,
        mileageTo: expense.mileageTo,
        countsToward1099: expense.countsToward1099,
        payeeAuth0Id: expense.payeeAuth0Id,
        reimbursedClientId: expense.reimbursedClientId?.toString(),
        reimbursedClientName: expense.reimbursedClientId
          ? clientNames.get(expense.reimbursedClientId.toString()) || ''
          : '',
      })),
      subscriptions: subscriptions.map((sub): SummarySubscriptionInput => ({
        _id: sub._id.toString(),
        vendor: sub.vendor,
        amount: sub.amount,
        cadence: sub.cadence,
        billMonth: sub.billMonth,
        startDate: sub.startDate,
        endDate: sub.endDate,
        notes: sub.notes,
        deductiblePercent: sub.deductiblePercent,
        category: sub.category,
        homeOfficeTreatment: sub.homeOfficeTreatment,
        overrides: sub.overrides,
      })),
      retirement: retirement.map((row) => ({
        date: row.date,
        amount: row.amount,
        account: row.account,
      })),
      invoices: invoices
        .filter((invoice) => invoice.paidAt)
        .map((invoice) => ({ total: invoice.total, paidAt: invoice.paidAt as Date })),
      stubs: stubs
        .filter((stub) => stub.payout?.paidAt)
        .map((stub) => ({
          _id: stub._id.toString(),
          totalEarned: stub.totalEarned || 0,
          paidAt: stub.payout!.paidAt as Date,
          payeeName: stub.clientInfo?.name || 'Team member',
          payeeAuth0Id: stub.payout?.payeeAuth0Id,
          invoiceNumber: stub.invoiceNumber,
        })),
      outsideCash: outsideCash.map((row) => ({
        _id: row._id.toString(),
        date: row.date,
        amount: row.amount,
        description: row.description,
        payer: row.payer,
      })),
      payees: payees.map((payee) => ({
        _id: payee._id.toString(),
        auth0Id: payee.auth0Id,
        name: payee.name,
        w9OnFile: payee.w9OnFile,
      })),
      settings: settings
        ? {
            homeSquareFeet: settings.homeSquareFeet,
            officeSquareFeet: settings.officeSquareFeet,
            mileageBands: settings.mileageBands,
            setAsidePercent: settings.setAsidePercent,
            form1099Threshold: settings.form1099Threshold,
            retirementTargets: settings.retirementTargets,
          }
        : null,
      paidInvoicesMissingPaidAt,
      payStubsMissingPaidAt,
    });

    res.json(summary);
  })
);

router.put(
  '/settings',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const year = parseYear(body.year);
    let doc = await ExpenseYearSettings.findOne({ userId, year });
    if (!doc) {
      doc = new ExpenseYearSettings({
        userId,
        year,
        mileageBands: defaultMileageBands(year),
        retirementTargets: {},
      });
    }

    if (Object.prototype.hasOwnProperty.call(body, 'homeSquareFeet')) {
      if (body.homeSquareFeet == null || body.homeSquareFeet === '') {
        doc.homeSquareFeet = undefined;
      } else {
        const home = requireFinite(body.homeSquareFeet, 'Home square feet');
        if (!(home > 0)) throw createError('Home square feet must be greater than 0', 400);
        doc.homeSquareFeet = Math.round(home);
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, 'officeSquareFeet')) {
      if (body.officeSquareFeet == null || body.officeSquareFeet === '') {
        doc.officeSquareFeet = undefined;
      } else {
        const office = requireFinite(body.officeSquareFeet, 'Office square feet');
        if (office < 0) throw createError('Office square feet cannot be negative', 400);
        doc.officeSquareFeet = Math.round(office);
      }
    }
    if (
      doc.homeSquareFeet != null &&
      doc.officeSquareFeet != null &&
      doc.officeSquareFeet > doc.homeSquareFeet
    ) {
      throw createError('Office square feet cannot exceed home square feet', 400);
    }

    if (Object.prototype.hasOwnProperty.call(body, 'mileageBands')) {
      doc.mileageBands = parseMileageBands(body.mileageBands);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'setAsidePercent')) {
      if (body.setAsidePercent == null || body.setAsidePercent === '') {
        doc.setAsidePercent = undefined;
      } else {
        doc.setAsidePercent = requirePercent(body.setAsidePercent, 'Set-aside percent');
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, 'form1099Threshold')) {
      if (body.form1099Threshold == null || body.form1099Threshold === '') {
        doc.form1099Threshold = undefined;
      } else {
        const threshold = requireFinite(body.form1099Threshold, '1099 threshold');
        if (threshold < 0) throw createError('1099 threshold cannot be negative', 400);
        doc.form1099Threshold = Math.round(threshold * 100) / 100;
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, 'retirementTargets')) {
      const raw = body.retirementTargets;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw createError('Retirement targets are invalid', 400);
      }
      const targets = raw as Record<string, unknown>;
      const readTarget = (key: 'solo401kEmployee' | 'solo401kEmployer' | 'rothIra', label: string) => {
        if (!Object.prototype.hasOwnProperty.call(targets, key)) return doc.retirementTargets?.[key];
        if (targets[key] == null || targets[key] === '') return undefined;
        const amount = requireFinite(targets[key], label);
        if (amount < 0) throw createError(`${label} cannot be negative`, 400);
        return Math.round(amount * 100) / 100;
      };
      doc.retirementTargets = {
        solo401kEmployee: readTarget('solo401kEmployee', 'Solo 401(k) employee target'),
        solo401kEmployer: readTarget('solo401kEmployer', 'Solo 401(k) employer target'),
        rothIra: readTarget('rothIra', 'Roth IRA target'),
      };
    }

    await doc.save();
    res.json(doc);
  })
);

router.get(
  '/subscriptions',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const rows = await ExpenseSubscription.find({ userId }).sort({ vendor: 1, startDate: -1 });
    res.json(rows);
  })
);

router.post(
  '/subscriptions',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId, actorId } = await requireWorkspace(req);
    const fields = subscriptionFields((req.body ?? {}) as Record<string, unknown>, false);
    const row = await ExpenseSubscription.create({
      ...fields,
      userId,
      createdByAuth0Id: actorId,
    });
    res.status(201).json(row);
  })
);

router.put(
  '/subscriptions/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await ExpenseSubscription.findOne({ _id: id, userId });
    if (!row) throw createError('Subscription not found', 404);
    const fields = subscriptionFields((req.body ?? {}) as Record<string, unknown>, true, row);
    Object.assign(row, fields);
    if (!fields.endDate) row.endDate = undefined;
    if (!fields.notes) row.notes = undefined;
    if (!fields.billMonth) row.billMonth = undefined;
    if (!fields.homeOfficeTreatment) row.homeOfficeTreatment = undefined;
    await row.save();
    res.json(row);
  })
);

router.delete(
  '/subscriptions/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await ExpenseSubscription.findOneAndDelete({ _id: id, userId });
    if (!row) throw createError('Subscription not found', 404);
    res.json({ message: 'Subscription deleted' });
  })
);

router.get(
  '/retirement',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const query: Record<string, unknown> = { userId };
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : '';
    if (startDate || endDate) {
      const date: Record<string, Date> = {};
      if (startDate) date.$gte = parseDateStart(startDate);
      if (endDate) date.$lte = parseDateStart(endDate);
      query.date = date;
    }
    const rows = await RetirementContribution.find(query).sort({ date: -1 });
    res.json(rows);
  })
);

router.post(
  '/retirement',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId, actorId } = await requireWorkspace(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isRetirementAccount(body.account)) throw createError('Account is invalid', 400);
    const amount = requireFinite(body.amount, 'Amount');
    if (!(amount > 0)) throw createError('Amount must be greater than 0', 400);
    const row = await RetirementContribution.create({
      userId,
      createdByAuth0Id: actorId,
      date: requireDate(body.date, 'Date'),
      amount: Math.round(amount * 100) / 100,
      account: body.account,
      notes: optionalText(body.notes, 'Notes', 500),
    });
    res.status(201).json(row);
  })
);

router.put(
  '/retirement/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await RetirementContribution.findOne({ _id: id, userId });
    if (!row) throw createError('Contribution not found', 404);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.date !== undefined) row.date = requireDate(body.date, 'Date');
    if (body.amount !== undefined) {
      const amount = requireFinite(body.amount, 'Amount');
      if (!(amount > 0)) throw createError('Amount must be greater than 0', 400);
      row.amount = Math.round(amount * 100) / 100;
    }
    if (body.account !== undefined) {
      if (!isRetirementAccount(body.account)) throw createError('Account is invalid', 400);
      row.account = body.account;
    }
    if (body.notes !== undefined) row.notes = optionalText(body.notes, 'Notes', 500);
    await row.save();
    res.json(row);
  })
);

router.delete(
  '/retirement/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await RetirementContribution.findOneAndDelete({ _id: id, userId });
    if (!row) throw createError('Contribution not found', 404);
    res.json({ message: 'Contribution deleted' });
  })
);

function outsideCashFields(body: Record<string, unknown>) {
  const amount = requireFinite(body.amount, 'Amount');
  if (!(amount > 0)) throw createError('Amount must be greater than 0', 400);
  return {
    date: requireDate(body.date, 'Date'),
    amount: Math.round(amount * 100) / 100,
    description: requireText(body.description, 'Description', 500),
    payer: optionalText(body.payer, 'Payer', 200),
  };
}

router.get(
  '/outside-cash',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const query: Record<string, unknown> = { userId };
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : '';
    if (startDate || endDate) {
      const date: Record<string, Date> = {};
      if (startDate) date.$gte = parseDateStart(startDate);
      if (endDate) date.$lte = parseDateStart(endDate);
      query.date = date;
    }
    const rows = await OutsideIncome.find(query).sort({ date: -1 });
    res.json(rows);
  })
);

router.post(
  '/outside-cash',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId, actorId } = await requireWorkspace(req);
    const fields = outsideCashFields((req.body ?? {}) as Record<string, unknown>);
    const row = await OutsideIncome.create({
      ...fields,
      userId,
      createdByAuth0Id: actorId,
    });
    res.status(201).json(row);
  })
);

router.put(
  '/outside-cash/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await OutsideIncome.findOne({ _id: id, userId });
    if (!row) throw createError('Cash receipt not found', 404);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.date !== undefined) row.date = requireDate(body.date, 'Date');
    if (body.amount !== undefined) {
      const amount = requireFinite(body.amount, 'Amount');
      if (!(amount > 0)) throw createError('Amount must be greater than 0', 400);
      row.amount = Math.round(amount * 100) / 100;
    }
    if (body.description !== undefined) row.description = requireText(body.description, 'Description', 500);
    if (body.payer !== undefined) row.payer = optionalText(body.payer, 'Payer', 500);
    await row.save();
    res.json(row);
  })
);

router.delete(
  '/outside-cash/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const row = await OutsideIncome.findOneAndDelete({ _id: id, userId });
    if (!row) throw createError('Cash receipt not found', 404);
    res.json({ message: 'Cash receipt deleted' });
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const query: Record<string, unknown> = {
      userId,
      status: { $in: SUMMARY_EXPENSE_STATUSES },
    };
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : '';
    if (startDate || endDate) {
      const date: Record<string, Date> = {};
      if (startDate) date.$gte = parseDateStart(startDate);
      if (endDate) date.$lte = parseDateStart(endDate);
      query.date = date;
    }
    if (typeof req.query.category === 'string' && req.query.category) {
      if (!isExpenseCategory(req.query.category)) throw createError('Category is invalid', 400);
      query.category = req.query.category;
    }
    const rows = await BusinessExpense.find(query).sort({ date: -1, createdAt: -1 });
    res.json(rows);
  })
);

router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId, actorId } = await requireWorkspace(req);
    const expense = new BusinessExpense({
      userId,
      createdByAuth0Id: actorId,
      status: 'RECORDED',
      deductiblePercent: 100,
      amount: 0,
      description: 'Pending',
      category: 'OTHER',
      date: new Date(),
    });
    const body = (req.body ?? {}) as Record<string, unknown>;
    applyExpenseFields(expense, body, false);
    await applyLinkedFields(expense, body, false, userId);
    await expense.save();
    res.status(201).json(expense);
  })
);

router.post(
  '/:id/receipt',
  receiptUploader,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const expense = await BusinessExpense.findOne({ _id: id, userId });
    if (!expense) throw createError('Expense not found', 404);
    const file = req.file;
    if (!file) throw createError('Choose a receipt file', 400);

    const uploaded = await uploadBufferToCloudinary(file.buffer, {
      folder: `expenses/${userId.replace(/[^\w.-]+/g, '_')}`,
      originalName: file.originalname,
      mimetype: file.mimetype,
    });
    const previousId = expense.receiptPublicId;
    const previousType = expense.receiptResourceType;
    expense.receiptUrl = uploaded.url;
    expense.receiptPublicId = uploaded.publicId;
    expense.receiptOriginalName = file.originalname;
    expense.receiptMimeType = file.mimetype;
    expense.receiptResourceType = uploaded.resourceType === 'video' ? 'raw' : uploaded.resourceType;
    await expense.save();

    if (previousId && previousId !== uploaded.publicId) {
      const resourceType: CloudinaryResourceType = previousType === 'image' ? 'image' : 'raw';
      try {
        await destroyCloudinaryUpload(previousId, resourceType);
      } catch (error) {
        console.error('Failed to delete replaced receipt', error);
      }
    }

    res.json(expense);
  })
);

router.delete(
  '/:id/receipt',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const expense = await BusinessExpense.findOne({ _id: id, userId });
    if (!expense) throw createError('Expense not found', 404);
    if (expense.receiptPublicId) {
      const resourceType: CloudinaryResourceType = expense.receiptResourceType === 'image' ? 'image' : 'raw';
      try {
        await destroyCloudinaryUpload(expense.receiptPublicId, resourceType);
      } catch (error) {
        console.error('Failed to delete receipt', error);
      }
    }
    expense.receiptUrl = undefined;
    expense.receiptPublicId = undefined;
    expense.receiptOriginalName = undefined;
    expense.receiptMimeType = undefined;
    expense.receiptResourceType = undefined;
    await expense.save();
    res.json(expense);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const expense = await BusinessExpense.findOne({ _id: id, userId });
    if (!expense) throw createError('Expense not found', 404);
    const body = (req.body ?? {}) as Record<string, unknown>;
    applyExpenseFields(expense, body, true);
    await applyLinkedFields(expense, body, true, userId);
    await expense.save();
    res.json(expense);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { userId } = await requireWorkspace(req);
    const id = String(req.params.id);
    assertObjectId(id);
    const expense = await BusinessExpense.findOneAndDelete({ _id: id, userId });
    if (!expense) throw createError('Expense not found', 404);
    if (expense.receiptPublicId) {
      const resourceType: CloudinaryResourceType = expense.receiptResourceType === 'image' ? 'image' : 'raw';
      try {
        await destroyCloudinaryUpload(expense.receiptPublicId, resourceType);
      } catch (error) {
        console.error('Failed to delete receipt', error);
      }
    }
    res.json({ message: 'Expense deleted' });
  })
);

export default router;
