import mongoose, { Document, Schema } from 'mongoose';
import type { InsightModule, InsightPeriodPreset, InsightPresentation } from '../lib/insights';

export interface ISavedInsight extends Document {
  userId: string;
  name: string;
  module: InsightModule;
  /** Empty string follows the module headline (unbilled gap, active projects, or all hourly). */
  bucket: string;
  period: InsightPeriodPreset;
  startDate: string;
  endDate: string;
  presentation: InsightPresentation;
  clientIds: string[];
  projectIds: string[];
  /** When set, this module is shown on that project's hub and scoped to it. */
  pinnedProjectId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const SavedInsightSchema = new Schema<ISavedInsight>(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    module: {
      type: String,
      enum: ['unbilled', 'rates', 'open'],
      required: true,
    },
    bucket: { type: String, default: '', trim: true, maxlength: 40 },
    period: {
      type: String,
      enum: ['year', 'all', 'custom'],
      default: 'year',
      required: true,
    },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    presentation: {
      type: String,
      enum: ['figure', 'comparison', 'list'],
      default: 'figure',
      required: true,
    },
    clientIds: { type: [String], default: [] },
    projectIds: { type: [String], default: [] },
    pinnedProjectId: { type: String, default: null },
  },
  { timestamps: true }
);

SavedInsightSchema.index({ userId: 1, name: 1 }, { unique: true });
SavedInsightSchema.index({ userId: 1, pinnedProjectId: 1 });

export const SavedInsight = mongoose.model<ISavedInsight>('SavedInsight', SavedInsightSchema);
