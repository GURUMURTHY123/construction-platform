import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createAssignment,
  createContractor,
  createContractorWithWork,
  createOrgWithUsers,
  createProjectWithEngineers,
  createTask,
  login,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let project: { id: string };

const pm = () => bearer(org.tokens.projectManager);
const admin = () => bearer(org.tokens.orgAdmin);
const scope = () => ({ organizationId: org.organization.id });

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'con-a');
  other = await createOrgWithUsers(env, 'con-b');
  project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
});
afterAll(async () => {
  await env.close();
});

describe('contractor profiles', () => {
  it('lets admins and managers create them, not engineers or contractors', async () => {
    const body = {
      name: 'Ravi Kumar',
      company: 'RK Electricals',
      trade: 'Electrical',
      email: 'ravi@vendors.test',
      phone: '9876543210',
    };
    expect(
      (await env.http().post('/api/v1/contractors').set(bearer(org.tokens.siteEngineer)).send(body))
        .status,
    ).toBe(403);
    expect(
      (await env.http().post('/api/v1/contractors').set(bearer(org.tokens.contractor)).send(body))
        .status,
    ).toBe(403);
    const created = await env.http().post('/api/v1/contractors').set(pm()).send(body);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'Ravi Kumar', status: 'ACTIVE', hasLogin: false });
    expect(
      (
        await env
          .http()
          .post('/api/v1/contractors')
          .set(admin())
          .send({ ...body, email: 'ravi2@vendors.test' })
      ).status,
    ).toBe(201);
  });

  it('creates a working contractor login when a password is given', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager, {
      loginPassword: 'Passw0rd!',
    });
    expect(contractor.hasLogin).toBe(true);
    const session = await login(env, contractor.email);
    expect(session.status).toBe(200);
    expect(session.body.user).toMatchObject({ roleKey: 'CONTRACTOR', contractorId: contractor.id });
  });

  it('refuses a duplicate profile email and an email that already has a login, leaving nothing half-made', async () => {
    const first = await createContractor(env, org.tokens.projectManager, {
      loginPassword: undefined,
    });
    const dup = await env.http().post('/api/v1/contractors').set(pm()).send({
      name: 'Dup',
      company: 'Dup Co',
      trade: 'Paint',
      email: first.email,
      phone: '123456',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONTRACTOR_EMAIL_TAKEN');

    const taken = await env.http().post('/api/v1/contractors').set(pm()).send({
      name: 'Login clash',
      company: 'Clash Co',
      trade: 'Paint',
      email: org.users.siteEngineer.email,
      phone: '123456',
      loginPassword: 'Passw0rd!',
    });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('EMAIL_TAKEN');
    expect(
      await env.container.repositories.contractors.count(scope(), {
        email: org.users.siteEngineer.email,
      }),
    ).toBe(0);
  });

  it('validates the body', async () => {
    const base = {
      name: 'Valid Name',
      company: 'Valid Co',
      trade: 'Roofing',
      email: 'valid@vendors.test',
      phone: '9876543210',
    };
    for (const over of [
      { name: 'x' },
      { email: 'nope' },
      { phone: 'abc' },
      { phone: '1' },
      { loginPassword: 'short' },
      { status: 'INACTIVE' },
      { organizationId: 'x' },
    ]) {
      const res = await env
        .http()
        .post('/api/v1/contractors')
        .set(pm())
        .send({ ...base, ...over });
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });

  it('updates with a version, and a deactivated contractor can no longer sign in', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager);
    const edited = await env
      .http()
      .patch(`/api/v1/contractors/${contractor.id}`)
      .set(pm())
      .send({ version: 0, trade: 'Tiling', phone: '9000000000' });
    expect(edited.body).toMatchObject({ trade: 'Tiling', version: 1 });
    const stale = await env
      .http()
      .patch(`/api/v1/contractors/${contractor.id}`)
      .set(pm())
      .send({ version: 0, trade: 'Stale' });
    expect(stale.status).toBe(409);

    await env
      .http()
      .patch(`/api/v1/contractors/${contractor.id}`)
      .set(pm())
      .send({ version: 1, status: 'INACTIVE' });
    expect((await login(env, contractor.email)).status).toBe(401);
    await env
      .http()
      .patch(`/api/v1/contractors/${contractor.id}`)
      .set(pm())
      .send({ version: 2, status: 'ACTIVE' });
    expect((await login(env, contractor.email)).status).toBe(200);
  });

  it('lists with filters and search; a contractor sees only their own profile', async () => {
    const fresh = await createOrgWithUsers(env, 'con-list');
    const a = await createContractor(env, fresh.tokens.orgAdmin, {
      name: 'Alpha Plumbers',
      trade: 'Plumbing',
    });
    await createContractor(env, fresh.tokens.orgAdmin, {
      name: 'Beta Electric',
      trade: 'Electrical',
    });
    await createContractor(env, fresh.tokens.orgAdmin, {
      name: 'Gamma Plumbing',
      trade: 'Plumbing',
    });
    const as = bearer(fresh.tokens.orgAdmin);
    expect((await env.http().get('/api/v1/contractors?limit=100').set(as)).body.total).toBe(3);
    expect((await env.http().get('/api/v1/contractors?trade=Plumbing').set(as)).body.total).toBe(2);
    expect((await env.http().get('/api/v1/contractors?q=Electric').set(as)).body.total).toBe(1);
    expect(
      (await env.http().get('/api/v1/contractors?sort=name:asc').set(as)).body.data[0].name,
    ).toBe('Alpha Plumbers');
    expect((await env.http().get('/api/v1/contractors?sort=password:asc').set(as)).status).toBe(
      400,
    );

    const mine = (await login(env, a.email)).body.accessToken;
    const own = await env.http().get('/api/v1/contractors').set(bearer(mine));
    expect(own.body.data.map((c: any) => c.id)).toEqual([a.id]);
    const rival = await env.http().get('/api/v1/contractors?q=Beta').set(bearer(mine));
    expect(rival.body.total).toBe(0);
    expect((await env.http().get(`/api/v1/contractors/${a.id}`).set(bearer(mine))).status).toBe(
      200,
    );
  });

  it('never exposes another contractor or another organization’s contractors (404)', async () => {
    const one = await createContractor(env, org.tokens.projectManager);
    const two = await createContractor(env, org.tokens.projectManager);
    const asOne = bearer((await login(env, one.email)).body.accessToken);
    expect((await env.http().get(`/api/v1/contractors/${two.id}`).set(asOne)).status).toBe(404);
    expect(
      (await env.http().get(`/api/v1/contractors/${one.id}`).set(bearer(other.tokens.orgAdmin)))
        .status,
    ).toBe(404);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/contractors/${one.id}`)
          .set(bearer(other.tokens.orgAdmin))
          .send({ version: 0, trade: 'Hijack' })
      ).status,
    ).toBe(404);
    expect(
      (
        await env.http().get('/api/v1/contractors?limit=100').set(bearer(other.tokens.orgAdmin))
      ).body.data.some((c: any) => c.id === one.id),
    ).toBe(false);
  });
});

describe('assignments', () => {
  it('assigns a contractor to a project at an agreed cost', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager);
    const res = await env
      .http()
      .post(`/api/v1/contractors/${contractor.id}/assignments`)
      .set(pm())
      .send({ projectId: project.id, scope: 'Ground floor plumbing', agreedCost: 250_000.456 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      contractorId: contractor.id,
      status: 'ACTIVE',
      agreedCost: 250_000.46,
      invoicedAmount: 0,
      remainingCost: 250_000.46,
      percentComplete: 0,
    });
  });

  it('refuses a repeated scope for the same contractor and project (409)', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager);
    await createAssignment(env, org.tokens.projectManager, contractor.id, project.id, {
      scope: 'Wiring the first floor',
    });
    const dup = await env
      .http()
      .post(`/api/v1/contractors/${contractor.id}/assignments`)
      .set(pm())
      .send({ projectId: project.id, scope: 'Wiring the first floor', agreedCost: 5000 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ASSIGNMENT_EXISTS');
  });

  it('validates the body and refuses inactive contractors, unknown or inaccessible projects, and closed projects', async () => {
    const contractor = await createContractor(env, org.tokens.projectManager);
    const url = `/api/v1/contractors/${contractor.id}/assignments`;
    for (const over of [
      { agreedCost: 0 },
      { agreedCost: -5 },
      { agreedCost: 'lots' },
      { scope: 'x' },
      { projectId: 'bad' },
      { startDate: '2026-05-01', endDate: '2026-04-01' },
    ]) {
      expect(
        (
          await env
            .http()
            .post(url)
            .set(pm())
            .send({ projectId: project.id, scope: 'Valid scope', agreedCost: 1000, ...over })
        ).status,
        JSON.stringify(over),
      ).toBe(400);
    }
    expect(
      (
        await env
          .http()
          .post(url)
          .set(pm())
          .send({ projectId: 'aaaaaaaaaaaaaaaaaaaaaaaa', scope: 'Ghost project', agreedCost: 1000 })
      ).status,
    ).toBe(404);

    const notMine = await env
      .http()
      .post('/api/v1/projects')
      .set(admin())
      .send({
        name: 'Admin only',
        description: '',
        location: { address: '1 Road', city: 'Pune' },
        budget: 1000,
        startDate: '2026-01-01',
        expectedEndDate: '2026-12-31',
      });
    expect(
      (
        await env
          .http()
          .post(url)
          .set(pm())
          .send({ projectId: notMine.body.id, scope: 'Not on this project', agreedCost: 1000 })
      ).status,
    ).toBe(404);

    const closed = await createProjectWithEngineers(env, org, []);
    await env
      .http()
      .patch(`/api/v1/projects/${closed.id}`)
      .set(pm())
      .send({ version: 1, status: 'CANCELLED' });
    const onClosed = await env
      .http()
      .post(url)
      .set(pm())
      .send({ projectId: closed.id, scope: 'On a closed project', agreedCost: 1000 });
    expect(onClosed.status).toBe(422);

    await env
      .http()
      .patch(`/api/v1/contractors/${contractor.id}`)
      .set(pm())
      .send({ version: 0, status: 'INACTIVE' });
    const inactive = await env
      .http()
      .post(url)
      .set(pm())
      .send({ projectId: project.id, scope: 'For an inactive one', agreedCost: 1000 });
    expect(inactive.status).toBe(422);
    expect(inactive.body.error.code).toBe('CONTRACTOR_INACTIVE');
  });

  it('is managed by staff only; contractors and engineers cannot assign or change work', async () => {
    const work = await createContractorWithWork(env, org);
    for (const token of [work.token, org.tokens.siteEngineer]) {
      expect(
        (
          await env
            .http()
            .post(`/api/v1/contractors/${work.contractor.id}/assignments`)
            .set(bearer(token))
            .send({ projectId: work.projectId, scope: 'Self assigned job', agreedCost: 1 })
        ).status,
      ).toBe(403);
      expect(
        (
          await env
            .http()
            .patch(`/api/v1/assignments/${work.assignment.id}`)
            .set(bearer(token))
            .send({ agreedCost: 1 })
        ).status,
      ).toBe(403);
    }
  });

  it('can change the agreed cost, but not below what has been invoiced, and closes with 100% progress', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 10_000 });
    await env
      .http()
      .post('/api/v1/invoices')
      .set(bearer(work.token))
      .send({ assignmentId: work.assignment.id, amount: 6000, description: 'First stage' });
    const tooLow = await env
      .http()
      .patch(`/api/v1/assignments/${work.assignment.id}`)
      .set(pm())
      .send({ agreedCost: 5000 });
    expect(tooLow.status).toBe(422);
    expect(tooLow.body.error.code).toBe('BELOW_INVOICED');
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/assignments/${work.assignment.id}`)
          .set(pm())
          .send({ agreedCost: 8000 })
      ).body,
    ).toMatchObject({ agreedCost: 8000, remainingCost: 2000 });

    const done = await env
      .http()
      .patch(`/api/v1/assignments/${work.assignment.id}`)
      .set(pm())
      .send({ status: 'COMPLETED' });
    expect(done.body).toMatchObject({ status: 'COMPLETED', percentComplete: 100 });
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/assignments/${work.assignment.id}`)
          .set(pm())
          .send({ agreedCost: 9000 })
      ).status,
    ).toBe(422);
  });

  it('gives a contractor access to exactly the projects they are assigned to', async () => {
    const work = await createContractorWithWork(env, org);
    const as = bearer(work.token);
    const projects = await env.http().get('/api/v1/projects').set(as);
    expect(projects.body.data.map((p: any) => p.id)).toEqual([work.projectId]);
    expect(projects.body.data[0]).not.toHaveProperty('budget');
    expect((await env.http().get(`/api/v1/projects/${work.projectId}`).set(as)).status).toBe(200);
    expect((await env.http().get(`/api/v1/projects/${project.id}`).set(as)).status).toBe(404);

    const mine = await env.http().get('/api/v1/assignments').set(as);
    expect(mine.body.data.map((a: any) => a.id)).toEqual([work.assignment.id]);
  });

  it('loses access when the assignment is cancelled, and keeps it when completed', async () => {
    const cancelled = await createContractorWithWork(env, org);
    await env
      .http()
      .patch(`/api/v1/assignments/${cancelled.assignment.id}`)
      .set(pm())
      .send({ status: 'CANCELLED' });
    expect(
      (await env.http().get(`/api/v1/projects/${cancelled.projectId}`).set(bearer(cancelled.token)))
        .status,
    ).toBe(404);

    const completed = await createContractorWithWork(env, org);
    await env
      .http()
      .patch(`/api/v1/assignments/${completed.assignment.id}`)
      .set(pm())
      .send({ status: 'COMPLETED' });
    expect(
      (await env.http().get(`/api/v1/projects/${completed.projectId}`).set(bearer(completed.token)))
        .status,
    ).toBe(200);
  });

  it('makes a contractor assignable to tasks, who then sees those tasks and no others', async () => {
    const work = await createContractorWithWork(env, org);
    const mine = await createTask(env, org.tokens.projectManager, work.projectId, {
      title: 'Install the pump',
      contractorId: work.contractor.id,
    });
    await createTask(env, org.tokens.projectManager, work.projectId, { title: 'Internal task' });
    const stranger = await createContractor(env, org.tokens.projectManager);
    const refused = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: work.projectId, title: 'Wrong contractor', contractorId: stranger.id });
    expect(refused.status).toBe(422);

    const list = await env.http().get('/api/v1/tasks').set(bearer(work.token));
    expect(list.body.data.map((t: any) => t.id)).toEqual([mine.id]);
  });

  it('lists with filters, paginates, and hides other organizations’ assignments', async () => {
    const fresh = await createOrgWithUsers(env, 'con-assign-list');
    const p = await createProjectWithEngineers(env, fresh, [fresh.users.siteEngineer.id]);
    const c1 = await createContractor(env, fresh.tokens.orgAdmin);
    const c2 = await createContractor(env, fresh.tokens.orgAdmin);
    for (let i = 0; i < 3; i++)
      await createAssignment(env, fresh.tokens.orgAdmin, c1.id, p.id, {
        scope: `Scope number ${i}`,
      });
    await createAssignment(env, fresh.tokens.orgAdmin, c2.id, p.id, {
      scope: 'Different contractor scope',
    });
    const as = bearer(fresh.tokens.orgAdmin);
    expect(
      (await env.http().get(`/api/v1/assignments?projectId=${p.id}&limit=100`).set(as)).body.total,
    ).toBe(4);
    expect(
      (await env.http().get(`/api/v1/contractors/${c1.id}/assignments`).set(as)).body.total,
    ).toBe(3);
    expect(
      (await env.http().get(`/api/v1/assignments?contractorId=${c2.id}`).set(as)).body.total,
    ).toBe(1);
    expect(
      (await env.http().get(`/api/v1/assignments?limit=3&page=2`).set(as)).body.data,
    ).toHaveLength(1);
    expect(
      (
        await env.http().get('/api/v1/assignments?limit=100').set(bearer(other.tokens.orgAdmin))
      ).body.data.some((a: any) => a.projectId === p.id),
    ).toBe(false);
  });
});

describe('progress reports', () => {
  it('records progress that can only go up', async () => {
    const work = await createContractorWithWork(env, org);
    const url = `/api/v1/assignments/${work.assignment.id}/progress`;
    const as = bearer(work.token);
    expect(
      (
        await env
          .http()
          .post(url)
          .set(as)
          .send({ percentComplete: 30, notes: 'Pipes laid on level one' })
      ).status,
    ).toBe(201);
    expect(
      (
        await env
          .http()
          .post(url)
          .set(as)
          .send({ percentComplete: 30, notes: 'Same as before, checking' })
      ).status,
    ).toBe(201);
    expect(
      (
        await env
          .http()
          .post(url)
          .set(as)
          .send({ percentComplete: 60, notes: 'Level two done as well' })
      ).status,
    ).toBe(201);

    const lower = await env
      .http()
      .post(url)
      .set(as)
      .send({ percentComplete: 40, notes: 'Trying to go backwards' });
    expect(lower.status).toBe(422);
    expect(lower.body.error).toMatchObject({
      code: 'PROGRESS_REGRESSION',
      details: { current: 60 },
    });
    expect(
      (await env.http().get(`/api/v1/assignments/${work.assignment.id}`).set(as)).body
        .percentComplete,
    ).toBe(60);

    const history = await env.http().get(`${url}?limit=2`).set(pm());
    expect(history.body.total).toBe(3);
    expect(history.body.data[0].percentComplete).toBe(60);
  });

  it('keeps the highest figure when reports arrive at the same time', async () => {
    const work = await createContractorWithWork(env, org);
    const url = `/api/v1/assignments/${work.assignment.id}/progress`;
    const figures = [10, 50, 20, 80, 30, 70, 40, 60, 90, 5];
    const results = await Promise.all(
      figures.map((percentComplete) =>
        env
          .http()
          .post(url)
          .set(bearer(work.token))
          .send({ percentComplete, notes: `Reporting ${percentComplete} percent` }),
      ),
    );
    expect(results.every((r) => [201, 422].includes(r.status))).toBe(true);
    expect(results.find((r) => r.body.percentComplete === 90)!.status).toBe(201);
    const final = (await env.http().get(`/api/v1/assignments/${work.assignment.id}`).set(pm())).body
      .percentComplete;
    expect(final).toBe(90);
    const accepted = await env.container.repositories.progress.findMany(
      scope(),
      { assignmentId: work.assignment.id },
      { createdAt: 1, _id: 1 },
    );
    expect(Math.max(...accepted.map((r) => r.percentComplete))).toBe(90);
  });

  it('is only for the contractor on the assignment; staff cannot report on their behalf', async () => {
    const work = await createContractorWithWork(env, org);
    const rival = await createContractorWithWork(env, org);
    const url = `/api/v1/assignments/${work.assignment.id}/progress`;
    const body = { percentComplete: 10, notes: 'Not allowed to do this' };
    expect((await env.http().post(url).set(bearer(rival.token)).send(body)).status).toBe(404);
    expect((await env.http().post(url).set(pm()).send(body)).status).toBe(403);
    expect(
      (await env.http().post(url).set(bearer(org.tokens.siteEngineer)).send(body)).status,
    ).toBe(403);
    expect((await env.http().get(url).set(bearer(rival.token))).status).toBe(404);
    expect((await env.http().get(url).set(bearer(other.tokens.orgAdmin))).status).toBe(404);
  });

  it('rejects out-of-range figures, empty notes, and reports on a closed assignment', async () => {
    const work = await createContractorWithWork(env, org);
    const url = `/api/v1/assignments/${work.assignment.id}/progress`;
    for (const body of [
      { percentComplete: -1, notes: 'Valid notes' },
      { percentComplete: 101, notes: 'Valid notes' },
      { percentComplete: 10.5, notes: 'Valid notes' },
      { percentComplete: 10, notes: '' },
      { percentComplete: 10 },
    ]) {
      expect(
        (await env.http().post(url).set(bearer(work.token)).send(body)).status,
        JSON.stringify(body),
      ).toBe(400);
    }
    await env
      .http()
      .patch(`/api/v1/assignments/${work.assignment.id}`)
      .set(pm())
      .send({ status: 'CANCELLED' });
    const afterCancel = await env
      .http()
      .post(url)
      .set(bearer(work.token))
      .send({ percentComplete: 10, notes: 'After cancelling' });
    expect(afterCancel.status).toBe(422);
    expect(afterCancel.body.error.code).toBe('ASSIGNMENT_CLOSED');
  });
});

describe('notifications and audit', () => {
  it('tells a contractor about new work and the manager about reported progress', async () => {
    const work = await createContractorWithWork(env, org);
    const contractorNotes = await env
      .http()
      .get('/api/v1/notifications?type=ADDED_TO_PROJECT')
      .set(bearer(work.token));
    expect(contractorNotes.body.total).toBe(1);
    expect(contractorNotes.body.data[0].title).toBe('You were assigned new work');

    const before = (await env.http().get('/api/v1/notifications?type=PROJECT_UPDATED').set(pm()))
      .body.total;
    await env
      .http()
      .post(`/api/v1/assignments/${work.assignment.id}/progress`)
      .set(bearer(work.token))
      .send({ percentComplete: 25, notes: 'A quarter done today' });
    const after = (await env.http().get('/api/v1/notifications?type=PROJECT_UPDATED').set(pm()))
      .body;
    expect(after.total).toBe(before + 1);
    expect(after.data[0].title).toContain('25% complete');
  });

  it('records assignments and progress in the audit trail', async () => {
    const work = await createContractorWithWork(env, org);
    await env
      .http()
      .post(`/api/v1/assignments/${work.assignment.id}/progress`)
      .set(bearer(work.token))
      .send({ percentComplete: 15, notes: 'Audit trail progress' });
    const rows = await env.container.repositories.audit.findMany(scope(), {
      resourceType: 'assignment',
      resourceId: work.assignment.id,
    });
    expect(rows.map((r) => r.action)).toContain('progress.submitted');
    const assigned = await env.container.repositories.audit.findMany(scope(), {
      resourceType: 'contractor',
      resourceId: work.contractor.id,
    });
    expect(assigned.some((r) => r.summary.startsWith('Assigned'))).toBe(true);
  });
});
