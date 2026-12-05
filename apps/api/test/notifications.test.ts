import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NotificationModel } from '../src/modules/notifications/notifications.schema';
import { MilestoneModel } from '../src/modules/projects/plan.schema';
import { TaskModel } from '../src/modules/tasks/tasks.schema';
import { bearer, createOrgWithUsers, createTask, createTeamProject } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;
let project: { id: string; version: number };

const pm = () => bearer(orgA.tokens.projectManager);
const engineer = () => bearer(orgA.tokens.siteEngineer);
const mine = async (token: string, query = '') =>
  (await env.http().get(`/api/v1/notifications${query}`).set(bearer(token))).body;

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'note-a');
  orgB = await createOrgWithUsers(env, 'note-b');
  project = await createTeamProject(env, orgA);
});
afterAll(async () => {
  await env.close();
});

describe('assignment notifications', () => {
  it('tells the assignee, and only the assignee', async () => {
    const before = (await mine(orgA.tokens.siteEngineer)).total;
    await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Weld frame',
      assigneeId: orgA.users.siteEngineer.id,
      priority: 'URGENT',
    });
    const engineerList = await mine(orgA.tokens.siteEngineer);
    expect(engineerList.total).toBe(before + 1);
    expect(engineerList.data[0]).toMatchObject({
      type: 'TASK_ASSIGNED',
      body: 'Weld frame',
      priority: 'HIGH',
      readAt: null,
    });
    expect(engineerList.data[0].resource).toMatchObject({ type: 'task', projectId: project.id });
    expect(
      (await mine(orgA.tokens.projectManager)).data.some((n: any) => n.body === 'Weld frame'),
    ).toBe(false);
  });

  it('does not notify someone about their own action', async () => {
    const before = (await mine(orgA.tokens.siteEngineer)).total;
    await env
      .http()
      .post('/api/v1/tasks')
      .set(engineer())
      .send({
        projectId: project.id,
        title: 'Self assigned',
        assigneeId: orgA.users.siteEngineer.id,
      });
    expect((await mine(orgA.tokens.siteEngineer)).total).toBe(before);
  });

  it('notifies the new assignee on reassignment, and nobody for unrelated edits', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Reassign me',
    });
    const pmBefore = (await mine(orgA.tokens.projectManager)).total;
    const engBefore = (await mine(orgA.tokens.siteEngineer)).total;
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(engineer())
      .send({ version: 0, assigneeId: orgA.users.projectManager.id });
    expect((await mine(orgA.tokens.projectManager)).total).toBe(pmBefore + 1);

    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(pm())
      .send({ version: 1, title: 'Reassign me, renamed' });
    expect((await mine(orgA.tokens.projectManager)).total).toBe(pmBefore + 1);
    expect((await mine(orgA.tokens.siteEngineer)).total).toBe(engBefore);
  });

  it('notifies the assignee about a comment, but not the commenter', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Discuss',
      assigneeId: orgA.users.siteEngineer.id,
    });
    const before = (await mine(orgA.tokens.siteEngineer)).total;
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set(pm())
      .send({ body: 'Please check the drawing' });
    const after = await mine(orgA.tokens.siteEngineer);
    expect(after.total).toBe(before + 1);
    expect(after.data[0]).toMatchObject({
      type: 'COMMENT_ADDED',
      body: 'Please check the drawing',
    });

    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set(engineer())
      .send({ body: 'On it' });
    expect((await mine(orgA.tokens.siteEngineer)).total).toBe(before + 1);
  });

  it('notifies people added to a project team', async () => {
    const fresh = await createTeamProject(env, orgA);
    const before = (await mine(orgA.tokens.siteEngineer)).total;
    // The engineer is already on the team from createTeamProject; remove then re-add to see the notice.
    const current = (await env.http().get(`/api/v1/projects/${fresh.id}`).set(pm())).body;
    const only = [{ userId: orgA.users.projectManager.id, projectRole: 'MANAGER' }];
    const removed = await env
      .http()
      .put(`/api/v1/projects/${fresh.id}/team`)
      .set(pm())
      .send({ version: current.version, team: only });
    await env
      .http()
      .put(`/api/v1/projects/${fresh.id}/team`)
      .set(pm())
      .send({
        version: removed.body.version,
        team: [...only, { userId: orgA.users.siteEngineer.id, projectRole: 'ENGINEER' }],
      });
    const list = await mine(orgA.tokens.siteEngineer);
    expect(list.total).toBe(before + 1);
    expect(list.data[0]).toMatchObject({ type: 'ADDED_TO_PROJECT' });
    expect(list.data[0].body).toBe('Riverside Tower');
  });

  it('announces each notification on the event bus for live delivery', async () => {
    const seen = vi.fn();
    const off = env.container.bus.subscribe('notification.created', seen);
    await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Live notice',
      assigneeId: orgA.users.siteEngineer.id,
    });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0]![0].payload).toMatchObject({
      userId: orgA.users.siteEngineer.id,
      notification: { body: 'Live notice' },
    });
  });
});

