import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { EXPENSE_CATEGORIES, EXPENSE_SOURCES } from '@site/contracts';
import type { ExpenseCategory, ExpenseSource } from '@site/contracts';

export interface ExpenseDoc {
  organizationId: string;
  projectId: string;
  category: ExpenseCategory;
  amount: number;
  sourceType: ExpenseSource;
  /** The thing that caused the expense (a material request, an invoice); null for manual entries. */
  sourceId: string | null;
  description: string;
  incurredAt: Date;
  createdBy: string | null;
  createdAt: Date;
}

const expenseSchema = new Schema<ExpenseDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0 },
    sourceType: { type: String, enum: EXPENSE_SOURCES, required: true },
    sourceId: { type: String, default: null },
    description: { type: String, required: true },
    incurredAt: { type: Date, required: true },
    createdBy: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
expenseSchema.index({ organizationId: 1, projectId: 1, category: 1 });
expenseSchema.index({ organizationId: 1, projectId: 1, incurredAt: -1 });
expenseSchema.index({ organizationId: 1, incurredAt: -1 });
// One expense per cause: posting the same material request or invoice twice cannot double count.
expenseSchema.index(
  { organizationId: 1, sourceType: 1, sourceId: 1 },
  { unique: true, partialFilterExpression: { sourceId: { $type: 'string' } } },
);

export const ExpenseModel: Model<ExpenseDoc> =
  (mongoose.models.Expense as Model<ExpenseDoc> | undefined) ??
  mongoose.model<ExpenseDoc>('Expense', expenseSchema);
