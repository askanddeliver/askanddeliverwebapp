import mongoose, { Document, Schema } from 'mongoose';
import type { RetirementAccount } from '../utils/expenseCategories';

export interface IRetirementContribution extends Document {
  userId: string;
  createdByAuth0Id: string;
  date: Date;
  amount: number;
  account: RetirementAccount;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RetirementContributionSchema = new Schema<IRetirementContribution>(
  {
    userId: { type: String, required: true, index: true },
    createdByAuth0Id: { type: String, required: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    account: {
      type: String,
      enum: [
        'SOLO_401K_EMPLOYEE',
        'SOLO_401K_EMPLOYER',
        'ROTH_IRA',
        'TRADITIONAL_IRA',
        'OTHER',
      ],
      required: true,
    },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

RetirementContributionSchema.index({ userId: 1, date: -1 });

export const RetirementContribution = mongoose.model<IRetirementContribution>(
  'RetirementContribution',
  RetirementContributionSchema
);
