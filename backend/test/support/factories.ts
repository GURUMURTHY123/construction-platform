import { randomBytes } from 'node:crypto';
import { SYSTEM_ROLE_PERMISSIONS } from '@site/shared';
import type { RoleKey } from '@site/shared';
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

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export async function createSuperAdmin(env: TestEnv) {
  const user = await createUserWithRole(env, { organizationId: null, roleKey: 'SUPER_ADMIN' });
  const res = await login(env, user.email);
  return { user, token: res.body.accessToken as string };
}

export interface OrgFixture {
  organization: { id: string; name: string; slug: string };
  users: Record<
    'orgAdmin' | 'projectManager' | 'siteEngineer' | 'contractor',
    Awaited<ReturnType<typeof createUserWithRole>>
  >;
  tokens: Record<'orgAdmin' | 'projectManager' | 'siteEngineer' | 'contractor', string>;
}

/**
 * A real organization created through the service (so its four system roles exist), with one user per
 * organization role and an access token for each.
 */
export async function createOrgWithUsers(env: TestEnv, slug: string): Promise<OrgFixture> {
  const { organization, adminId } = await env.container.services.organizations.create({
    name: `${slug} Construction`,
    slug,
    industry: 'Construction',
    headquarters: 'Pune',
    country: 'India',
    address: 'Baner Road, Pune 411045',
    status: 'ACTIVE',
    adminName: 'Org Admin',
    adminEmail: `orgadmin@${slug}.test`,
    adminPassword: TEST_PASSWORD,
  });
  const scope = { organizationId: organization.id };
  const { users: repo, roles } = env.container.repositories;
  const { hasher } = env.container;
  const orgAdmin = (await repo.findById(scope, adminId))!;

  const extra = async (key: RoleKey, email: string) => {
    const role = (await roles.findOne(scope, { key }))!;
    return repo.insert(scope, {
      email,
      name: key,
      passwordHash: await hasher.hash(TEST_PASSWORD),
      roleId: role.id,
      roleKey: key,
      contractorId: null,
      isActive: true,
    });
  };
  const projectManager = await extra('PROJECT_MANAGER', `pm@${slug}.test`);
  const siteEngineer = await extra('SITE_ENGINEER', `engineer@${slug}.test`);
  const contractor = await extra('CONTRACTOR', `contractor@${slug}.test`);

  const token = async (email: string) => (await login(env, email)).body.accessToken as string;
  return {
    organization: { id: organization.id, name: organization.name, slug },
    users: { orgAdmin, projectManager, siteEngineer, contractor },
    tokens: {
      orgAdmin: await token(orgAdmin.email),
      projectManager: await token(projectManager.email),
      siteEngineer: await token(siteEngineer.email),
      contractor: await token(contractor.email),
    },
  };
}

export const projectBody = (over: Record<string, unknown> = {}) => ({
  name: 'Riverside Tower',
  description: 'Twelve storey residential block',
  location: { address: '14 Canal Road', city: 'Pune' },
  budget: 5_000_000,
  startDate: '2026-01-01',
  expectedEndDate: '2026-12-31',
  ...over,
});

/** Creates a project through the API and returns it. */
export async function createProject(
  env: TestEnv,
  token: string,
  over: Record<string, unknown> = {},
) {
  const res = await env.http().post('/api/v1/projects').set(bearer(token)).send(projectBody(over));
  if (res.status !== 201)
    throw new Error(`createProject failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; code: string; version: number; team: Array<{ userId: string }> };
}

/** A project whose team is the manager and the engineer of `org`; the manager's token creates it. */
export async function createTeamProject(
  env: TestEnv,
  org: OrgFixture,
  over: Record<string, unknown> = {},
) {
  const project = await createProject(env, org.tokens.projectManager, over);
  const res = await env
    .http()
    .put(`/api/v1/projects/${project.id}/team`)
    .set(bearer(org.tokens.projectManager))
    .send({
      version: project.version,
      team: [
        { userId: org.users.projectManager.id, projectRole: 'MANAGER' },
        { userId: org.users.siteEngineer.id, projectRole: 'ENGINEER' },
      ],
    });
  if (res.status !== 200) throw new Error(`team failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; version: number };
}

