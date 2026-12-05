import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { OrganizationStatus } from '@site/contracts';

export interface OrganizationDoc {
  name: string;
  slug: string;
  status: OrganizationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<OrganizationDoc>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE' },
  },
  { timestamps: true },
);
organizationSchema.index({ status: 1, createdAt: -1 });

export const OrganizationModel: Model<OrganizationDoc> =
  (mongoose.models.Organization as Model<OrganizationDoc> | undefined) ??
  mongoose.model<OrganizationDoc>('Organization', organizationSchema);
