import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bearer, createOrgWithUsers, createProject, projectBody } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'proj-a');
  orgB = await createOrgWithUsers(env, 'proj-b');
});
afterAll(async () => {
  await env.close();
});

const asPm = () => bearer(orgA.tokens.projectManager);
const asAdmin = () => bearer(orgA.tokens.orgAdmin);
const asEngineer = () => bearer(orgA.tokens.siteEngineer);

describe('creating projects', () => {
  it('lets a manager create a project, numbers it, and puts the manager on its team', async () => {
    const res = await env.http().post('/api/v1/projects').set(asPm()).send(projectBody());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'PLANNING', version: 0, budget: 5_000_000 });
    expect(res.body.code).toMatch(/^PRJ-\d{3}$/);
    expect(res.body.team).toEqual([
      { userId: orgA.users.projectManager.id, projectRole: 'MANAGER' },
    ]);
  });

  it('gives simultaneous creations different codes', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        env.http().post('/api/v1/projects').set(asAdmin()).send(projectBody()),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.code)).size).toBe(8);
  });

  it('does not add an Organization Admin to the team (they already see everything)', async () => {
    const res = await env.http().post('/api/v1/projects').set(asAdmin()).send(projectBody());
    expect(res.body.team).toEqual([]);
  });

  it('validates required fields, dates and money', async () => {
    const bad = [
      { name: 'ab' },
      { budget: -1 },
      { budget: 'lots' },
      { startDate: 'not a date' },
      { startDate: '2026-06-01', expectedEndDate: '2026-01-01' },
      { location: { address: 'x', city: 'y' } },
    ];
    for (const over of bad) {
      const res = await env.http().post('/api/v1/projects').set(asPm()).send(projectBody(over));
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });

  it('rounds the budget to two decimals', async () => {
    const res = await env
      .http()
      .post('/api/v1/projects')
      .set(asPm())
      .send(projectBody({ budget: 1000.456 }));
    expect(res.body.budget).toBe(1000.46);
  });

  it('refuses team members who are inactive, contractors, unknown, or from another organization', async () => {
    const outsider = orgB.users.projectManager.id;
    const contractor = orgA.users.contractor.id;
    for (const userId of [outsider, contractor, 'aaaaaaaaaaaaaaaaaaaaaaaa']) {
      const res = await env
        .http()
        .post('/api/v1/projects')
        .set(asPm())
        .send(projectBody({ team: [{ userId, projectRole: 'ENGINEER' }] }));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('TEAM_MEMBER_INVALID');
    }
  });

  it('publishes a project.created event', async () => {
    const seen = vi.fn();
    const off = env.container.bus.subscribe('project.created', seen);
    const created = await createProject(env, orgA.tokens.projectManager);
    off();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0]![0]).toMatchObject({
      organizationId: orgA.organization.id,
      projectId: created.id,
    });
  });
});

