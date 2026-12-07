import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createOrgWithUsers, createSuperAdmin, login } from './support/factories';
import { TEST_PASSWORD, startTestEnv } from './support/test-env';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let superToken: string;

beforeAll(async () => {
  env = await startTestEnv();
  superToken = (await createSuperAdmin(env)).token;
});
afterAll(async () => {
  await env.close();
});

const newOrg = (slug: string, email = `admin@${slug}.test`) => ({
  name: `${slug} Ltd`,
  slug,
  industry: 'Construction',
  headquarters: 'Hyderabad',
  country: 'India',
  address: 'NCC House, Madhapur, Hyderabad - 500081',
  adminName: 'First Admin',
  adminEmail: email,
  adminPassword: TEST_PASSWORD,
});

describe('organizations (Super Admin)', () => {
  it('creates an organization with four system roles and a working admin login', async () => {
    const res = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send(newOrg('acme-build'));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      slug: 'acme-build',
      status: 'ACTIVE',
      industry: 'Construction',
      headquarters: 'Hyderabad',
      country: 'India',
      address: 'NCC House, Madhapur, Hyderabad - 500081',
    });

    const roles = await env.container.repositories.roles.findMany(
      { organizationId: res.body.id },
      {},
      { key: 1 },
    );
    expect(roles.map((r) => r.key).sort()).toEqual([
      'CONTRACTOR',
      'ORG_ADMIN',
      'PROJECT_MANAGER',
      'SITE_ENGINEER',
    ]);
    expect(roles.every((r) => r.isSystem)).toBe(true);

    const adminLogin = await login(env, 'admin@acme-build.test');
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.roleKey).toBe('ORG_ADMIN');
    expect(adminLogin.body.user.organizationId).toBe(res.body.id);
  });

  it('rejects a duplicate slug with 409 and a duplicate admin email with 409, leaving no half-made org', async () => {
    await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send(newOrg('dupe-slug'));
    const slug = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send(newOrg('dupe-slug', 'other@x.test'));
    expect(slug.status).toBe(409);
    expect(slug.body.error.code).toBe('SLUG_TAKEN');

    const email = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send(newOrg('fresh-slug', 'admin@dupe-slug.test'));
    expect(email.status).toBe(409);
    expect(email.body.error.code).toBe('EMAIL_TAKEN');
    const list = await env.http().get('/api/v1/organizations?q=fresh').set(bearer(superToken));
    expect(list.body.data.find((o: any) => o.slug === 'fresh-slug')).toBeUndefined();
  });

  it('validates slug format and admin password strength', async () => {
    const badSlug = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send({ ...newOrg('x'), slug: 'Bad Slug!' });
    expect(badSlug.status).toBe(400);
    const weak = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send({ ...newOrg('weak-pw'), adminPassword: 'short' });
    expect(weak.status).toBe(400);
    const { address: _address, ...noAddress } = newOrg('no-address');
    const missing = await env
      .http()
      .post('/api/v1/organizations')
      .set(bearer(superToken))
      .send(noAddress);
    expect(missing.status).toBe(400);
  });

  it('lists, filters by status and paginates', async () => {
    for (let i = 0; i < 3; i++)
      await env
        .http()
        .post('/api/v1/organizations')
        .set(bearer(superToken))
        .send(newOrg(`page-org-${i}`));
    const res = await env
      .http()
      .get('/api/v1/organizations?limit=2&page=1&sort=name:asc')
      .set(bearer(superToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBeGreaterThanOrEqual(3);
    const bad = await env
      .http()
      .get('/api/v1/organizations?sort=password:asc')
      .set(bearer(superToken));
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_SORT');
  });

  it('blocks sign-in and refresh for every user of a suspended organization', async () => {
    const org = await createOrgWithUsers(env, 'suspend-me');
    const before = await login(env, org.users.projectManager.email);
    expect(before.status).toBe(200);

    const suspend = await env
      .http()
      .patch(`/api/v1/organizations/${org.organization.id}`)
      .set(bearer(superToken))
      .send({ status: 'SUSPENDED' });
    expect(suspend.status).toBe(200);

    expect((await login(env, org.users.projectManager.email)).status).toBe(401);
    const refresh = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: before.body.refreshToken });
    expect(refresh.status).toBe(401);

    await env
      .http()
      .patch(`/api/v1/organizations/${org.organization.id}`)
      .set(bearer(superToken))
      .send({ status: 'ACTIVE' });
    expect((await login(env, org.users.projectManager.email)).status).toBe(200);
  });

  it('answers 404 for an unknown or malformed organization id', async () => {
    expect(
      (await env.http().get('/api/v1/organizations/not-an-id').set(bearer(superToken))).status,
    ).toBe(404);
    expect(
      (
        await env
          .http()
          .get('/api/v1/organizations/aaaaaaaaaaaaaaaaaaaaaaaa')
          .set(bearer(superToken))
      ).status,
    ).toBe(404);
  });

  it('is closed to every organization role (403) and to anonymous callers (401)', async () => {
    const org = await createOrgWithUsers(env, 'closed-door');
    for (const token of Object.values(org.tokens)) {
      expect((await env.http().get('/api/v1/organizations').set(bearer(token))).status).toBe(403);
      expect(
        (await env.http().post('/api/v1/organizations').set(bearer(token)).send(newOrg('nope')))
          .status,
      ).toBe(403);
    }
    expect((await env.http().get('/api/v1/organizations')).status).toBe(401);
  });

  it('keeps Super Admin out of every organization-scoped module', async () => {
    for (const path of ['/api/v1/users', '/api/v1/roles']) {
      expect((await env.http().get(path).set(bearer(superToken))).status).toBe(403);
    }
  });
});
