import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createOrgWithUsers,
  createProjectWithEngineers,
  createTask,
  decide,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let project: { id: string };
let phaseId: string;

const pm = () => bearer(org.tokens.projectManager);
const engineer = () => bearer(org.tokens.siteEngineer);
const scope = () => ({ organizationId: org.organization.id });

async function newMilestone(name = 'Foundation complete') {
  const res = await env
    .http()
    .post(`/api/v1/projects/${project.id}/milestones`)
    .set(pm())
    .send({ phaseId, name, dueDate: '2026-06-30' });
  expect(res.status).toBe(201);
  return res.body as { id: string };
}

const requestCompletion = (token: string, id: string) =>
  env.http().post(`/api/v1/milestones/${id}/request-completion`).set(bearer(token));

const statusOf = async (id: string) =>
  (await env.container.repositories.milestones.getOrThrow(scope(), id, 'Milestone')).status;

/** Moves a task through the board to DONE the way a user would. */
async function finishTask(taskId: string) {
  const task = await env.container.repositories.tasks.getOrThrow(scope(), taskId, 'Task');
  const res = await env
    .http()
    .post(`/api/v1/tasks/${taskId}/move`)
    .set(pm())
    .send({ version: task.version, status: 'DONE' });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'ms-a');
  other = await createOrgWithUsers(env, 'ms-b');
  project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
  const phase = await env
    .http()
    .post(`/api/v1/projects/${project.id}/phases`)
    .set(pm())
    .send({ name: 'Groundwork', startDate: '2026-01-05', endDate: '2026-06-30' });
  phaseId = phase.body.id;
});
afterAll(async () => {
  await env.close();
});

