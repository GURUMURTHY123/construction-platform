import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';

/** One stretch of work on a task by one person: clock-in to clock-out. */
export interface WorkSessionDoc {
  organizationId: string;
  projectId: string;
  taskId: string;
  /** Kept for display ("You are clocked in on …"). */
  taskTitle: string;
  userId: string;
  userName: string;
  /** The task's contractor, so clock events also reach that contractor's live view. */
  contractorId: string | null;
  /** True while the person is clocked in; the unique index below allows one such session per person. */
  open: boolean;
  startedAt: Date;
  endedAt: Date | null;
  minutes: number | null;
  note: string;
  forced: boolean;
  endedBy: string | null;
}

const workSessionSchema = new Schema<WorkSessionDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    taskId: { type: String, required: true },
    taskTitle: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    contractorId: { type: String, default: null },
    open: { type: Boolean, required: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    minutes: { type: Number, default: null },
    note: { type: String, default: '' },
    forced: { type: Boolean, default: false },
    endedBy: { type: String, default: null },
  },
  { timestamps: true },
);
// A person can be clocked in on only one task at a time. Enforced by the database, so two taps at once
// (or two devices) cannot open two sessions.
workSessionSchema.index(
  { organizationId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { open: true } },
);
workSessionSchema.index({ organizationId: 1, taskId: 1, startedAt: -1 });
workSessionSchema.index({ organizationId: 1, taskId: 1, open: 1 });

export const WorkSessionModel: Model<WorkSessionDoc> =
  (mongoose.models.WorkSession as Model<WorkSessionDoc> | undefined) ??
  mongoose.model<WorkSessionDoc>('WorkSession', workSessionSchema);
