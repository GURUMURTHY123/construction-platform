import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createOrgWithUsers, login } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'roles-a');
  orgB = await createOrgWithUsers(env, 'roles-b');
});
afterAll(async () => {
  await env.close();
});

const roleByKey = async (org: OrgFixture, key: string) =>
  (await env.container.repositories.roles.findOne(
    { organizationId: org.organization.id },
    { key },
  ))!;

describe('role management', () => {
  it('lists the four system roles for the organization', async () => {
    const res = await env.http().get('/api/v1/roles').set(bearer(orgA.tokens.orgAdmin));
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: any) => r.key).sort()).toEqual([
      'CONTRACTOR',
      'ORG_ADMIN',
      'PROJECT_MANAGER',
      'SITE_ENGINEER',
    ]);
  });

  it('creates a custom role, filling unmentioned modules with NONE and forcing organizations to NONE', async () => {
    const res = await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({
        name: 'Safety Officer',
        permissions: { projects: 'VIEW', documents: 'EDIT', organizations: 'FULL' },
      });
    expect(res.status).toBe(201);
    expect(res.body.isSystem).toBe(false);
    expect(res.body.key).toMatch(/^CUSTOM_/);
    expect(res.body.permissions).toMatchObject({
      projects: 'VIEW',
      documents: 'EDIT',
      tasks: 'NONE',
      organizations: 'NONE',
    });
  });

  it('rejects an invalid permission level or module', async () => {
    const level = await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ name: 'Bad Level', permissions: { projects: 'GOD' } });
    expect(level.status).toBe(400);
    const module = await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ name: 'Bad Module', permissions: { payroll: 'FULL' } });
    expect(module.status).toBe(400);
  });

  it('refuses a duplicate role name, ignoring case', async () => {
    await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ name: 'Estimator', permissions: {} });
    const dup = await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ name: 'ESTIMATOR', permissions: {} });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ROLE_NAME_TAKEN');
  });

  it('allows the same role name in another organization', async () => {
    const res = await env
      .http()
      .post('/api/v1/roles')
      .set(bearer(orgB.tokens.orgAdmin))
      .send({ name: 'Estimator', permissions: {} });
    expect(res.status).toBe(201);
  });

  it('protects system roles: no rename, no delete, and the admin role cannot be edited at all', async () => {
    const pm = await roleByKey(orgA, 'PROJECT_MANAGER');
    const admin = await roleByKey(orgA, 'ORG_ADMIN');
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/roles/${pm.id}`)
          .set(bearer(orgA.tokens.orgAdmin))
          .send({ name: 'Boss' })
      ).status,
    ).toBe(422);
    expect(
      (await env.http().delete(`/api/v1/roles/${pm.id}`).set(bearer(orgA.tokens.orgAdmin))).status,
    ).toBe(422);
    const lock = await env
      .http()
      .patch(`/api/v1/roles/${admin.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ permissions: { users: 'NONE' } });
    expect(lock.status).toBe(422);
    expect(lock.body.error.code).toBe('ROLE_LOCKED');
  });

  it('lets a non-admin system role have its permissions adjusted', async () => {
    const engineer = await roleByKey(orgA, 'SITE_ENGINEER');
    const res = await env
      .http()
      .patch(`/api/v1/roles/${engineer.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ permissions: { budget: 'VIEW' } });
    expect(res.status).toBe(200);
    expect(res.body.permissions.budget).toBe('VIEW');
    expect(res.body.permissions.tasks).toBe('EDIT'); // untouched modules keep their level
    await env
      .http()
      .patch(`/api/v1/roles/${engineer.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ permissions: { budget: 'NONE' } });
  });

  it('refuses to delete a role that users still hold, then deletes it once they are moved', async () => {
    const role = (
      await env
        .http()
        .post('/api/v1/roles')
        .set(bearer(orgA.tokens.orgAdmin))
        .send({ name: 'Temp Role', permissions: {} })
    ).body;
    const user = (
      await env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send({
        name: 'Temp Holder',
        email: 'temp.holder@roles-a.test',
        password: 'Passw0rd!',
        roleId: role.id,
      })
    ).body;
    const blocked = await env
      .http()
      .delete(`/api/v1/roles/${role.id}`)
      .set(bearer(orgA.tokens.orgAdmin));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('ROLE_IN_USE');

    const pm = await roleByKey(orgA, 'PROJECT_MANAGER');
    await env
      .http()
      .patch(`/api/v1/users/${user.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ roleId: pm.id });
    expect(
      (await env.http().delete(`/api/v1/roles/${role.id}`).set(bearer(orgA.tokens.orgAdmin)))
        .status,
    ).toBe(204);
  });
});

describe('custom roles change what a user can do', () => {
  it('a role with users:VIEW can list users but not create them, and edits apply after refresh', async () => {
    const role = (
      await env
        .http()
        .post('/api/v1/roles')
        .set(bearer(orgA.tokens.orgAdmin))
        .send({ name: 'Directory Reader', permissions: { users: 'VIEW' } })
    ).body;
    await env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send({
      name: 'Reader',
      email: 'reader@roles-a.test',
      password: 'Passw0rd!',
      roleId: role.id,
    });
    const session = await login(env, 'reader@roles-a.test');
    const token = session.body.accessToken as string;
    expect((await env.http().get('/api/v1/users').set(bearer(token))).status).toBe(200);
    expect(
      (
        await env
          .http()
          .post('/api/v1/users')
          .set(bearer(token))
          .send({ name: 'X Y', email: 'xy@roles-a.test', password: 'Passw0rd!', roleId: role.id })
      ).status,
    ).toBe(403);
    expect((await env.http().get('/api/v1/roles').set(bearer(token))).status).toBe(403);

    // Promote the role; the current token is unchanged, the refreshed one is stronger.
    await env
      .http()
      .patch(`/api/v1/roles/${role.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ permissions: { users: 'FULL' } });
    expect(
      (
        await env
          .http()
          .post('/api/v1/users')
          .set(bearer(token))
          .send({ name: 'X Y', email: 'xy@roles-a.test', password: 'Passw0rd!', roleId: role.id })
      ).status,
    ).toBe(403);
    const refreshed = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session.body.refreshToken });
    expect(
      (
        await env
          .http()
          .post('/api/v1/users')
          .set(bearer(refreshed.body.accessToken))
          .send({ name: 'X Y', email: 'xy@roles-a.test', password: 'Passw0rd!', roleId: role.id })
      ).status,
    ).toBe(201);
  });
});

