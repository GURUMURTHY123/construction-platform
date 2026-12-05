import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Clock } from '../../common/ports';
import { unauthorized } from '../../common/errors';
import { RefreshTokenModel } from './refresh-token.schema';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export interface IssuedRefresh {
  token: string;
  familyId: string;
}

/**
 * Refresh tokens are random, one-time-use and stored only as hashes. Using a token twice means it was
 * copied, so the whole family is revoked and the real user simply logs in again.
 */
export class RefreshTokenStore {
  constructor(
    private readonly ttlDays: number,
    private readonly clock: Clock,
  ) {}

  async issue(userId: string, familyId: string = randomUUID()): Promise<IssuedRefresh> {
    const token = randomBytes(48).toString('base64url');
    const expiresAt = new Date(this.clock.now().getTime() + this.ttlDays * 86_400_000);
    await RefreshTokenModel.create({ userId, familyId, tokenHash: sha256(token), expiresAt });
    return { token, familyId };
  }

  /**
   * Consume a token. The "mark used" step is one conditional update, so two simultaneous refreshes with
   * the same token cannot both succeed.
   */
  async consume(token: string): Promise<{ userId: string; familyId: string }> {
    const tokenHash = sha256(token);
    const consumed = await RefreshTokenModel.findOneAndUpdate(
      { tokenHash, usedAt: null, revokedAt: null, expiresAt: { $gt: this.clock.now() } },
      { $set: { usedAt: this.clock.now() } },
    ).lean();
    if (consumed) return { userId: consumed.userId, familyId: consumed.familyId };

    // Not consumable: unknown, expired, revoked, or already used. A known-but-used token is reuse.
    const known = await RefreshTokenModel.findOne({ tokenHash }).lean();
    if (known) await this.revokeFamily(known.familyId);
    throw unauthorized('Session expired, please sign in again');
  }

  async revoke(token: string): Promise<void> {
    const known = await RefreshTokenModel.findOne({ tokenHash: sha256(token) }).lean();
    if (known) await this.revokeFamily(known.familyId);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await RefreshTokenModel.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt: this.clock.now() } },
    );
  }
}
