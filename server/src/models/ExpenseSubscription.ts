import mongoose, { Document, Schema } from 'mongoose';
import type { ExpenseCategory, HomeOfficeTreatment, SubscriptionCadence } from '../utils/expenseCategories';

export interface ISubscriptionOverride {
  year: number;
  month: number;
  skipped: boolean;
  amount?: number;
}

export interface IExpenseSubscription extends Document {
  userId: string;
  createdByAuth0Id: string;
  vendor: string;
  amount: number;
  cadence: SubscriptionCadence;
  /** 1–12. Required when cadence is ANNUAL. */
  billMonth?: number;
  startDate: Date;
  endDate?: Date;
  notes?: string;
  deductiblePercent: number;
  category: ExpenseCategory;
  homeOfficeTreatment?: HomeOfficeTreatment;
  overrides: ISubscriptionOverride[];
  createdAt: Date;
  updatedAt: Date;
}

const OverrideSchema = new Schema<ISubscriptionOverride>(
  {
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    skipped: { type: Boolean, default: false },
    amount: { type: Number },
  },
  { _id: false }
);

const ExpenseSubscriptionSchema = new Schema<IExpenseSubscription>(
  {
    userId: { type: String, required: true, index: true },
    createdByAuth0Id: { type: String, required: true },
    vendor: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    cadence: { type: String, enum: ['MONTHLY', 'ANNUAL'], required: true },
    billMonth: { type: Number, min: 1, max: 12 },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    notes: { type: String, trim: true },
    deductiblePercent: { type: Number, required: true, min: 0, max: 100, default: 100 },
    category: {
      type: String,
      enum: [
        'SOFTWARE',
        'EQUIPMENT',
        'TRAVEL',
        'MEALS',
        'PHONE_INTERNET',
        'INSURANCE',
        'SUPPLIES',
        'ADVERTISING',
        'PROFESSIONAL_SERVICES',
        'PAYMENT_FEES',
        'EDUCATION',
        'OTHER',
        'HOME_OFFICE',
      ],
      required: true,
      default: 'SOFTWARE',
    },
    homeOfficeTreatment: { type: String, enum: ['INDIRECT', 'DIRECT'] },
    overrides: { type: [OverrideSchema], default: [] },
  },
  { timestamps: true }
);

ExpenseSubscriptionSchema.index({ userId: 1, startDate: -1 });

export const ExpenseSubscription = mongoose.model<IExpenseSubscription>(
  'ExpenseSubscription',
  ExpenseSubscriptionSchema
);
