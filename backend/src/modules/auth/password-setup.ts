import { createHash, randomBytes } from 'node:crypto';
import { AppError } from '../../common/errors';
import type { Clock, PasswordHasher } from '../../common/ports';
import type { TenantScope } from '../../common/tenancy';
import type { UserRepository } from '../users/users.repository';

/** How long a setup link works. */
export const SETUP_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * One-time links that let a person choose their own password, so an admin never has to make one up
 * and pass it on. The random token goes to the admin (to share with the person; email delivery is out
 * of scope here); only its hash is stored, so a database leak does not leak usable links.
 */
export class PasswordSetup {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock,
  ) {}

  /** Creates a fresh link for a user; any earlier link for them stops working. Returns the token. */
  async issue(scope: TenantScope, userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.clock.now().getTime() + SETUP_LINK_TTL_MS);
    if (!(await this.users.setPasswordSetup(scope, userId, hashToken(token), expiresAt))) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }
    return token;
  }

  /** Sets the password from a link. Unknown, used, expired and deactivated all get the same answer. */
  async complete(token: string, password: string): Promise<void> {
    const done = await this.users.completePasswordSetup(
      hashToken(token),
      await this.hasher.hash(password),
      this.clock.now(),
    );
    if (!done) {
      throw new AppError(
        400,
        'INVALID_SETUP_LINK',
        'This link has expired or was already used. Ask your administrator for a new one.',
      );
    }
  }
}