describe('reading and marking', () => {
  it('lists only the caller’s notifications, newest first, with unread and priority filters', async () => {
    const org = await createOrgWithUsers(env, 'note-read');
    const p = await createTeamProject(env, org);
    const eng = org.users.siteEngineer.id;
    await createTask(env, org.tokens.projectManager, p.id, {
      title: 'Low one',
      assigneeId: eng,
      priority: 'LOW',
    });
    await createTask(env, org.tokens.projectManager, p.id, {
      title: 'High one',
      assigneeId: eng,
      priority: 'HIGH',
    });

    const all = await mine(org.tokens.siteEngineer, '?type=TASK_ASSIGNED');
    expect(all.data.map((n: any) => n.body)).toEqual(['High one', 'Low one']);
    expect((await mine(org.tokens.siteEngineer, '?priority=HIGH&type=TASK_ASSIGNED')).total).toBe(
      1,
    );
    expect((await mine(org.tokens.projectManager)).total).toBe(0);

    const first = all.data[1];
    expect(
      (
        await env
          .http()
          .post(`/api/v1/notifications/${first.id}/read`)
          .set(bearer(org.tokens.siteEngineer))
      ).body.readAt,
    ).not.toBeNull();
    // The engineer also has the "added to project" notice, so two are still unread.
    expect((await mine(org.tokens.siteEngineer, '?unreadOnly=true')).total).toBe(2);
    const count = await env
      .http()
      .get('/api/v1/notifications/unread-count')
      .set(bearer(org.tokens.siteEngineer));
    expect(count.body.count).toBe(2);
  });

  it('keeps the first read time when read twice, and read-all only touches the caller’s rows', async () => {
    const org = await createOrgWithUsers(env, 'note-readall');
    const p = await createTeamProject(env, org);
    await createTask(env, org.tokens.projectManager, p.id, {
      title: 'For engineer',
      assigneeId: org.users.siteEngineer.id,
    });
    await createTask(env, org.tokens.siteEngineer, p.id, {
      title: 'For manager',
      assigneeId: org.users.projectManager.id,
    });
    const note = (await mine(org.tokens.siteEngineer, '?type=TASK_ASSIGNED')).data[0];
    const first = (
      await env
        .http()
        .post(`/api/v1/notifications/${note.id}/read`)
        .set(bearer(org.tokens.siteEngineer))
    ).body.readAt;
    await new Promise((r) => setTimeout(r, 20));
    const second = (
      await env
        .http()
        .post(`/api/v1/notifications/${note.id}/read`)
        .set(bearer(org.tokens.siteEngineer))
    ).body.readAt;
    expect(second).toBe(first);

    const result = await env
      .http()
      .post('/api/v1/notifications/read-all')
      .set(bearer(org.tokens.projectManager));
    expect(result.body.updated).toBe(1);
    expect((await mine(org.tokens.projectManager, '?unreadOnly=true')).total).toBe(0);
    expect(
      (await mine(org.tokens.siteEngineer, '?type=TASK_ASSIGNED')).data[0].readAt,
    ).not.toBeNull();
  });

  it('answers 404 when marking someone else’s or another organization’s notification', async () => {
    const note = (await mine(orgA.tokens.siteEngineer)).data[0];
    expect((await env.http().post(`/api/v1/notifications/${note.id}/read`).set(pm())).status).toBe(
      404,
    );
    expect(
      (
        await env
          .http()
          .post(`/api/v1/notifications/${note.id}/read`)
          .set(bearer(orgB.tokens.orgAdmin))
      ).status,
    ).toBe(404);
    expect((await env.http().post('/api/v1/notifications/bad-id/read').set(pm())).status).toBe(404);
    expect(
      (await mine(orgA.tokens.siteEngineer)).data.find((n: any) => n.id === note.id).readAt,
    ).toBeNull();
  });

  it('requires a signed-in caller', async () => {
    expect((await env.http().get('/api/v1/notifications')).status).toBe(401);
  });
});

