import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { PermissionMap } from '@site/contracts';

export interface RoleDoc {
  organizationId: string;
  key: string;
  name: string;
  /** System roles are created with the organization and cannot be renamed or deleted. */
  isSystem: boolean;
  permissions: PermissionMap;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<RoleDoc>(
  {
    organizationId: { type: String, required: true },
    key: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    isSystem: { type: Boolean, default: false },
    permissions: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
roleSchema.index({ organizationId: 1, key: 1 }, { unique: true });

export const RoleModel: Model<RoleDoc> =
  (mongoose.models.Role as Model<RoleDoc> | undefined) ??
  mongoose.model<RoleDoc>('Role', roleSchema);
