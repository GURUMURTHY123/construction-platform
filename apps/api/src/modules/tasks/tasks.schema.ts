import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { TaskPriority, TaskStatus } from '@site/contracts';

export interface TaskDoc {
  organizationId: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  /** Order inside a column. A float so a card can be dropped between two others without renumbering. */
  position: number;
  dueDate: Date | null;
  assigneeId: string | null;
  contractorId: string | null;
  dependsOn: string[];
  completedAt: Date | null;
  createdBy: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommentDoc {
  organizationId: string;
  projectId: string;
  taskId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: Date;
}

const taskSchema = new Schema<TaskDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    milestoneId: { type: String, default: null },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'], default: 'TODO' },
    priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
    position: { type: Number, required: true },
    dueDate: { type: Date, default: null },
    assigneeId: { type: String, default: null },
    contractorId: { type: String, default: null },
    dependsOn: { type: [String], default: [] },
    completedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
taskSchema.index({ organizationId: 1, projectId: 1, status: 1, position: 1 });
taskSchema.index({ organizationId: 1, assigneeId: 1, status: 1 });
taskSchema.index({ organizationId: 1, contractorId: 1 });
taskSchema.index({ organizationId: 1, dueDate: 1 });
taskSchema.index({ organizationId: 1, projectId: 1, dueDate: 1 });
taskSchema.index({ organizationId: 1, milestoneId: 1 });
taskSchema.index({ organizationId: 1, dependsOn: 1 });
taskSchema.index({ organizationId: 1, title: 'text', description: 'text' });

const commentSchema = new Schema<CommentDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    taskId: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    body: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
commentSchema.index({ organizationId: 1, taskId: 1, createdAt: 1 });

export const TaskModel: Model<TaskDoc> =
  (mongoose.models.Task as Model<TaskDoc> | undefined) ??
  mongoose.model<TaskDoc>('Task', taskSchema);
export const CommentModel: Model<CommentDoc> =
  (mongoose.models.Comment as Model<CommentDoc> | undefined) ??
  mongoose.model<CommentDoc>('Comment', commentSchema);
