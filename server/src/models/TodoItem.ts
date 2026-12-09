import mongoose, { Document, Schema } from 'mongoose';

export type TodoItemKind = 'PROJECT' | 'TASK';

export interface ITodoItem extends Document {
  /** Auth0 id of the person who owns this list. */
  userId: string;
  workspaceOwnerId: string;
  kind: TodoItemKind;
  projectId: mongoose.Types.ObjectId;
  /** Set for a task pin. Null for a project pin. */
  projectTaskId?: mongoose.Types.ObjectId | null;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const TodoItemSchema = new Schema<ITodoItem>(
  {
    userId: { type: String, required: true, index: true },
    workspaceOwnerId: { type: String, required: true, index: true },
    kind: { type: String, enum: ['PROJECT', 'TASK'], required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    projectTaskId: { type: Schema.Types.ObjectId, ref: 'ProjectTask', default: null },
    order: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

TodoItemSchema.index({ userId: 1, order: 1 });
TodoItemSchema.index({ userId: 1, projectId: 1, projectTaskId: 1 }, { unique: true });

export const TodoItem = mongoose.model<ITodoItem>('TodoItem', TodoItemSchema);
