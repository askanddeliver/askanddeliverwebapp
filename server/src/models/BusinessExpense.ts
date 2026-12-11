import mongoose, { Document, Schema } from 'mongoose';
import type {
  ExpenseCategory,
  ExpenseStatus,
  HomeOfficeTreatment,
  TravelKind,
} from '../utils/expenseCategories';

export interface IBusinessExpense extends Document {
  userId: string;
  createdByAuth0Id: string;
  status: ExpenseStatus;
  date: Date;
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
  /** Hand-entered contractor payment, grouped with pay stubs for the 1099 threshold. */
  countsToward1099?: boolean;
  payeeAuth0Id?: string;
  /** Client who is paying this cost back. The cost stays deductible. */
  reimbursedClientId?: mongoose.Types.ObjectId;
  receiptUrl?: string;
  receiptPublicId?: string;
  receiptOriginalName?: string;
  receiptMimeType?: string;
  receiptResourceType?: 'image' | 'raw';
  createdAt: Date;
  updatedAt: Date;
}

const BusinessExpenseSchema = new Schema<IBusinessExpense>(
  {
    userId: { type: String, required: true, index: true },
    createdByAuth0Id: { type: String, required: true },
    status: {
      type: String,
      enum: ['RECORDED', 'SUBMITTED', 'APPROVED', 'DECLINED'],
      default: 'RECORDED',
      required: true,
    },
    date: { type: Date, required: true },
    amount: { type: Number, required: true },
    category: {
      type: String,
      enum: [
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
      ],
      required: true,
    },
    vendor: { type: String, trim: true },
    description: { type: String, required: true, trim: true },
    deductiblePercent: { type: Number, required: true, min: 0, max: 100 },
    travelKind: { type: String, enum: ['AIRFARE', 'LODGING', 'GROUND', 'OTHER'] },
    homeOfficeTreatment: { type: String, enum: ['INDIRECT', 'DIRECT'] },
    miles: { type: Number, min: 0 },
    mileageFrom: { type: String, trim: true },
    mileageTo: { type: String, trim: true },
    countsToward1099: { type: Boolean, default: false },
    payeeAuth0Id: { type: String, trim: true },
    reimbursedClientId: { type: Schema.Types.ObjectId, ref: 'Client' },
    receiptUrl: { type: String },
    receiptPublicId: { type: String },
    receiptOriginalName: { type: String },
    receiptMimeType: { type: String },
    receiptResourceType: { type: String, enum: ['image', 'raw'] },
  },
  { timestamps: true }
);

BusinessExpenseSchema.index({ userId: 1, date: -1 });
BusinessExpenseSchema.index({ userId: 1, category: 1, date: -1 });

export const BusinessExpense = mongoose.model<IBusinessExpense>(
  'BusinessExpense',
  BusinessExpenseSchema
);
