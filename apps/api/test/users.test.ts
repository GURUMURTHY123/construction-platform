import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createOrgWithUsers, createSuperAdmin, login } from './support/factories';
import { TEST_PASSWORD, startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;
let superToken: string;

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'users-a');
  orgB = await createOrgWithUsers(env, 'users-b');
  superToken = (await createSuperAdmin(env)).token;
});
afterAll(async () => {
  await env.close();
});

const roleId = async (org: OrgFixture, key: string) =>
  (await env.container.repositories.roles.findOne(
    { organizationId: org.organization.id },
    { key },
  ))!.id;

const newUser = async (
  org: OrgFixture,
  key = 'SITE_ENGINEER',
  over: Record<string, unknown> = {},
) => ({
  name: 'New Person',
  email: `person-${Math.random().toString(36).slice(2, 8)}@${org.organization.slug}.test`,
  password: TEST_PASSWORD,
  roleId: await roleId(org, key),
  ...over,
});

describe('role permissions matrix (users module)', () => {
  const expectations: Array<
    [
      string,
      'orgAdmin' | 'projectManager' | 'siteEngineer' | 'contractor' | 'super',
      number,
      number,
    ]
  > = [
    ['ORG_ADMIN', 'orgAdmin', 200, 201],
    ['PROJECT_MANAGER', 'projectManager', 200, 403],
    ['SITE_ENGINEER', 'siteEngineer', 403, 403],
    ['CONTRACTOR', 'contractor', 403, 403],
    ['SUPER_ADMIN', 'super', 403, 403],
  ];
  for (const [label, who, listStatus, createStatus] of expectations) {
    it(`${label}: GET /users is ${listStatus}, POST /users is ${createStatus}`, async () => {
      const token = who === 'super' ? superToken : orgA.tokens[who];
      expect((await env.http().get('/api/v1/users').set(bearer(token))).status).toBe(listStatus);
      const body = await newUser(orgA);
      expect((await env.http().post('/api/v1/users').set(bearer(token)).send(body)).status).toBe(
        createStatus,
      );
    });
  }

  it('anonymous callers get 401', async () => {
    expect((await env.http().get('/api/v1/users')).status).toBe(401);
  });
});

