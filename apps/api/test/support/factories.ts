import { randomBytes } from 'node:crypto';
import { SYSTEM_ROLE_PERMISSIONS } from '@site/contracts';
import type { RoleKey } from '@site/contracts';
import { TEST_PASSWORD } from './test-env';
import type { TestEnv } from './test-env';

export const newId = () => randomBytes(12).toString('hex');

/** Creates (or reuses) the organization's role for `roleKey` and a user holding it. */
export async function createUserWithRole(
  env: TestEnv,
  opts: {
    organizationId: string | null;
    roleKey: RoleKey;
    email?: string;
    password?: string;
    isActive?: boolean;
    contractorId?: string | null;
  },
) {
  const { repositories, hasher } = env.container;
  const email = opts.email ?? `${opts.roleKey.toLowerCase()}-${newId()}@test.local`;
  const passwordHash = await hasher.hash(opts.password ?? TEST_PASSWORD);

  if (opts.organizationId === null) {
    return repositories.users.insertPlatformUser({
      email,
      passwordHash,
      name: opts.roleKey,
      roleId: null,
      roleKey: opts.roleKey,
      contractorId: null,
      isActive: opts.isActive ?? true,
    });
  }

  const scope = { organizationId: opts.organizationId };
  const role =
    (await repositories.roles.findOne(scope, { key: opts.roleKey })) ??
    (await repositories.roles.insert(scope, {
      key: opts.roleKey,
      name: opts.roleKey,
      isSystem: true,
      permissions: SYSTEM_ROLE_PERMISSIONS[opts.roleKey],
    }));
  return repositories.users.insert(scope, {
    email,
    passwordHash,
    name: opts.roleKey,
    roleId: role.id,
    roleKey: opts.roleKey,
    contractorId: opts.contractorId ?? null,
    isActive: opts.isActive ?? true,
  });
}

export async function login(env: TestEnv, email: string, password: string = TEST_PASSWORD) {
  const res = await env.http().post('/api/v1/auth/login').send({ email, password });
  return res;
}
