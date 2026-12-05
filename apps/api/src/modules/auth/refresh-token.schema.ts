import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';

export interface RefreshTokenDoc {
  userId: string;
  /** All tokens descended from one login share a family, so reuse can revoke the whole chain. */
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
}

const refreshTokenSchema = new Schema<RefreshTokenDoc>({
  userId: { type: String, required: true },
  familyId: { type: String, required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  // MongoDB removes the document once expiresAt has passed.
  expiresAt: { type: Date, required: true, expires: 0 },
  usedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
});

export const RefreshTokenModel: Model<RefreshTokenDoc> =
  (mongoose.models.RefreshToken as Model<RefreshTokenDoc> | undefined) ??
  mongoose.model<RefreshTokenDoc>('RefreshToken', refreshTokenSchema);
