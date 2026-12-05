import { randomBytes } from 'node:crypto';
import type { AuthTokens, SessionUser } from '@site/contracts';
import { unauthorized } from '../../core/errors';
import type { PasswordHasher } from '../../core/ports';
import type { AccessTokenService } from '../../infrastructure/auth/access-token-service';
import type { UserRepository, User } from '../users/users.repository';
import type { PermissionResolver } from './permission-resolver';
import type { RefreshTokenStore } from './refresh-token-store';

const INVALID_CREDENTIALS = 'Invalid email or password';

/** Narrow view of the organization module that authentication needs. */
export interface OrganizationStatusLookup {
  isActive(organizationId: string): Promise<boolean>;
}

export class AuthService {
  /** A real hash of a random string, made once with the same hasher, to equalise timing for unknown emails. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly resolver: PermissionResolver,
    private readonly access: AccessTokenService,
    private readonly refreshTokens: RefreshTokenStore,
    private readonly organizations: OrganizationStatusLookup,
  ) {}

  async login(email: string, password: string): Promise<AuthTokens> {
    const user = await this.users.findByEmailForAuth(email);
    // Same message for "no such user", "wrong password" and "disabled" so the API reveals nothing.
    // A hash comparison runs even for unknown users to keep timing similar.
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await this.hasher.verify(password, hash);
    if (!user || !passwordOk || !user.isActive || !(await this.organizationActive(user))) {
      throw unauthorized(INVALID_CREDENTIALS);
    }
    return this.startSession(user);
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const { userId, familyId } = await this.refreshTokens.consume(refreshToken);
    const user = await this.users.findByIdForAuth(userId);
    if (!user || !user.isActive || !(await this.organizationActive(user))) {
      throw unauthorized('Session expired, please sign in again');
    }
    return this.startSession(user, familyId);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.refreshTokens.revoke(refreshToken);
  }

  async me(userId: string): Promise<SessionUser> {
    const user = await this.users.findByIdForAuth(userId);
    if (!user || !user.isActive) throw unauthorized();
    return this.toSessionUser(user);
  }

  private async organizationActive(user: User): Promise<boolean> {
    return user.organizationId === null || this.organizations.isActive(user.organizationId);
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }

  private async startSession(user: User, familyId?: string): Promise<AuthTokens> {
    const authUser = await this.resolver.resolve(user);
    const refresh = await this.refreshTokens.issue(user.id, familyId);
    return {
      accessToken: this.access.sign(authUser),
      refreshToken: refresh.token,
      user: { ...this.toSessionFields(user), permissions: authUser.permissions },
    };
  }

  private async toSessionUser(user: User): Promise<SessionUser> {
    const authUser = await this.resolver.resolve(user);
    return { ...this.toSessionFields(user), permissions: authUser.permissions };
  }

  private toSessionFields(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      organizationId: user.organizationId,
      roleKey: user.roleKey,
      contractorId: user.contractorId,
    };
  }
}