describe('creating users', () => {
  it('creates a user who can sign in, and never returns the password hash', async () => {
    const body = await newUser(orgA, 'PROJECT_MANAGER');
    const res = await env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      email: body.email,
      roleKey: 'PROJECT_MANAGER',
      isActive: true,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    expect((await login(env, body.email)).status).toBe(200);
  });

  it('rejects an email already used anywhere (409), including two simultaneous creates', async () => {
    const body = await newUser(orgA);
    const results = await Promise.all([
      env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send(body),
      env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send(body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

    const otherOrg = await env
      .http()
      .post('/api/v1/users')
      .set(bearer(orgB.tokens.orgAdmin))
      .send({ ...(await newUser(orgB)), email: body.email });
    expect(otherOrg.status).toBe(409);
  });

  it('rejects weak passwords, bad emails and short names with 400', async () => {
    const base = await newUser(orgA);
    for (const patch of [
      { password: 'short' },
      { password: 'allletters' },
      { email: 'nope' },
      { name: 'x' },
      { roleId: 'abc' },
    ]) {
      const res = await env
        .http()
        .post('/api/v1/users')
        .set(bearer(orgA.tokens.orgAdmin))
        .send({ ...base, ...patch });
      expect(res.status).toBe(400);
    }
  });

  it('refuses a role from another organization or a role that does not exist (422)', async () => {
    const foreign = await env
      .http()
      .post('/api/v1/users')
      .set(bearer(orgA.tokens.orgAdmin))
      .send(await newUser(orgA, 'SITE_ENGINEER', { roleId: await roleId(orgB, 'ORG_ADMIN') }));
    expect(foreign.status).toBe(422);
    expect(foreign.body.error.code).toBe('INVALID_ROLE');
    const ghost = await env
      .http()
      .post('/api/v1/users')
      .set(bearer(orgA.tokens.orgAdmin))
      .send(await newUser(orgA, 'SITE_ENGINEER', { roleId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }));
    expect(ghost.status).toBe(422);
  });

  it('ignores any attempt to choose an organization or contractor link in the body', async () => {
    const res = await env
      .http()
      .post('/api/v1/users')
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ ...(await newUser(orgA)), organizationId: orgB.organization.id, contractorId: 'x' });
    expect(res.status).toBe(201);
    expect(
      (await env.container.repositories.users.findByEmailForAuth(res.body.email))!.organizationId,
    ).toBe(orgA.organization.id);
    expect(res.body.contractorId).toBeNull();
  });
});

describe('organization isolation (users)', () => {
  it('never lists, reads, edits or deactivates users of another organization (404)', async () => {
    const theirs = orgB.users.siteEngineer;
    const asA = bearer(orgA.tokens.orgAdmin);

    const list = await env.http().get('/api/v1/users?limit=100').set(asA);
    expect(
      list.body.data.every(
        (u: any) => u.email.endsWith('@users-a.test') || !u.email.endsWith('@users-b.test'),
      ),
    ).toBe(true);
    expect(list.body.data.some((u: any) => u.id === theirs.id)).toBe(false);

    expect((await env.http().get(`/api/v1/users/${theirs.id}`).set(asA)).status).toBe(404);
    expect(
      (await env.http().patch(`/api/v1/users/${theirs.id}`).set(asA).send({ isActive: false }))
        .status,
    ).toBe(404);
    expect(
      (await env.http().patch(`/api/v1/users/${theirs.id}`).set(asA).send({ name: 'Hijacked' }))
        .status,
    ).toBe(404);

    const still = await env.container.repositories.users.findByIdForAuth(theirs.id);
    expect(still!.isActive).toBe(true);
    expect(still!.name).not.toBe('Hijacked');
  });

  it('does not let a search term reveal another organization’s users', async () => {
    const res = await env.http().get('/api/v1/users?q=users-b').set(bearer(orgA.tokens.orgAdmin));
    expect(res.body.data.every((u: any) => !u.email.endsWith('@users-b.test'))).toBe(true);
  });
});

describe('updating users', () => {
  it('changes name, role and active state; a deactivated user can no longer sign in', async () => {
    const created = (
      await env
        .http()
        .post('/api/v1/users')
        .set(bearer(orgA.tokens.orgAdmin))
        .send(await newUser(orgA))
    ).body;
    const pm = await roleId(orgA, 'PROJECT_MANAGER');
    const res = await env
      .http()
      .patch(`/api/v1/users/${created.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ name: 'Renamed Person', roleId: pm });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Renamed Person', roleKey: 'PROJECT_MANAGER' });

    await env
      .http()
      .patch(`/api/v1/users/${created.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ isActive: false });
    expect((await login(env, created.email)).status).toBe(401);
  });

  it('resets a password: the old one stops working and the new one works', async () => {
    const body = await newUser(orgA);
    const created = (
      await env.http().post('/api/v1/users').set(bearer(orgA.tokens.orgAdmin)).send(body)
    ).body;
    await env
      .http()
      .patch(`/api/v1/users/${created.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ password: 'BrandNew123' });
    expect((await login(env, body.email, TEST_PASSWORD)).status).toBe(401);
    expect((await login(env, body.email, 'BrandNew123')).status).toBe(200);
  });

  it('refuses to let you change your own role or deactivate yourself', async () => {
    const me = orgA.users.orgAdmin;
    const self = await env
      .http()
      .patch(`/api/v1/users/${me.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ isActive: false });
    expect(self.status).toBe(422);
    expect(self.body.error.code).toBe('CANNOT_MODIFY_SELF');
    const demote = await env
      .http()
      .patch(`/api/v1/users/${me.id}`)
      .set(bearer(orgA.tokens.orgAdmin))
      .send({ roleId: await roleId(orgA, 'SITE_ENGINEER') });
    expect(demote.status).toBe(422);
  });

  it('never leaves the organization without an active administrator', async () => {
    const org = await createOrgWithUsers(env, 'last-admin');
    const admin = bearer(org.tokens.orgAdmin);

    // A non-admin who may manage users (so the actor is never the target).
    const role = (
      await env
        .http()
        .post('/api/v1/roles')
        .set(admin)
        .send({ name: 'User Manager', permissions: { users: 'FULL' } })
    ).body;
    const managerBody = await newUser(org, 'SITE_ENGINEER', { roleId: role.id });
    await env.http().post('/api/v1/users').set(admin).send(managerBody);
    const manager = bearer((await login(env, managerBody.email)).body.accessToken);

    // Exactly one active admin: nobody can deactivate or demote it.
    const deactivate = await env
      .http()
      .patch(`/api/v1/users/${org.users.orgAdmin.id}`)
      .set(manager)
      .send({ isActive: false });
    expect(deactivate.status).toBe(422);
    expect(deactivate.body.error.code).toBe('LAST_ADMIN');
    const demote = await env
      .http()
      .patch(`/api/v1/users/${org.users.orgAdmin.id}`)
      .set(manager)
      .send({ roleId: await roleId(org, 'SITE_ENGINEER') });
    expect(demote.status).toBe(422);

    // With a second active admin, the first may go ...
    const second = (
      await env
        .http()
        .post('/api/v1/users')
        .set(admin)
        .send(await newUser(org, 'ORG_ADMIN'))
    ).body;
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/users/${org.users.orgAdmin.id}`)
          .set(manager)
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    // ... and now the second is the last one.
    const last = await env
      .http()
      .patch(`/api/v1/users/${second.id}`)
      .set(manager)
      .send({ isActive: false });
    expect(last.status).toBe(422);
    expect(last.body.error.code).toBe('LAST_ADMIN');
  });

  it('rejects an empty update and an unknown user id', async () => {
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/users/${orgA.users.siteEngineer.id}`)
          .set(bearer(orgA.tokens.orgAdmin))
          .send({})
      ).status,
    ).toBe(400);
    expect(
      (
        await env
          .http()
          .patch('/api/v1/users/aaaaaaaaaaaaaaaaaaaaaaaa')
          .set(bearer(orgA.tokens.orgAdmin))
          .send({ name: 'Nobody Here' })
      ).status,
    ).toBe(404);
  });
});

