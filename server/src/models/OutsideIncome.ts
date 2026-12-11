import mongoose, { Document, Schema } from 'mongoose';

export interface IOutsideIncome extends Document {
  userId: string;
  createdByAuth0Id: string;
  date: Date;
  amount: number;
  description: string;
  payer?: string;
  createdAt: Date;
  updatedAt: Date;
}

const OutsideIncomeSchema = new Schema<IOutsideIncome>(
  {
    userId: { type: String, required: true, index: true },
    createdByAuth0Id: { type: String, required: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true },
    description: { type: String, required: true, trim: true },
    payer: { type: String, trim: true },
  },
  { timestamps: true }
);

OutsideIncomeSchema.index({ userId: 1, date: -1 });

export const OutsideIncome = mongoose.model<IOutsideIncome>('OutsideIncome', OutsideIncomeSchema);