describe('deadline scanner', () => {
  const hours = (n: number) => new Date(Date.now() + n * 3_600_000);

  it('warns the assignee once per day about tasks due within 24 hours', async () => {
    const org = await createOrgWithUsers(env, 'note-deadline');
    const p = await createTeamProject(env, org);
    const eng = org.users.siteEngineer.id;
    const soon = await createTask(env, org.tokens.projectManager, p.id, {
      title: 'Due soon',
      assigneeId: eng,
    });
    const later = await createTask(env, org.tokens.projectManager, p.id, {
      title: 'Due later',
      assigneeId: eng,
    });
    const done = await createTask(env, org.tokens.projectManager, p.id, {
      title: 'Already done',
      assigneeId: eng,
    });
    const unassigned = await createTask(env, org.tokens.projectManager, p.id, {
      title: 'Nobody owns this',
    });
    await TaskModel.updateOne({ _id: soon.id }, { $set: { dueDate: hours(6) } });
    await TaskModel.updateOne({ _id: later.id }, { $set: { dueDate: hours(72) } });
    await TaskModel.updateOne({ _id: done.id }, { $set: { dueDate: hours(6), status: 'DONE' } });
    await TaskModel.updateOne({ _id: unassigned.id }, { $set: { dueDate: hours(6) } });
    const before = await NotificationModel.countDocuments({ type: 'DEADLINE_APPROACHING' });

    const first = await env.container.services.deadlineScanner.scan();
    const second = await env.container.services.deadlineScanner.scan();
    expect(first).toBeGreaterThanOrEqual(1);
    expect(second).toBe(0);

    const warnings = (await mine(org.tokens.siteEngineer, '?type=DEADLINE_APPROACHING')).data;
    expect(warnings.map((n: any) => n.body)).toEqual(['Due soon']);
    expect(warnings[0]).toMatchObject({ priority: 'HIGH', title: 'Task due within 24 hours' });
    expect(await NotificationModel.countDocuments({ type: 'DEADLINE_APPROACHING' })).toBe(
      before + first,
    );
  });

  it('warns the project managers about milestones due within 48 hours, and skips completed ones', async () => {
    const org = await createOrgWithUsers(env, 'note-milestone');
    const p = await createTeamProject(env, org);
    const phase = (
      await env
        .http()
        .post(`/api/v1/projects/${p.id}/phases`)
        .set(bearer(org.tokens.projectManager))
        .send({ name: 'Phase', startDate: '2026-01-10', endDate: '2026-12-01' })
    ).body;
    const add = async (name: string) =>
      (
        await env
          .http()
          .post(`/api/v1/projects/${p.id}/milestones`)
          .set(bearer(org.tokens.projectManager))
          .send({ phaseId: phase.id, name, dueDate: '2026-06-01' })
      ).body;
    const due = await add('Roof on');
    const finished = await add('Walls up');
    await MilestoneModel.updateOne({ _id: due.id }, { $set: { dueDate: hours(30) } });
    await MilestoneModel.updateOne(
      { _id: finished.id },
      { $set: { dueDate: hours(30), status: 'COMPLETED' } },
    );

    await env.container.services.deadlineScanner.scan();
    const warnings = (await mine(org.tokens.projectManager, '?type=DEADLINE_APPROACHING')).data;
    expect(warnings.map((n: any) => n.body)).toEqual(['Roof on']);
    expect((await mine(org.tokens.siteEngineer, '?type=DEADLINE_APPROACHING')).total).toBe(0);
  });

  it('a duplicate dedupe key is ignored, not an error', async () => {
    const draft = {
      userId: orgA.users.siteEngineer.id,
      type: 'DEADLINE_APPROACHING' as const,
      title: 'Same warning',
      resource: { type: 'task', id: 'x' },
      dedupeKey: 'unit-test-key',
    };
    expect(
      await env.container.services.notifications.notify(orgA.organization.id, draft),
    ).not.toBeNull();
    expect(
      await env.container.services.notifications.notify(orgA.organization.id, draft),
    ).toBeNull();
  });
});
