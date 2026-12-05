import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { ProjectRole, ProjectStatus } from '@site/contracts';

export interface ProjectDoc {
  organizationId: string;
  code: string;
  name: string;
  description: string;
  location: { address: string; city: string };
  budget: number;
  startDate: Date;
  expectedEndDate: Date;
  status: ProjectStatus;
  team: Array<{ userId: string; projectRole: ProjectRole }>;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<ProjectDoc>(
  {
    organizationId: { type: String, required: true },
    code: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    location: {
      address: { type: String, required: true },
      city: { type: String, required: true },
    },
    budget: { type: Number, required: true, min: 0 },
    startDate: { type: Date, required: true },
    expectedEndDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
      default: 'PLANNING',
    },
    team: [
      {
        _id: false,
        userId: { type: String, required: true },
        projectRole: { type: String, enum: ['MANAGER', 'ENGINEER'], required: true },
      },
    ],
    version: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: true },
);
projectSchema.index({ organizationId: 1, code: 1 }, { unique: true });
projectSchema.index({ organizationId: 1, status: 1, expectedEndDate: 1 });
projectSchema.index({ organizationId: 1, 'team.userId': 1 });
projectSchema.index({ organizationId: 1, createdAt: -1 });
projectSchema.index({ organizationId: 1, 'location.city': 1 });
projectSchema.index({
  organizationId: 1,
  name: 'text',
  description: 'text',
  'location.city': 'text',
});

export const ProjectModel: Model<ProjectDoc> =
  (mongoose.models.Project as Model<ProjectDoc> | undefined) ??
  mongoose.model<ProjectDoc>('Project', projectSchema);
