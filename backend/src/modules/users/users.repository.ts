import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { UserModel } from './users.schema';
import type { UserDoc } from './users.schema';

export type User = UserDoc & { id: string };

export class UserRepository extends TenantRepository<UserDoc> {
  constructor() {
    super(UserModel);
  }

  /**
   * Authentication happens before an organization is known, so these two lookups are deliberately NOT
   * tenant-scoped. They are used only by the auth module.
   */
  async findByEmailForAuth(email: string): Promise<User | null> {
    return this.toPlain(await this.model.findOne({ email: email.toLowerCase() }).lean());
  }

  async findByIdForAuth(id: string): Promise<User | null> {
    if (!isValidId(id)) return null;
    return this.toPlain(await this.model.findById(id).lean());
  }

  /** Stores a new setup link for a user (replacing any earlier one, which stops working). */
  async setPasswordSetup(
    scope: TenantScope,
    id: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    if (!isValidId(id)) return false;
    const result = await this.model.updateOne(this.scoped(scope, { _id: id }), {
      $set: { passwordSetupTokenHash: tokenHash, passwordSetupExpiresAt: expiresAt },
    });
    return result.matchedCount === 1;
  }

  /**
   * Redeems a setup link: sets the password and clears the token in one atomic update, matched on the
   * token being current and unexpired. So a link works once, even if it is submitted twice at once.
   * Not tenant-scoped: the person is not signed in, the token alone identifies them.
   */
  async completePasswordSetup(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<boolean> {
    const result = await this.model.updateOne(
      { passwordSetupTokenHash: tokenHash, passwordSetupExpiresAt: { $gt: now }, isActive: true },
      {
        $set: { passwordHash, passwordSetupTokenHash: null, passwordSetupExpiresAt: null },
      },
    );
    return result.modifiedCount === 1;
  }

  /** Platform users (no organization) are created through this explicit method only. */
  async insertPlatformUser(
    data: Omit<
      UserDoc,
      | 'organizationId'
      | 'createdAt'
      | 'updatedAt'
      | 'passwordSetupTokenHash'
      | 'passwordSetupExpiresAt'
    >,
  ): Promise<User> {
    const created = await this.model.create({ ...data, organizationId: null });
    return this.toPlain(created.toObject()) as User;
  }

  async deleteForOrganization(scope: TenantScope): Promise<void> {
    await this.model.deleteMany(this.scoped(scope));
  }
}
