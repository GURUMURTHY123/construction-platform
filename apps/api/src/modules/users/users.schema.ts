import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';

export interface UserDoc {
  /** null for platform users (Super Admin). */
  organizationId: string | null;
  email: string;
  passwordHash: string;
  name: string;
  roleId: string | null;
  roleKey: string;
  contractorId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    organizationId: { type: String, default: null },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    roleId: { type: String, default: null },
    roleKey: { type: String, required: true },
    contractorId: { type: String, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
userSchema.index({ organizationId: 1, roleKey: 1 });
userSchema.index({ organizationId: 1, name: 1 });
// Equality on organizationId plus a text query: search never scans other tenants' rows.
userSchema.index({ organizationId: 1, name: 'text', email: 'text' });

export const UserModel: Model<UserDoc> =
  (mongoose.models.User as Model<UserDoc> | undefined) ??
  mongoose.model<UserDoc>('User', userSchema);