describe('who can see which project', () => {
  it('an engineer sees a project only once they are on its team', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    expect((await env.http().get(`/api/v1/projects/${project.id}`).set(asEngineer())).status).toBe(
      404,
    );
    const list = await env.http().get('/api/v1/projects?limit=100').set(asEngineer());
    expect(list.body.data.some((p: any) => p.id === project.id)).toBe(false);

    const team = [
      { userId: orgA.users.projectManager.id, projectRole: 'MANAGER' },
      { userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' },
    ];
    const set = await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asPm())
      .send({ version: project.version, team });
    expect(set.status).toBe(200);

    expect((await env.http().get(`/api/v1/projects/${project.id}`).set(asEngineer())).status).toBe(
      200,
    );
    const after = await env.http().get('/api/v1/projects?limit=100').set(asEngineer());
    expect(after.body.data.some((p: any) => p.id === project.id)).toBe(true);
  });

  it('a manager sees only the projects they are on; the admin sees all', async () => {
    const other = orgA.users.projectManager;
    const adminMade = await createProject(env, orgA.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/projects/${adminMade.id}`).set(asPm())).status).toBe(404);
    expect((await env.http().get(`/api/v1/projects/${adminMade.id}`).set(asAdmin())).status).toBe(
      200,
    );
    const mine = await env.http().get('/api/v1/projects?limit=100').set(asPm());
    expect(mine.body.data.every((p: any) => p.team.some((m: any) => m.userId === other.id))).toBe(
      true,
    );
  });

  it('a contractor with no assignment sees nothing', async () => {
    const project = await createProject(env, orgA.tokens.orgAdmin);
    const list = await env.http().get('/api/v1/projects').set(bearer(orgA.tokens.contractor));
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([]);
    expect(
      (await env.http().get(`/api/v1/projects/${project.id}`).set(bearer(orgA.tokens.contractor)))
        .status,
    ).toBe(404);
  });

  it('hides the budget from callers without budget access', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asPm())
      .send({
        version: project.version,
        team: [
          { userId: orgA.users.projectManager.id, projectRole: 'MANAGER' },
          { userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' },
        ],
      });
    const asEng = await env.http().get(`/api/v1/projects/${project.id}`).set(asEngineer());
    expect(asEng.body).not.toHaveProperty('budget');
    const asManager = await env.http().get(`/api/v1/projects/${project.id}`).set(asPm());
    expect(asManager.body.budget).toBe(5_000_000);
  });
});

describe('permissions and isolation', () => {
  it('only roles with projects:FULL can create; engineers and contractors get 403', async () => {
    for (const token of [orgA.tokens.siteEngineer, orgA.tokens.contractor]) {
      expect(
        (await env.http().post('/api/v1/projects').set(bearer(token)).send(projectBody())).status,
      ).toBe(403);
    }
    expect((await env.http().post('/api/v1/projects')).status).toBe(401);
  });

  it('organization B can never read, change or plan organization A’s project (404)', async () => {
    const project = await createProject(env, orgA.tokens.orgAdmin);
    const asB = bearer(orgB.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/projects/${project.id}`).set(asB)).status).toBe(404);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/projects/${project.id}`)
          .set(asB)
          .send({ version: 0, name: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await env
          .http()
          .put(`/api/v1/projects/${project.id}/team`)
          .set(asB)
          .send({ version: 0, team: [] })
      ).status,
    ).toBe(404);
    expect((await env.http().get(`/api/v1/projects/${project.id}/phases`).set(asB)).status).toBe(
      404,
    );
    expect(
      (
        await env
          .http()
          .post(`/api/v1/projects/${project.id}/phases`)
          .set(asB)
          .send({ name: 'Slab', startDate: '2026-02-01', endDate: '2026-03-01' })
      ).status,
    ).toBe(404);
    expect(
      (await env.http().get(`/api/v1/projects/${project.id}/milestones`).set(asB)).status,
    ).toBe(404);

    const list = await env.http().get('/api/v1/projects?limit=100').set(asB);
    expect(list.body.data.some((p: any) => p.id === project.id)).toBe(false);
    const search = await env.http().get('/api/v1/projects?q=Riverside').set(asB);
    expect(search.body.data.some((p: any) => p.id === project.id)).toBe(false);
  });

  it('a malformed project id is a plain 404', async () => {
    expect((await env.http().get('/api/v1/projects/xyz').set(asAdmin())).status).toBe(404);
  });
});

describe('updating projects', () => {
  it('updates fields, bumps the version and publishes the change', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const seen = vi.fn();
    const off = env.container.bus.subscribe('project.updated', seen);
    const res = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: project.version, name: 'Riverside Tower II', budget: 6_000_000 });
    off();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Riverside Tower II',
      budget: 6_000_000,
      version: project.version + 1,
    });
    const changes = seen.mock.calls[0]![0].payload.changes.map((c: any) => c.field).sort();
    expect(changes).toEqual(['budget', 'name']);
  });

  it('answers a stale version with 409 and the current state', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, name: 'First edit wins' });
    const stale = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, name: 'Late edit' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect(stale.body.error.details.current).toMatchObject({ name: 'First edit wins', version: 1 });
  });

  it('lets exactly one of two simultaneous edits with the same version win', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const results = await Promise.all([
      env
        .http()
        .patch(`/api/v1/projects/${project.id}`)
        .set(asPm())
        .send({ version: 0, name: 'Edit A' }),
      env
        .http()
        .patch(`/api/v1/projects/${project.id}`)
        .set(asPm())
        .send({ version: 0, name: 'Edit B' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('does not leak the budget in a conflict response to a caller without budget access', async () => {
    // A custom role that may edit projects but has no budget access.
    const role = (
      await env
        .http()
        .post('/api/v1/roles')
        .set(asAdmin())
        .send({ name: 'Site Coordinator', permissions: { projects: 'FULL' } })
    ).body;
    const email = 'coordinator@proj-a.test';
    await env
      .http()
      .post('/api/v1/users')
      .set(asAdmin())
      .send({ name: 'Site Coordinator', email, password: 'Passw0rd!', roleId: role.id });
    const coordinator = (
      await env.http().post('/api/v1/auth/login').send({ email, password: 'Passw0rd!' })
    ).body;

    const project = await createProject(env, orgA.tokens.orgAdmin);
    await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asAdmin())
      .send({ version: 0, team: [{ userId: coordinator.user.id, projectRole: 'MANAGER' }] });
    await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asAdmin())
      .send({ version: 1, name: 'Admin edit first' });

    const stale = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(bearer(coordinator.accessToken))
      .send({ version: 1, name: 'Late edit' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.current).toMatchObject({ name: 'Admin edit first' });
    expect(stale.body.error.details.current).not.toHaveProperty('budget');
  });

  it('engineers cannot edit projects at all', async () => {
    const project = await createProject(env, orgA.tokens.orgAdmin);
    await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asAdmin())
      .send({
        version: 0,
        team: [{ userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' }],
      });
    const res = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asEngineer())
      .send({ version: 1, name: 'Engineer Edit' });
    expect(res.status).toBe(403);
  });

  it('rejects empty updates and end dates before start dates', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    expect(
      (await env.http().patch(`/api/v1/projects/${project.id}`).set(asPm()).send({ version: 0 }))
        .status,
    ).toBe(400);
    const dates = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, expectedEndDate: '2025-01-01' });
    expect(dates.status).toBe(422);
    expect(dates.body.error.code).toBe('INVALID_DATES');
  });

  it('enforces the status lifecycle', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const skip = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, status: 'COMPLETED' });
    expect(skip.status).toBe(422);
    expect(skip.body.error.code).toBe('INVALID_TRANSITION');

    const active = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, status: 'ACTIVE' });
    expect(active.status).toBe(200);
    const done = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 1, status: 'COMPLETED' });
    expect(done.status).toBe(200);

    const reopen = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 2, name: 'Reopened Name' });
    expect(reopen.status).toBe(422);
    expect(reopen.body.error.code).toBe('PROJECT_CLOSED');
  });

  it('will not complete a project while a milestone is open', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 0, status: 'ACTIVE' });
    const phase = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/phases`)
        .set(asPm())
        .send({ name: 'Foundation', startDate: '2026-02-01', endDate: '2026-03-01' })
    ).body;
    await env
      .http()
      .post(`/api/v1/projects/${project.id}/milestones`)
      .set(asPm())
      .send({ phaseId: phase.id, name: 'Slab poured', dueDate: '2026-03-01' });
    const res = await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(asPm())
      .send({ version: 1, status: 'COMPLETED' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('MILESTONES_INCOMPLETE');
  });

  it('team: rejects duplicate members and requires the current version', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const dup = await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asPm())
      .send({
        version: 0,
        team: [
          { userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' },
          { userId: orgA.users.siteEngineer.id, projectRole: 'MANAGER' },
        ],
      });
    expect(dup.status).toBe(400);
    const stale = await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asPm())
      .send({ version: 99, team: [] });
    expect(stale.status).toBe(409);
  });
});

