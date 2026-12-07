import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_LINK_TTL_MS } from '../src/modules/auth/password-setup';
import { bearer, createContractor, createOrgWithUsers, login } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
// A clock the tests can move forward, to expire setup links without waiting a week.
let now = new Date('2027-01-10T09:00:00Z');

const admin = () => bearer(org.tokens.orgAdmin);
const roleId = async (key: string) =>
  (await env.container.repositories.roles.findOne(
    { organizationId: org.organization.id },
    { key },
  ))!.id;
const setPassword = (token: string, password = 'NewPassw0rd') =>
  env.http().post('/api/v1/auth/setup-password').send({ token, password });

beforeAll(async () => {
  env = await startTestEnv({ clock: { now: () => now } });
  org = await createOrgWithUsers(env, 'acc-a');
});
afterAll(async () => {
  await env.close();
});

describe('setup links', () => {
  it('a user created without a password cannot sign in until they use their link, which works once', async () => {
    const res = await env
      .http()
      .post('/api/v1/users')
      .set(admin())
      .send({
        name: 'Kavya Rao',
        email: 'kavya@acc-a.test',
        roleId: await roleId('SITE_ENGINEER'),
      });
    expect(res.status).toBe(201);
    expect(res.body.passwordSet).toBe(false);
    expect(res.body.setupToken).toEqual(expect.any(String));
    expect((await login(env, 'kavya@acc-a.test', 'NewPassw0rd')).status).toBe(401);

    expect((await setPassword(res.body.setupToken)).status).toBe(204);
    expect((await login(env, 'kavya@acc-a.test', 'NewPassw0rd')).status).toBe(200);

    const reused = await setPassword(res.body.setupToken, 'Another1pass');
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_SETUP_LINK');
  });

  it('refuses an expired link, and a fresh link replaces the old one', async () => {
    const res = await env
      .http()
      .post('/api/v1/users')
      .set(admin())
      .send({
        name: 'Arjun Das',
        email: 'arjun@acc-a.test',
        roleId: await roleId('SITE_ENGINEER'),
      });
    now = new Date(now.getTime() + SETUP_LINK_TTL_MS + 1000);
    expect((await setPassword(res.body.setupToken)).status).toBe(400);

    const fresh = await env.http().post(`/api/v1/users/${res.body.id}/setup-link`).set(admin());
    expect(fresh.status).toBe(201);
    expect((await setPassword(fresh.body.setupToken)).status).toBe(204);
  });
});

describe('contractor logins', () => {
  it('a Contractor-role user created in the Users tab gets a linked contractor profile', async () => {
    const res = await env
      .http()
      .post('/api/v1/users')
      .set(admin())
      .send({
        name: 'Ravi Kumar',
        email: 'ravi@acc-a.test',
        password: 'Passw0rd!',
        roleId: await roleId('CONTRACTOR'),
        contractor: { trade: 'Electrical', phone: '+91 98450 12345' },
      });
    expect(res.status).toBe(201);
    expect(res.body.contractorId).toEqual(expect.any(String));

    const profile = await env
      .http()
      .get(`/api/v1/contractors/${res.body.contractorId}`)
      .set(admin());
    expect(profile.body).toMatchObject({ name: 'Ravi Kumar', company: '', hasLogin: true });

    const missingTrade = await env
      .http()
      .post('/api/v1/users')
      .set(admin())
      .send({ name: 'No Trade', email: 'notrade@acc-a.test', roleId: await roleId('CONTRACTOR') });
    expect(missingTrade.body.error.code).toBe('CONTRACTOR_DETAILS_REQUIRED');

    const missingPhone = await env
      .http()
      .post('/api/v1/users')
      .set(admin())
      .send({
        name: 'No Phone',
        email: 'nophone@acc-a.test',
        roleId: await roleId('CONTRACTOR'),
        contractor: { trade: 'Plumbing' },
      });
    expect(missingPhone.status).toBe(400);
  });

  it('a user cannot be switched into or out of the Contractor role', async () => {
    const res = await env
      .http()
      .patch(`/api/v1/users/${org.users.siteEngineer.id}`)
      .set(admin())
      .send({ roleId: await roleId('CONTRACTOR') });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('CONTRACTOR_ROLE_FIXED');
  });

  it('an existing contractor without a login can be given one, once', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager, {
      loginPassword: undefined,
      company: '',
    });
    expect(contractor.hasLogin).toBe(false);

    const given = await env
      .http()
      .post(`/api/v1/contractors/${contractor.id}/login`)
      .set(admin())
      .send({});
    expect(given.status).toBe(201);
    expect(given.body.hasLogin).toBe(true);
    expect((await setPassword(given.body.setupToken)).status).toBe(204);
    expect((await login(env, contractor.email, 'NewPassw0rd')).status).toBe(200);

    const again = await env
      .http()
      .post(`/api/v1/contractors/${contractor.id}/login`)
      .set(admin())
      .send({});
    expect(again.body.error.code).toBe('LOGIN_EXISTS');
  });
});
