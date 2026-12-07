import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';

export interface UserDoc {
  /** null for platform users (Super Admin). */
  organizationId: string | null;
  email: string;
  /** null until the person sets a password through their one-time setup link. */
  passwordHash: string | null;
  /** SHA-256 of the current setup link's token (the token itself is never stored). */
  passwordSetupTokenHash: string | null;
  passwordSetupExpiresAt: Date | null;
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
    passwordHash: { type: String, default: null },
    passwordSetupTokenHash: { type: String, default: null },
    passwordSetupExpiresAt: { type: Date, default: null },
    name: { type: String, required: true, trim: true },
    roleId: { type: String, default: null },
    roleKey: { type: String, required: true },
    contractorId: { type: String, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
userSchema.index({ organizationId: 1, roleKey: 1 });
// Redeeming a setup link looks the user up by the token's hash; most users have none, so index only those.
userSchema.index(
  { passwordSetupTokenHash: 1 },
  { partialFilterExpression: { passwordSetupTokenHash: { $type: 'string' } } },
);

export const UserModel: Model<UserDoc> =
  (mongoose.models.User as Model<UserDoc> | undefined) ??
  mongoose.model<UserDoc>('User', userSchema);
