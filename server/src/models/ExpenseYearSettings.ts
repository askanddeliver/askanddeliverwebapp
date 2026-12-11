import mongoose, { Document, Schema } from 'mongoose';

export interface IMileageBand {
  startMonth: number;
  startDay: number;
  centsPerMile: number;
}

export interface IRetirementTargets {
  solo401kEmployee?: number;
  solo401kEmployer?: number;
  rothIra?: number;
}

export interface IExpenseYearSettings extends Document {
  userId: string;
  year: number;
  homeSquareFeet?: number;
  officeSquareFeet?: number;
  mileageBands: IMileageBand[];
  setAsidePercent?: number;
  /** Blank uses the year's default 1099-NEC threshold. */
  form1099Threshold?: number;
  retirementTargets: IRetirementTargets;
  createdAt: Date;
  updatedAt: Date;
}

const MileageBandSchema = new Schema<IMileageBand>(
  {
    startMonth: { type: Number, required: true, min: 1, max: 12 },
    startDay: { type: Number, required: true, min: 1, max: 31 },
    centsPerMile: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const RetirementTargetsSchema = new Schema<IRetirementTargets>(
  {
    solo401kEmployee: { type: Number, min: 0 },
    solo401kEmployer: { type: Number, min: 0 },
    rothIra: { type: Number, min: 0 },
  },
  { _id: false }
);

const ExpenseYearSettingsSchema = new Schema<IExpenseYearSettings>(
  {
    userId: { type: String, required: true },
    year: { type: Number, required: true },
    homeSquareFeet: { type: Number, min: 0 },
    officeSquareFeet: { type: Number, min: 0 },
    mileageBands: { type: [MileageBandSchema], default: [] },
    setAsidePercent: { type: Number, min: 0, max: 100 },
    form1099Threshold: { type: Number, min: 0 },
    retirementTargets: { type: RetirementTargetsSchema, default: () => ({}) },
  },
  { timestamps: true }
);

ExpenseYearSettingsSchema.index({ userId: 1, year: 1 }, { unique: true });

export const ExpenseYearSettings = mongoose.model<IExpenseYearSettings>(
  'ExpenseYearSettings',
  ExpenseYearSettingsSchema
);
