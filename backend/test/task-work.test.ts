import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createContractorWithWork,
  createMaterial,
  createOrgWithUsers,
  createProjectWithEngineers,
  createTask,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let project: { id: string };
// A clock the tests move forward, so a work session has a known length.
let now = new Date('2027-02-01T08:00:00Z');

const as = (token: string) => bearer(token);
const post = (token: string, path: string, body: object = {}) =>
  env.http().post(`/api/v1${path}`).set(as(token)).send(body);

beforeAll(async () => {
  env = await startTestEnv({ clock: { now: () => now } });
  org = await createOrgWithUsers(env, 'work-a');
  project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id], {
    startDate: '2027-01-01',
    expectedEndDate: '2027-12-31',
  });
});
afterAll(async () => {
  await env.close();
});

describe('clock-in / clock-out', () => {
  it('opens one session per person even when clock-in is sent twice at once, and starts the task', async () => {
    const task = await createTask(env, org.tokens.projectManager, project.id);
    const [a, b] = await Promise.all([
      post(org.tokens.siteEngineer, `/tasks/${task.id}/clock-in`),
      post(org.tokens.siteEngineer, `/tasks/${task.id}/clock-in`),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((a.status === 409 ? a : b).body.error.code).toBe('ALREADY_CLOCKED_IN');

    const view = await env.http().get(`/api/v1/tasks/${task.id}`).set(as(org.tokens.siteEngineer));
    expect(view.body.status).toBe('IN_PROGRESS');
    expect(view.body.clockedInUserIds).toEqual([org.users.siteEngineer.id]);
  });

  it('records the minutes worked on clock-out and totals them in the work log', async () => {
    const task = await createTask(env, org.tokens.projectManager, project.id);
    await post(org.tokens.projectManager, `/tasks/${task.id}/clock-in`);
    now = new Date(now.getTime() + 95 * 60_000);
    const out = await post(org.tokens.projectManager, `/tasks/${task.id}/clock-out`, {
      note: 'Slab poured',
    });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ minutes: 95, note: 'Slab poured', forced: false });

    const again = await post(org.tokens.projectManager, `/tasks/${task.id}/clock-out`);
    expect(again.body.error.code).toBe('NOT_CLOCKED_IN');
    const log = await env
      .http()
      .get(`/api/v1/tasks/${task.id}/work-log`)
      .set(as(org.tokens.projectManager));
    expect(log.body.totalMinutes).toBe(95);
  });

  it('lets a manager clock out someone who forgot, but not an engineer', async () => {
    const task = await createTask(env, org.tokens.projectManager, project.id);
    // The engineer may still be clocked in from the first test; clock out there first.
    const open = await env
      .http()
      .get('/api/v1/work-sessions/mine/open')
      .set(as(org.tokens.siteEngineer));
    if (open.status === 200)
      await post(org.tokens.siteEngineer, `/tasks/${open.body.taskId}/clock-out`);
    const session = await post(org.tokens.siteEngineer, `/tasks/${task.id}/clock-in`);

    const byEngineer = await post(
      org.tokens.siteEngineer,
      `/work-sessions/${session.body.id}/force-clock-out`,
    );
    expect(byEngineer.status).toBe(403);
    const byManager = await post(
      org.tokens.projectManager,
      `/work-sessions/${session.body.id}/force-clock-out`,
      { note: 'Left the site at 6' },
    );
    expect(byManager.status).toBe(200);
    expect(byManager.body).toMatchObject({ forced: true, note: 'Left the site at 6' });
  });
});

describe('contractors on their tasks', () => {
  it('can request material for their own task only, and not through the inventory module', async () => {
    const work = await createContractorWithWork(env, org, { projectId: project.id });
    const theirs = await createTask(env, org.tokens.projectManager, project.id, {
      contractorId: work.contractor.id,
    });
    const notTheirs = await createTask(env, org.tokens.projectManager, project.id);
    const material = await createMaterial(env, org.tokens.orgAdmin, { onHand: 40 });

    const ok = await post(work.token, `/tasks/${theirs.id}/material-requests`, {
      materialId: material.id,
      quantity: 5,
    });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ taskId: theirs.id, projectId: project.id, status: 'PENDING' });

    const other = await post(work.token, `/tasks/${notTheirs.id}/material-requests`, {
      materialId: material.id,
      quantity: 5,
    });
    expect(other.status).toBe(404);
    const direct = await post(work.token, '/material-requests', {
      projectId: project.id,
      materialId: material.id,
      quantity: 1,
    });
    expect(direct.status).toBe(403);
  });

  it('tells the project manager when a contractor comments, e.g. asking for a material that is not listed', async () => {
    const work = await createContractorWithWork(env, org, { projectId: project.id });
    const theirs = await createTask(env, org.tokens.projectManager, project.id, {
      contractorId: work.contractor.id,
    });
    const commentsFor = async () =>
      (
        await env
          .http()
          .get('/api/v1/notifications?type=COMMENT_ADDED')
          .set(as(org.tokens.projectManager))
      ).body.data.filter((n: { resource: { id: string } }) => n.resource.id === theirs.id);

    await post(work.token, `/tasks/${theirs.id}/comments`, {
      body: 'Need 50 bags of white cement; it is not in the material list.',
    });
    expect(await commentsFor()).toHaveLength(1);
    expect((await commentsFor())[0].body).toContain('white cement');

    // Staff comments still go to the assignee only.
    await post(org.tokens.siteEngineer, `/tasks/${theirs.id}/comments`, { body: 'Noted.' });
    expect(await commentsFor()).toHaveLength(1);
  });

  it('can bill an invoice to their own task, not to another contractor’s', async () => {
    const work = await createContractorWithWork(env, org, { projectId: project.id });
    const otherWork = await createContractorWithWork(env, org, { projectId: project.id });
    const theirs = await createTask(env, org.tokens.projectManager, project.id, {
      contractorId: work.contractor.id,
    });
    const someoneElses = await createTask(env, org.tokens.projectManager, project.id, {
      contractorId: otherWork.contractor.id,
    });
    const body = (taskId: string) => ({
      assignmentId: work.assignment.id,
      taskId,
      amount: 1000,
      description: 'Wiring, ground floor',
    });

    const ok = await post(work.token, '/invoices', body(theirs.id));
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      taskId: theirs.id,
      taskTitle: 'Pour foundation',
    });
    const refused = await post(work.token, '/invoices', body(someoneElses.id));
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe('TASK_NOT_IN_ASSIGNMENT');
  });
});
