import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Router } from 'express';
import { authenticate } from '../src/common/http/authenticate';
import { requirePermission } from '../src/common/http/require-permission';
import { errorHandler } from '../src/common/http/error-handler';
import express from 'express';
import request from 'supertest';
import { RoleModel } from '../src/modules/roles/roles.schema';
import { UserModel } from '../src/modules/users/users.schema';
import { createOrgWithUsers, createUserWithRole, login, newId } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgId: string;

beforeAll(async () => {
  env = await startTestEnv();
  // A real organization: sign-in requires the organization to exist and be active.
  orgId = (await createOrgWithUsers(env, 'auth-org')).organization.id;
});
afterAll(async () => {
  await env.close();
});

describe('login', () => {
  it('returns tokens and the session user with resolved permissions', async () => {
    const user = await createUserWithRole(env, {
      organizationId: orgId,
      roleKey: 'PROJECT_MANAGER',
    });
    const res = await login(env, user.email);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken.length).toBeGreaterThan(40);
    expect(res.body.user).toMatchObject({
      id: user.id,
      email: user.email,
      organizationId: orgId,
      roleKey: 'PROJECT_MANAGER',
    });
    expect(res.body.user.permissions.projects).toBe('FULL');
    expect(res.body.user.permissions.roles).toBe('NONE');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('is case-insensitive for the email', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    expect((await login(env, user.email.toUpperCase())).status).toBe(200);
  });

  it('answers wrong password, unknown email and disabled account with the same 401', async () => {
    const active = await createUserWithRole(env, {
      organizationId: orgId,
      roleKey: 'SITE_ENGINEER',
    });
    const disabled = await createUserWithRole(env, {
      organizationId: orgId,
      roleKey: 'SITE_ENGINEER',
      isActive: false,
    });
    const wrong = await login(env, active.email, 'not-the-password');
    const unknown = await login(env, 'nobody@test.local');
    const off = await login(env, disabled.email);
    for (const res of [wrong, unknown, off]) {
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid email or password');
    }
  });

  it('validates the body', async () => {
    const res = await env.http().post('/api/v1/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs a platform Super Admin in without an organization', async () => {
    const admin = await createUserWithRole(env, { organizationId: null, roleKey: 'SUPER_ADMIN' });
    const res = await login(env, admin.email);
    expect(res.status).toBe(200);
    expect(res.body.user.organizationId).toBeNull();
    expect(res.body.user.permissions.organizations).toBe('FULL');
    expect(res.body.user.permissions.projects).toBe('NONE');
  });
});

describe('access tokens and /me', () => {
  it('returns the current user for a valid token', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'ORG_ADMIN' });
    const { body } = await login(env, user.email);
    const res = await env
      .http()
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${body.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(user.email);
  });

  it('rejects a missing, malformed or tampered token with 401', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'ORG_ADMIN' });
    const { body } = await login(env, user.email);
    const tampered = `${body.accessToken.slice(0, -4)}AAAA`;
    for (const header of [
      undefined,
      'Bearer',
      'Bearer garbage',
      `Bearer ${tampered}`,
      `Basic ${body.accessToken}`,
    ]) {
      const req = env.http().get('/api/v1/auth/me');
      const res = header ? await req.set('authorization', header) : await req;
      expect(res.status).toBe(401);
    }
  });

  it('rejects a token signed with another secret', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const forged = jwt.sign(
      { sub: newId(), org: orgId, roleKey: 'ORG_ADMIN', perms: {} },
      'x'.repeat(40),
    );
    const res = await env.http().get('/api/v1/auth/me').set('authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('refresh token rotation', () => {
  it('exchanges a refresh token for a new pair and the old one stops working', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    const second = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(second.status).toBe(200);
    expect(second.body.refreshToken).not.toBe(first.refreshToken);
    expect(second.body.accessToken).toEqual(expect.any(String));

    const replay = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(replay.status).toBe(401);
  });

  it('treats reuse of a rotated token as theft and revokes the whole family', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    const second = (
      await env.http().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken })
    ).body;

    await env.http().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken }); // reuse
    const newest = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: second.refreshToken });
    expect(newest.status).toBe(401);
  });

  it('lets only one of two simultaneous refreshes with the same token succeed', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    const results = await Promise.all([
      env.http().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken }),
      env.http().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken }),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('rejects an unknown refresh token', async () => {
    const res = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'x'.repeat(60) });
    expect(res.status).toBe(401);
  });

  it('picks up role changes at refresh time', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    expect(first.user.permissions.budget).toBe('NONE');

    await RoleModel.updateOne({ _id: user.roleId }, { $set: { 'permissions.budget': 'VIEW' } });
    const refreshed = (
      await env.http().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken })
    ).body;
    expect(refreshed.user.permissions.budget).toBe('VIEW');
  });

  it('refuses to refresh for a user who has been deactivated', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    await UserModel.updateOne({ _id: user.id }, { $set: { isActive: false } });
    const res = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(res.status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const user = await createUserWithRole(env, { organizationId: orgId, roleKey: 'SITE_ENGINEER' });
    const first = (await login(env, user.email)).body;
    const out = await env
      .http()
      .post('/api/v1/auth/logout')
      .send({ refreshToken: first.refreshToken });
    expect(out.status).toBe(204);
    const res = await env
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(res.status).toBe(401);
  });
});

describe('requirePermission', () => {
  function appWith(module: 'projects' | 'roles', level: 'VIEW' | 'FULL') {
    const app = express();
    const router = Router();
    router.get(
      '/x',
      authenticate(env.container.infrastructure.accessTokens),
      requirePermission(module, level),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    app.use(router, errorHandler);
    return app;
  }

  it('allows a sufficient level and refuses an insufficient one with 403', async () => {
    const engineer = await createUserWithRole(env, {
      organizationId: orgId,
      roleKey: 'SITE_ENGINEER',
    });
    const { body } = await login(env, engineer.email);
    const bearer = `Bearer ${body.accessToken}`;
    expect(
      (await request(appWith('projects', 'VIEW')).get('/x').set('authorization', bearer)).status,
    ).toBe(200);
    expect(
      (await request(appWith('projects', 'FULL')).get('/x').set('authorization', bearer)).status,
    ).toBe(403);
    expect(
      (await request(appWith('roles', 'VIEW')).get('/x').set('authorization', bearer)).status,
    ).toBe(403);
  });

  it('answers 401 when nobody is authenticated', async () => {
    const res = await request(appWith('projects', 'VIEW')).get('/x');
    expect(res.status).toBe(401);
  });
});