export async function createTask(
  env: TestEnv,
  token: string,
  projectId: string,
  over: Record<string, unknown> = {},
) {
  const res = await env
    .http()
    .post('/api/v1/tasks')
    .set(bearer(token))
    .send({ projectId, title: 'Pour foundation', ...over });
  if (res.status !== 201)
    throw new Error(`createTask failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as {
    id: string;
    version: number;
    position: number;
    status: string;
    dependsOn: string[];
    blockedBy: string[];
  };
}

/** Assignments the test controls directly (the real contractors module arrives in a later task). */
export class FakeAssignments {
  readonly assigned = new Set<string>();
  assign(contractorId: string, projectId: string) {
    this.assigned.add(`${contractorId}:${projectId}`);
  }
  async projectIdsForContractor(_scope: unknown, contractorId: string) {
    return [...this.assigned]
      .filter((k) => k.startsWith(`${contractorId}:`))
      .map((k) => k.split(':')[1]!);
  }
  async isAssigned(_scope: unknown, contractorId: string, projectId: string) {
    return this.assigned.has(`${contractorId}:${projectId}`);
  }
}

/** A contractor login linked to a contractor profile id. */
export async function createContractorLogin(
  env: TestEnv,
  organizationId: string,
  contractorId: string,
) {
  const user = await createUserWithRole(env, {
    organizationId,
    roleKey: 'CONTRACTOR',
    contractorId,
  });
  const res = await login(env, user.email);
  return { user, token: res.body.accessToken as string };
}

export const materialBody = (over: Record<string, unknown> = {}) => ({
  sku: `CEM-${Math.random().toString(36).slice(2, 7)}`.toUpperCase(),
  name: 'Portland cement 50kg',
  unit: 'BAG',
  unitCost: 385.5,
  onHand: 100,
  reorderLevel: 10,
  supplier: 'Shree Traders',
  ...over,
});

export async function createMaterial(
  env: TestEnv,
  token: string,
  over: Record<string, unknown> = {},
) {
  const res = await env
    .http()
    .post('/api/v1/materials')
    .set(bearer(token))
    .send(materialBody(over));
  if (res.status !== 201)
    throw new Error(`createMaterial failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as {
    id: string;
    sku: string;
    onHand: number;
    reserved: number;
    available: number;
    version: number;
  };
}

/** An extra site engineer in `org`, with a login token. */
export async function addEngineer(env: TestEnv, org: OrgFixture, label: string) {
  const user = await createUserWithRole(env, {
    organizationId: org.organization.id,
    roleKey: 'SITE_ENGINEER',
    email: `${label}@${org.organization.slug}.test`,
  });
  const res = await login(env, user.email);
  return { user, token: res.body.accessToken as string };
}

/** A project managed by the org's manager whose engineers are exactly `engineerIds`. */
export async function createProjectWithEngineers(
  env: TestEnv,
  org: OrgFixture,
  engineerIds: string[],
  over: Record<string, unknown> = {},
) {
  const project = await createProject(env, org.tokens.projectManager, over);
  const res = await env
    .http()
    .put(`/api/v1/projects/${project.id}/team`)
    .set(bearer(org.tokens.projectManager))
    .send({
      version: project.version,
      team: [
        { userId: org.users.projectManager.id, projectRole: 'MANAGER' },
        ...engineerIds.map((userId) => ({ userId, projectRole: 'ENGINEER' })),
      ],
    });
  if (res.status !== 200) throw new Error(`team failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; code: string; version: number };
}

export function requestMaterial(
  env: TestEnv,
  token: string,
  body: { projectId: string; materialId: string; quantity: number; note?: string },
  idempotencyKey?: string,
) {
  const request = env.http().post('/api/v1/material-requests').set(bearer(token));
  if (idempotencyKey !== undefined) request.set('idempotency-key', idempotencyKey);
  return request.send(body);
}

export const decide = (
  env: TestEnv,
  token: string,
  approvalId: string,
  decision: 'APPROVE' | 'REJECT',
  comment?: string,
) =>
  env
    .http()
    .post(`/api/v1/approvals/${approvalId}/decision`)
    .set(bearer(token))
    .send({ decision, ...(comment ? { comment } : {}) });

let contractorCounter = 0;

/** Creates a contractor through the API (with a login unless `loginPassword` is null). */
export async function createContractor(
  env: TestEnv,
  token: string,
  over: Record<string, unknown> = {},
) {
  const n = ++contractorCounter;
  const res = await env
    .http()
    .post('/api/v1/contractors')
    .set(bearer(token))
    .send({
      name: `Contractor ${n}`,
      company: `Builders ${n} Pvt Ltd`,
      trade: 'Plumbing',
      email: `contractor${n}-${Math.random().toString(36).slice(2, 6)}@vendors.test`,
      phone: '+91 98765 43210',
      loginPassword: 'Passw0rd!',
      ...over,
    });
  if (res.status !== 201)
    throw new Error(`createContractor failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; email: string; version: number; hasLogin: boolean };
}

export async function createAssignment(
  env: TestEnv,
  token: string,
  contractorId: string,
  projectId: string,
  over: Record<string, unknown> = {},
) {
  const res = await env
    .http()
    .post(`/api/v1/contractors/${contractorId}/assignments`)
    .set(bearer(token))
    .send({
      projectId,
      scope: `Plumbing work ${Math.random().toString(36).slice(2, 7)}`,
      agreedCost: 100_000,
      ...over,
    });
  if (res.status !== 201)
    throw new Error(`createAssignment failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as {
    id: string;
    agreedCost: number;
    remainingCost: number;
    percentComplete: number;
  };
}

/** A contractor with a login, an assignment on a new project, and a token. */
export async function createContractorWithWork(
  env: TestEnv,
  org: OrgFixture,
  over: { agreedCost?: number; projectId?: string } = {},
) {
  const projectId =
    over.projectId ?? (await createProjectWithEngineers(env, org, [org.users.siteEngineer.id])).id;
  const contractor = await createContractor(env, org.tokens.projectManager);
  const assignment = await createAssignment(
    env,
    org.tokens.projectManager,
    contractor.id,
    projectId,
    {
      agreedCost: over.agreedCost ?? 100_000,
    },
  );
  const loginRes = await login(env, contractor.email);
  return {
    contractor,
    assignment,
    projectId,
    token: loginRes.body.accessToken as string,
    userId: loginRes.body.user.id as string,
  };
}