describe('requesting completion', () => {
  it('sends a milestone with no tasks for review and opens one approval', async () => {
    const milestone = await newMilestone();
    const res = await requestCompletion(org.tokens.siteEngineer, milestone.id);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('READY_FOR_REVIEW');
    expect(
      await env.container.repositories.approvals.count(scope(), {
        type: 'MILESTONE_COMPLETION',
        subjectId: milestone.id,
        status: 'PENDING',
      }),
    ).toBe(1);
  });

  it('refuses while a linked task is not done, naming how many are left', async () => {
    const milestone = await newMilestone('Slab poured');
    await createTask(env, org.tokens.projectManager, project.id, { milestoneId: milestone.id });
    const done = await createTask(env, org.tokens.projectManager, project.id, {
      milestoneId: milestone.id,
    });
    await finishTask(done.id);
    const res = await requestCompletion(org.tokens.siteEngineer, milestone.id);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('TASKS_INCOMPLETE');
    expect(res.body.error.details.unfinishedTasks).toBe(1);
    expect(await statusOf(milestone.id)).toBe('PENDING');
  });

  it('is allowed once every linked task is done', async () => {
    const milestone = await newMilestone('Columns cast');
    const task = await createTask(env, org.tokens.projectManager, project.id, {
      milestoneId: milestone.id,
    });
    await finishTask(task.id);
    expect((await requestCompletion(org.tokens.siteEngineer, milestone.id)).status).toBe(200);
  });

  it('cannot be requested twice: a second request is a conflict and no second approval opens', async () => {
    const milestone = await newMilestone('Roof on');
    await requestCompletion(org.tokens.siteEngineer, milestone.id);
    const again = await requestCompletion(org.tokens.projectManager, milestone.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('MILESTONE_NOT_PENDING');
    expect(
      await env.container.repositories.approvals.count(scope(), { subjectId: milestone.id }),
    ).toBe(1);
  });

  it('of simultaneous requests exactly one succeeds and one approval exists', async () => {
    const milestone = await newMilestone('Plumbing done');
    const results = await Promise.all([
      requestCompletion(org.tokens.siteEngineer, milestone.id),
      requestCompletion(org.tokens.projectManager, milestone.id),
      requestCompletion(org.tokens.orgAdmin, milestone.id),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    expect(
      await env.container.repositories.approvals.count(scope(), { subjectId: milestone.id }),
    ).toBe(1);
  });

  it('cannot be completed by editing the milestone directly', async () => {
    const milestone = await newMilestone('Painting');
    const res = await env
      .http()
      .patch(`/api/v1/milestones/${milestone.id}`)
      .set(pm())
      .send({ status: 'COMPLETED' });
    expect(res.status).toBe(400);
    expect(await statusOf(milestone.id)).toBe('PENDING');
  });

  it('locks editing and deleting while the milestone is under review', async () => {
    const milestone = await newMilestone('Tiling');
    await requestCompletion(org.tokens.siteEngineer, milestone.id);
    const edit = await env
      .http()
      .patch(`/api/v1/milestones/${milestone.id}`)
      .set(pm())
      .send({ name: 'Tiling (renamed)' });
    expect(edit.status).toBe(422);
    expect(edit.body.error.code).toBe('MILESTONE_LOCKED');
    const del = await env.http().delete(`/api/v1/milestones/${milestone.id}`).set(pm());
    expect(del.status).toBe(422);
  });
});

describe('who may request', () => {
  it('refuses contractors', async () => {
    const milestone = await newMilestone('Contractor try');
    const res = await requestCompletion(org.tokens.contractor, milestone.id);
    expect(res.status).toBe(403);
    expect(await statusOf(milestone.id)).toBe('PENDING');
  });

  it('answers 404 to an engineer who is not on the project', async () => {
    const milestone = await newMilestone('Outsider try');
    const outsider = await env.container.repositories.users.findMany(scope(), {
      roleKey: 'SITE_ENGINEER',
    });
    const other2 = await createProjectWithEngineers(env, org, []);
    const foreignPhase = await env
      .http()
      .post(`/api/v1/projects/${other2.id}/phases`)
      .set(pm())
      .send({ name: 'P', startDate: '2026-01-05', endDate: '2026-06-30' });
    const foreign = await env
      .http()
      .post(`/api/v1/projects/${other2.id}/milestones`)
      .set(pm())
      .send({ phaseId: foreignPhase.body.id, name: 'Not yours', dueDate: '2026-06-30' });
    expect(outsider.length).toBeGreaterThan(0);
    const res = await requestCompletion(org.tokens.siteEngineer, foreign.body.id);
    expect(res.status).toBe(404);
    expect(milestone.id).toBeTruthy();
  });

  it('never exposes another organization’s milestone', async () => {
    const milestone = await newMilestone('Cross org');
    const res = await requestCompletion(other.tokens.projectManager, milestone.id);
    expect(res.status).toBe(404);
    expect(await statusOf(milestone.id)).toBe('PENDING');
  });
});

describe('the decision', () => {
  const approvalFor = async (milestoneId: string) =>
    (await env.container.repositories.approvals.findOne(scope(), { subjectId: milestoneId }))!;

  it('approving completes the milestone, records when, and keeps the history', async () => {
    const milestone = await newMilestone('Approved one');
    await requestCompletion(org.tokens.siteEngineer, milestone.id);
    const approval = await approvalFor(milestone.id);
    const res = await decide(env, org.tokens.projectManager, approval.id, 'APPROVE', 'Looks good');
    expect(res.status).toBe(200);
    const stored = await env.container.repositories.milestones.getOrThrow(
      scope(),
      milestone.id,
      'Milestone',
    );
    expect(stored.status).toBe('COMPLETED');
    expect(stored.completedAt).toBeInstanceOf(Date);
    const history = (await approvalFor(milestone.id)).history.map((h) => h.action);
    expect(history).toEqual(['REQUESTED', 'APPROVED']);
  });

  it('rejecting returns the milestone to pending so it can be requested again', async () => {
    const milestone = await newMilestone('Rejected one');
    await requestCompletion(org.tokens.siteEngineer, milestone.id);
    const approval = await approvalFor(milestone.id);
    const res = await decide(env, org.tokens.projectManager, approval.id, 'REJECT', 'Cracks seen');
    expect(res.status).toBe(200);
    expect(await statusOf(milestone.id)).toBe('PENDING');
    expect((await requestCompletion(org.tokens.siteEngineer, milestone.id)).status).toBe(200);
  });

  it('the requester cannot approve their own request', async () => {
    const milestone = await newMilestone('Self approve');
    await requestCompletion(org.tokens.projectManager, milestone.id);
    const approval = await approvalFor(milestone.id);
    const res = await decide(env, org.tokens.projectManager, approval.id, 'APPROVE');
    expect(res.status).toBe(403);
    expect(await statusOf(milestone.id)).toBe('READY_FOR_REVIEW');
  });

  it('an engineer cannot decide', async () => {
    const milestone = await newMilestone('Engineer decides');
    await requestCompletion(org.tokens.projectManager, milestone.id);
    const approval = await approvalFor(milestone.id);
    const res = await decide(env, org.tokens.siteEngineer, approval.id, 'APPROVE');
    expect([403, 404]).toContain(res.status);
    expect(await statusOf(milestone.id)).toBe('READY_FOR_REVIEW');
  });

  it('withdrawing the approval puts the milestone back to pending', async () => {
    const milestone = await newMilestone('Withdrawn');
    await requestCompletion(org.tokens.siteEngineer, milestone.id);
    const res = await env
      .http()
      .post(`/api/v1/milestones/${milestone.id}/withdraw-completion`)
      .set(engineer());
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('PENDING');
    expect((await approvalFor(milestone.id)).status).toBe('CANCELLED');
  });

  it('only the requester can withdraw (an engineer cannot pull back the manager’s request)', async () => {
    const milestone = await newMilestone('Not yours to withdraw');
    await requestCompletion(org.tokens.projectManager, milestone.id);
    const res = await env
      .http()
      .post(`/api/v1/milestones/${milestone.id}/withdraw-completion`)
      .set(engineer());
    expect(res.status).toBe(403);
    expect(await statusOf(milestone.id)).toBe('READY_FOR_REVIEW');
  });

  it('cannot withdraw a milestone that is not under review', async () => {
    const milestone = await newMilestone('Idle');
    const res = await env
      .http()
      .post(`/api/v1/milestones/${milestone.id}/withdraw-completion`)
      .set(engineer());
    expect(res.status).toBe(409);
  });

  it('a project cannot be completed until its milestones are approved', async () => {
    const proj = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
    const ph = await env
      .http()
      .post(`/api/v1/projects/${proj.id}/phases`)
      .set(pm())
      .send({ name: 'Only phase', startDate: '2026-01-05', endDate: '2026-06-30' });
    const ms = await env
      .http()
      .post(`/api/v1/projects/${proj.id}/milestones`)
      .set(pm())
      .send({ phaseId: ph.body.id, name: 'Handover', dueDate: '2026-06-30' });
    const current = await env.http().get(`/api/v1/projects/${proj.id}`).set(pm());
    await env
      .http()
      .patch(`/api/v1/projects/${proj.id}`)
      .set(pm())
      .send({ version: current.body.version, status: 'ACTIVE' });
    const active = await env.http().get(`/api/v1/projects/${proj.id}`).set(pm());
    const blocked = await env
      .http()
      .patch(`/api/v1/projects/${proj.id}`)
      .set(pm())
      .send({ version: active.body.version, status: 'COMPLETED' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('MILESTONES_INCOMPLETE');

    await requestCompletion(org.tokens.siteEngineer, ms.body.id);
    const approval = await env.container.repositories.approvals.findOne(scope(), {
      subjectId: ms.body.id,
    });
    await decide(env, org.tokens.projectManager, approval!.id, 'APPROVE');
    const fresh = await env.http().get(`/api/v1/projects/${proj.id}`).set(pm());
    const done = await env
      .http()
      .patch(`/api/v1/projects/${proj.id}`)
      .set(pm())
      .send({ version: fresh.body.version, status: 'COMPLETED' });
    expect(done.status).toBe(200);
  });
});