describe('role permissions and isolation', () => {
  it('only the Organization Admin can manage roles; others get 403', async () => {
    for (const token of [
      orgA.tokens.projectManager,
      orgA.tokens.siteEngineer,
      orgA.tokens.contractor,
    ]) {
      expect((await env.http().get('/api/v1/roles').set(bearer(token))).status).toBe(403);
      expect(
        (
          await env
            .http()
            .post('/api/v1/roles')
            .set(bearer(token))
            .send({ name: 'Sneaky', permissions: {} })
        ).status,
      ).toBe(403);
    }
  });

  it('never exposes or touches another organization’s roles (404, not 403)', async () => {
    const theirs = await roleByKey(orgB, 'SITE_ENGINEER');
    const asA = bearer(orgA.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/roles/${theirs.id}`).set(asA)).status).toBe(404);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/roles/${theirs.id}`)
          .set(asA)
          .send({ permissions: { budget: 'FULL' } })
      ).status,
    ).toBe(404);
    expect((await env.http().delete(`/api/v1/roles/${theirs.id}`).set(asA)).status).toBe(404);

    const list = await env.http().get('/api/v1/roles?limit=100').set(asA);
    expect(list.body.data.some((r: any) => r.id === theirs.id)).toBe(false);
    const still = await env.container.repositories.roles.findById(
      { organizationId: orgB.organization.id },
      theirs.id,
    );
    expect(still!.permissions.budget).toBe('NONE');
  });
});
