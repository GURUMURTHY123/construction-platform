import type { Env } from './config/env';
import { systemClock } from './core/ports';
import type { Clock, PasswordHasher } from './core/ports';
import type { EventBus } from './core/events';
import { AccessTokenService } from './infrastructure/auth/access-token-service';
import { BcryptHasher } from './infrastructure/auth/bcrypt-hasher';
import { InMemoryEventBus } from './infrastructure/events/in-memory-event-bus';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { PermissionResolver } from './modules/auth/permission-resolver';
import { RefreshTokenStore } from './modules/auth/refresh-token-store';
import { RoleRepository } from './modules/roles/roles.repository';
import { UserRepository } from './modules/users/users.repository';

export interface ContainerOverrides {
  bus?: EventBus;
  clock?: Clock;
  hasher?: PasswordHasher;
}

/**
 * Composition root: the only place where concrete classes are chosen and wired together.
 * Everything else receives its collaborators through constructors.
 */
export function buildContainer(env: Env, overrides: ContainerOverrides = {}) {
  const clock = overrides.clock ?? systemClock;
  const bus = overrides.bus ?? new InMemoryEventBus();
  const hasher = overrides.hasher ?? new BcryptHasher();

  const users = new UserRepository();
  const roles = new RoleRepository();

  const accessTokens = new AccessTokenService(env.JWT_ACCESS_SECRET, env.ACCESS_TOKEN_TTL);
  const refreshTokens = new RefreshTokenStore(env.REFRESH_TOKEN_TTL_DAYS, clock);
  const permissionResolver = new PermissionResolver(roles);
  const authService = new AuthService(
    users,
    hasher,
    permissionResolver,
    accessTokens,
    refreshTokens,
  );

  return {
    env,
    clock,
    bus,
    hasher,
    repositories: { users, roles },
    services: { auth: authService, permissionResolver },
    infrastructure: { accessTokens, refreshTokens },
    controllers: { auth: new AuthController(authService) },
  };
}

export type Container = ReturnType<typeof buildContainer>;