describe('listing users', () => {
  it('filters by role and active state, searches by name, sorts and paginates without overlap', async () => {
    const org = await createOrgWithUsers(env, 'list-users');
    for (let i = 0; i < 6; i++) {
      await env
        .http()
        .post('/api/v1/users')
        .set(bearer(org.tokens.orgAdmin))
        .send(await newUser(org, 'SITE_ENGINEER', { name: `Zed Engineer ${i}` }));
    }
    const engineers = await env
      .http()
      .get('/api/v1/users?roleKey=SITE_ENGINEER&limit=100')
      .set(bearer(org.tokens.orgAdmin));
    expect(engineers.body.data.every((u: any) => u.roleKey === 'SITE_ENGINEER')).toBe(true);
    expect(engineers.body.total).toBe(7);

    const search = await env.http().get('/api/v1/users?q=Zed').set(bearer(org.tokens.orgAdmin));
    expect(search.body.total).toBe(6);

    const page1 = await env
      .http()
      .get('/api/v1/users?limit=3&page=1&sort=email:asc')
      .set(bearer(org.tokens.orgAdmin));
    const page2 = await env
      .http()
      .get('/api/v1/users?limit=3&page=2&sort=email:asc')
      .set(bearer(org.tokens.orgAdmin));
    const ids = [...page1.body.data, ...page2.body.data].map((u: any) => u.id);
    expect(new Set(ids).size).toBe(6);
    const emails = [...page1.body.data, ...page2.body.data].map((u: any) => u.email);
    expect(emails).toEqual([...emails].sort());
    expect(page1.body.totalPages).toBe(Math.ceil(page1.body.total / 3));

    await env
      .http()
      .patch(`/api/v1/users/${engineers.body.data[0].id}`)
      .set(bearer(org.tokens.orgAdmin))
      .send({ isActive: false });
    const inactive = await env
      .http()
      .get('/api/v1/users?isActive=false')
      .set(bearer(org.tokens.orgAdmin));
    expect(inactive.body.total).toBe(1);
  });

  it('rejects limit above 100, a bad sort and an unknown sort field', async () => {
    for (const q of ['limit=101', 'limit=0', 'page=0', 'sort=email', 'sort=passwordHash:asc']) {
      expect(
        (await env.http().get(`/api/v1/users?${q}`).set(bearer(orgA.tokens.orgAdmin))).status,
      ).toBe(400);
    }
  });
});