describe('listing projects', () => {
  it('filters by status and city, searches by text, sorts and paginates without overlap', async () => {
    const org = await createOrgWithUsers(env, 'proj-list');
    const admin = org.tokens.orgAdmin;
    const cities = ['Pune', 'Mumbai', 'Pune', 'Nagpur', 'Pune', 'Mumbai', 'Pune'];
    for (const [i, city] of cities.entries()) {
      await createProject(env, admin, {
        name: `Site ${String.fromCharCode(65 + i)} Complex`,
        location: { address: `${i} Main Road`, city },
      });
    }
    const pune = await env.http().get('/api/v1/projects?city=Pune&limit=100').set(bearer(admin));
    expect(pune.body.total).toBe(4);
    expect(pune.body.data.every((p: any) => p.location.city === 'Pune')).toBe(true);

    const text = await env.http().get('/api/v1/projects?q=Nagpur').set(bearer(admin));
    expect(text.body.total).toBe(1);

    const partial = await env.http().get('/api/v1/projects?q=agp').set(bearer(admin));
    expect(partial.body.total).toBe(1);

    const literal = await env.http().get('/api/v1/projects?q=.*').set(bearer(admin));
    expect(literal.body.total).toBe(0);

    const p1 = await env
      .http()
      .get('/api/v1/projects?limit=3&page=1&sort=name:asc')
      .set(bearer(admin));
    const p2 = await env
      .http()
      .get('/api/v1/projects?limit=3&page=2&sort=name:asc')
      .set(bearer(admin));
    const p3 = await env
      .http()
      .get('/api/v1/projects?limit=3&page=3&sort=name:asc')
      .set(bearer(admin));
    const names = [...p1.body.data, ...p2.body.data, ...p3.body.data].map((p: any) => p.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(7);
    expect(p1.body.totalPages).toBe(3);

    const planning = await env
      .http()
      .get('/api/v1/projects?status=PLANNING&limit=100')
      .set(bearer(admin));
    expect(planning.body.total).toBe(7);
    expect((await env.http().get('/api/v1/projects?status=BOGUS').set(bearer(admin))).status).toBe(
      400,
    );
    expect(
      (await env.http().get('/api/v1/projects?sort=budget:asc').set(bearer(admin))).status,
    ).toBe(400);
  });
});

describe('phases and milestones', () => {
  it('orders phases, and keeps dates inside the project', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const base = `/api/v1/projects/${project.id}/phases`;
    const a = (
      await env
        .http()
        .post(base)
        .set(asPm())
        .send({ name: 'Foundation', startDate: '2026-01-10', endDate: '2026-02-10' })
    ).body;
    const b = (
      await env
        .http()
        .post(base)
        .set(asPm())
        .send({ name: 'Structure', startDate: '2026-02-11', endDate: '2026-06-01' })
    ).body;
    expect([a.order, b.order]).toEqual([1, 2]);
    const list = await env.http().get(base).set(asPm());
    expect(list.body.map((p: any) => p.name)).toEqual(['Foundation', 'Structure']);

    const outside = await env
      .http()
      .post(base)
      .set(asPm())
      .send({ name: 'Too Early', startDate: '2025-06-01', endDate: '2025-07-01' });
    expect(outside.status).toBe(422);
    expect(outside.body.error.code).toBe('OUTSIDE_PROJECT_DATES');
    const reversed = await env
      .http()
      .post(base)
      .set(asPm())
      .send({ name: 'Backwards', startDate: '2026-05-01', endDate: '2026-04-01' });
    expect(reversed.status).toBe(400);
  });

  it('creates milestones in a phase of the same project, within project dates', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const other = await createProject(env, orgA.tokens.projectManager);
    const phase = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/phases`)
        .set(asPm())
        .send({ name: 'Foundation', startDate: '2026-01-10', endDate: '2026-02-10' })
    ).body;
    const foreignPhase = (
      await env
        .http()
        .post(`/api/v1/projects/${other.id}/phases`)
        .set(asPm())
        .send({ name: 'Other', startDate: '2026-01-10', endDate: '2026-02-10' })
    ).body;
    const url = `/api/v1/projects/${project.id}/milestones`;

    const ok = await env
      .http()
      .post(url)
      .set(asPm())
      .send({ phaseId: phase.id, name: 'Excavation done', dueDate: '2026-01-20' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ status: 'PENDING', completedAt: null });

    const wrongPhase = await env
      .http()
      .post(url)
      .set(asPm())
      .send({ phaseId: foreignPhase.id, name: 'Wrong phase', dueDate: '2026-01-20' });
    expect(wrongPhase.status).toBe(422);
    expect(wrongPhase.body.error.code).toBe('PHASE_NOT_IN_PROJECT');
    const late = await env
      .http()
      .post(url)
      .set(asPm())
      .send({ phaseId: phase.id, name: 'Far future', dueDate: '2027-06-01' });
    expect(late.status).toBe(422);
    expect(late.body.error.code).toBe('MILESTONE_OUTSIDE_PROJECT');
  });

  it('refuses to delete a phase that still has milestones, then allows it once empty', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const phase = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/phases`)
        .set(asPm())
        .send({ name: 'Finishes', startDate: '2026-03-01', endDate: '2026-04-01' })
    ).body;
    const ms = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/milestones`)
        .set(asPm())
        .send({ phaseId: phase.id, name: 'Paint done', dueDate: '2026-03-30' })
    ).body;
    const blocked = await env.http().delete(`/api/v1/phases/${phase.id}`).set(asPm());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('PHASE_HAS_MILESTONES');
    expect((await env.http().delete(`/api/v1/milestones/${ms.id}`).set(asPm())).status).toBe(204);
    expect((await env.http().delete(`/api/v1/phases/${phase.id}`).set(asPm())).status).toBe(204);
  });

  it('edits pending milestones and rejects status changes through the plain edit route', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    const phase = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/phases`)
        .set(asPm())
        .send({ name: 'MEP', startDate: '2026-03-01', endDate: '2026-04-01' })
    ).body;
    const ms = (
      await env
        .http()
        .post(`/api/v1/projects/${project.id}/milestones`)
        .set(asPm())
        .send({ phaseId: phase.id, name: 'Wiring', dueDate: '2026-03-15' })
    ).body;
    const renamed = await env
      .http()
      .patch(`/api/v1/milestones/${ms.id}`)
      .set(asPm())
      .send({ name: 'Wiring complete' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Wiring complete');
    // `status` is not an accepted field: completion goes through approval only.
    const sneaky = await env
      .http()
      .patch(`/api/v1/milestones/${ms.id}`)
      .set(asPm())
      .send({ status: 'COMPLETED', name: 'Wiring complete' });
    expect(
      (await env.http().get(`/api/v1/projects/${project.id}/milestones`).set(asPm())).body[0]
        .status,
    ).toBe('PENDING');
    expect(sneaky.status).toBe(200); // unknown fields are dropped, so the status never changes
    expect(sneaky.body.status).toBe('PENDING');
  });

  it('only people with project write access can change the plan', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(asPm())
      .send({
        version: 0,
        team: [
          { userId: orgA.users.projectManager.id, projectRole: 'MANAGER' },
          { userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' },
        ],
      });
    const res = await env
      .http()
      .post(`/api/v1/projects/${project.id}/phases`)
      .set(asEngineer())
      .send({ name: 'Nope', startDate: '2026-02-01', endDate: '2026-03-01' });
    expect(res.status).toBe(403);
    expect(
      (await env.http().get(`/api/v1/projects/${project.id}/phases`).set(asEngineer())).status,
    ).toBe(200);
  });
});
