import type { AuthUser } from '../common/context';
import type { PermissionResolver } from '../modules/auth/permission-resolver';
import type { UserRepository } from '../modules/users/users.repository';

/**
 * Finds the identity a seeded user would have after logging in. It builds the same AuthUser the real
 * sign-in does (the permission resolver reads the user's role), without paying for a password check.
 * The seeder passes it to the services, so every rule that depends on "who is asking" applies.
 */
export class ActorDirectory {
  private readonly cache = new Map<string, AuthUser>();

  constructor(
    private readonly users: UserRepository,
    private readonly resolver: PermissionResolver,
  ) {}

  async byEmail(email: string): Promise<AuthUser> {
    const cached = this.cache.get(email);
    if (cached) return cached;
    const user = await this.users.findByEmailForAuth(email);
    if (!user) throw new Error(`Seeder: no user with email ${email}`);
    const actor = await this.resolver.resolve(user);
    this.cache.set(email, actor);
    return actor;
  }
}
