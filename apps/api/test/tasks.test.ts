import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  FakeAssignments,
  bearer,
  createContractorLogin,
  createOrgWithUsers,
  createTask,
  createTeamProject,
  newId,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;
let project: { id: string; version: number };
const assignments = new FakeAssignments();

const pm = () => bearer(orgA.tokens.projectManager);
const engineer = () => bearer(orgA.tokens.siteEngineer);

beforeAll(async () => {
  env = await startTestEnv({ assignments });
  orgA = await createOrgWithUsers(env, 'task-a');
  orgB = await createOrgWithUsers(env, 'task-b');
  project = await createTeamProject(env, orgA);
});
afterAll(async () => {
  await env.close();
});

describe('creating tasks', () => {
  it('creates a task in TODO with defaults, a position and version 0', async () => {
    const first = await createTask(env, orgA.tokens.projectManager, project.id);
    const second = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Erect columns',
    });
    expect(first).toMatchObject({ status: 'TODO', version: 0, dependsOn: [], blockedBy: [] });
    expect(second.position).toBeGreaterThan(first.position);
  });

  it('lets an engineer on the team create tasks but not an engineer outside it, or a contractor', async () => {
    const mine = await env
      .http()
      .post('/api/v1/tasks')
      .set(engineer())
      .send({ projectId: project.id, title: 'Check rebar' });
    expect(mine.status).toBe(201);

    const other = await createTeamProject(env, orgA);
    await env
      .http()
      .put(`/api/v1/projects/${other.id}/team`)
      .set(pm())
      .send({
        version: other.version,
        team: [{ userId: orgA.users.projectManager.id, projectRole: 'MANAGER' }],
      });
    const outside = await env
      .http()
      .post('/api/v1/tasks')
      .set(engineer())
      .send({ projectId: other.id, title: 'Sneak in' });
    expect(outside.status).toBe(404);

    const contractor = await env
      .http()
      .post('/api/v1/tasks')
      .set(bearer(orgA.tokens.contractor))
      .send({ projectId: project.id, title: 'Contractor task' });
    expect(contractor.status).toBe(403);
  });

  it('validates the body', async () => {
    const bad = [
      { title: 'x' },
      { priority: 'EXTREME' },
      { projectId: 'nope' },
      { dueDate: 'tomorrow-ish' },
      { dependsOn: ['abc'] },
    ];
    for (const over of bad) {
      const res = await env
        .http()
        .post('/api/v1/tasks')
        .set(pm())
        .send({ projectId: project.id, title: 'Valid title', ...over });
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });

  it('answers 404 for an unknown project', async () => {
    const res = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: 'aaaaaaaaaaaaaaaaaaaaaaaa', title: 'Lost task' });
    expect(res.status).toBe(404);
  });

  it('only accepts an assignee who is on the project team', async () => {
    const onTeam = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: project.id, title: 'Assigned', assigneeId: orgA.users.siteEngineer.id });
    expect(onTeam.status).toBe(201);
    const stranger = await env.container.repositories.users.findMany(
      { organizationId: orgB.organization.id },
      {},
    );
    for (const assigneeId of [stranger[0]!.id, orgA.users.contractor.id, newId()]) {
      const res = await env
        .http()
        .post('/api/v1/tasks')
        .set(pm())
        .send({ projectId: project.id, title: 'Bad assignee', assigneeId });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('ASSIGNEE_NOT_ON_TEAM');
    }
  });

  it('lets the organization admin be an assignee without being on the team', async () => {
    const res = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: project.id, title: 'Admin task', assigneeId: orgA.users.orgAdmin.id });
    expect(res.status).toBe(201);
  });

  it('rejects a contractor who is not assigned to the project and a milestone from another project', async () => {
    const contractor = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: project.id, title: 'Contractor work', contractorId: newId() });
    expect(contractor.status).toBe(422);
    expect(contractor.body.error.code).toBe('CONTRACTOR_NOT_ASSIGNED');
    const milestone = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: project.id, title: 'Milestone task', milestoneId: newId() });
    expect(milestone.status).toBe(422);
    expect(milestone.body.error.code).toBe('MILESTONE_NOT_IN_PROJECT');
  });

  it('publishes task.created carrying the client mutation id', async () => {
    const seen = vi.fn();
    const off = env.container.bus.subscribe('task.created', seen);
    await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .set('x-client-mutation-id', 'mut-123')
      .send({ projectId: project.id, title: 'Event task' });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
    const event = seen.mock.calls[0]![0];
    expect(event.projectId).toBe(project.id);
    expect(event.payload.clientMutationId).toBe('mut-123');
    expect(event.payload.task.title).toBe('Event task');
  });
});

describe('updating tasks', () => {
  it('changes fields, bumps the version and records what changed', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    const seen = vi.fn();
    const off = env.container.bus.subscribe('task.updated', seen);
    const res = await env.http().patch(`/api/v1/tasks/${task.id}`).set(pm()).send({
      version: task.version,
      title: 'Pour foundation slab',
      priority: 'URGENT',
      dueDate: '2026-03-01',
      assigneeId: orgA.users.siteEngineer.id,
    });
    off();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: 'Pour foundation slab',
      priority: 'URGENT',
      version: task.version + 1,
    });
    expect(seen.mock.calls[0]![0].payload.changes.map((c: any) => c.field).sort()).toEqual([
      'assigneeId',
      'dueDate',
      'priority',
      'title',
    ]);
  });

  it('can clear nullable fields', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      dueDate: '2026-04-01',
      assigneeId: orgA.users.siteEngineer.id,
    });
    const res = await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(pm())
      .send({ version: 0, dueDate: null, assigneeId: null });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ dueDate: null, assigneeId: null });
  });

  it('refuses to change status through PATCH or to accept unknown fields (400)', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    for (const extra of [
      { status: 'DONE' },
      { position: 1 },
      { organizationId: orgB.organization.id },
      { projectId: newId() },
    ]) {
      const res = await env
        .http()
        .patch(`/api/v1/tasks/${task.id}`)
        .set(pm())
        .send({ version: 0, title: 'Still valid', ...extra });
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
  });

  it('returns 409 with the current task for a stale version, and rejects empty updates', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(pm())
      .send({ version: 0, title: 'First change' });
    const stale = await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(engineer())
      .send({ version: 0, title: 'Second change' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect(stale.body.error.details.current).toMatchObject({ title: 'First change', version: 1 });
    expect(
      (await env.http().patch(`/api/v1/tasks/${task.id}`).set(pm()).send({ version: 1 })).status,
    ).toBe(400);
  });
});

describe('listing and filtering', () => {
  it('filters, searches, sorts and paginates', async () => {
    const org = await createOrgWithUsers(env, 'task-list');
    const p = await createTeamProject(env, org);
    const pmToken = org.tokens.projectManager;
    const eng = org.users.siteEngineer.id;
    const titles = [
      'Weld beams',
      'Pour slab',
      'Install windows',
      'Paint walls',
      'Wire sockets',
      'Tile floor',
      'Fix roof',
    ];
    const made = [];
    for (const [i, title] of titles.entries()) {
      made.push(
        await createTask(env, pmToken, p.id, {
          title,
          priority: i % 2 === 0 ? 'HIGH' : 'LOW',
          assigneeId: i < 3 ? eng : null,
          dueDate: i === 0 ? '2020-01-01' : '2030-01-01',
        }),
      );
    }
    const as = bearer(pmToken);
    const all = await env.http().get(`/api/v1/tasks?projectId=${p.id}&limit=100`).set(as);
    expect(all.body.total).toBe(7);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&priority=HIGH`).set(as)).body.total,
    ).toBe(4);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&assigneeId=${eng}`).set(as)).body
        .total,
    ).toBe(3);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&overdue=true`).set(as)).body.total,
    ).toBe(1);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&q=slab`).set(as)).body.total,
    ).toBe(1);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&dueBefore=2025-01-01`).set(as)).body
        .total,
    ).toBe(1);

    const mine = await env
      .http()
      .get(`/api/v1/tasks?projectId=${p.id}&mine=true`)
      .set(bearer(org.tokens.siteEngineer));
    expect(mine.body.total).toBe(3);

    const p1 = await env
      .http()
      .get(`/api/v1/tasks?projectId=${p.id}&limit=3&page=1&sort=title:asc`)
      .set(as);
    const p2 = await env
      .http()
      .get(`/api/v1/tasks?projectId=${p.id}&limit=3&page=2&sort=title:asc`)
      .set(as);
    const p3 = await env
      .http()
      .get(`/api/v1/tasks?projectId=${p.id}&limit=3&page=3&sort=title:asc`)
      .set(as);
    const sorted = [...p1.body.data, ...p2.body.data, ...p3.body.data].map((t: any) => t.title);
    expect(sorted).toEqual([...titles].sort());

    await env
      .http()
      .post(`/api/v1/tasks/${made[0]!.id}/move`)
      .set(as)
      .send({ version: 0, status: 'DONE' });
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&status=DONE`).set(as)).body.total,
    ).toBe(1);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&overdue=true`).set(as)).body.total,
    ).toBe(0);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${p.id}&sort=password:asc`).set(as)).status,
    ).toBe(400);
  });

  it('shows an engineer only tasks of projects they are on, and 404 for others', async () => {
    const outsider = await createTeamProject(env, orgA);
    await env
      .http()
      .put(`/api/v1/projects/${outsider.id}/team`)
      .set(pm())
      .send({
        version: outsider.version,
        team: [{ userId: orgA.users.projectManager.id, projectRole: 'MANAGER' }],
      });
    const hidden = await createTask(env, orgA.tokens.projectManager, outsider.id, {
      title: 'Hidden from engineer',
    });
    expect((await env.http().get(`/api/v1/tasks/${hidden.id}`).set(engineer())).status).toBe(404);
    const list = await env.http().get('/api/v1/tasks?limit=100').set(engineer());
    expect(list.body.data.some((t: any) => t.id === hidden.id)).toBe(false);
    expect(
      (await env.http().get(`/api/v1/tasks?projectId=${outsider.id}`).set(engineer())).status,
    ).toBe(404);
  });
});

describe('organization isolation', () => {
  it('never lets organization B read, change, move, comment on or delete organization A tasks', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Confidential',
    });
    const asB = bearer(orgB.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/tasks/${task.id}`).set(asB)).status).toBe(404);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/tasks/${task.id}`)
          .set(asB)
          .send({ version: 0, title: 'Hijack title' })
      ).status,
    ).toBe(404);
    expect(
      (
        await env
          .http()
          .post(`/api/v1/tasks/${task.id}/move`)
          .set(asB)
          .send({ version: 0, status: 'DONE' })
      ).status,
    ).toBe(404);
    expect(
      (
        await env
          .http()
          .put(`/api/v1/tasks/${task.id}/dependencies`)
          .set(asB)
          .send({ version: 0, dependsOn: [] })
      ).status,
    ).toBe(404);
    expect((await env.http().get(`/api/v1/tasks/${task.id}/comments`).set(asB)).status).toBe(404);
    expect(
      (await env.http().post(`/api/v1/tasks/${task.id}/comments`).set(asB).send({ body: 'hi' }))
        .status,
    ).toBe(404);
    expect((await env.http().delete(`/api/v1/tasks/${task.id}`).set(asB)).status).toBe(404);

    const list = await env.http().get('/api/v1/tasks?limit=100').set(asB);
    expect(list.body.data.some((t: any) => t.id === task.id)).toBe(false);
    const search = await env.http().get('/api/v1/tasks?q=Confidential').set(asB);
    expect(search.body.total).toBe(0);
    expect((await env.http().get(`/api/v1/tasks?projectId=${project.id}`).set(asB)).status).toBe(
      404,
    );

    const still = await env.http().get(`/api/v1/tasks/${task.id}`).set(pm());
    expect(still.body).toMatchObject({ title: 'Confidential', version: 0, status: 'TODO' });
  });

  it('refuses a prerequisite or neighbour that belongs to another organization', async () => {
    const theirProject = await createTeamProject(env, orgB);
    const theirs = await createTask(env, orgB.tokens.projectManager, theirProject.id);
    const mine = await createTask(env, orgA.tokens.projectManager, project.id);
    const dep = await env
      .http()
      .put(`/api/v1/tasks/${mine.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [theirs.id] });
    expect(dep.status).toBe(422);
    const move = await env
      .http()
      .post(`/api/v1/tasks/${mine.id}/move`)
      .set(pm())
      .send({ version: 0, status: 'TODO', prevId: theirs.id });
    expect(move.status).toBe(422);
  });
});

describe('deleting tasks', () => {
  it('lets managers delete, not engineers, and cleans up dependencies and comments', async () => {
    const base = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Prerequisite',
    });
    const child = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Dependent',
      dependsOn: [base.id],
    });
    await env.http().post(`/api/v1/tasks/${base.id}/comments`).set(pm()).send({ body: 'note' });

    expect((await env.http().delete(`/api/v1/tasks/${base.id}`).set(engineer())).status).toBe(403);
    expect((await env.http().delete(`/api/v1/tasks/${base.id}`).set(pm())).status).toBe(204);

    const after = await env.http().get(`/api/v1/tasks/${child.id}`).set(pm());
    expect(after.body.dependsOn).toEqual([]);
    expect(after.body.version).toBe(child.version + 1);
    expect((await env.http().get(`/api/v1/tasks/${base.id}`).set(pm())).status).toBe(404);
    expect(
      await env.container.repositories.comments.count(
        { organizationId: orgA.organization.id },
        { taskId: base.id },
      ),
    ).toBe(0);
  });
});

describe('comments', () => {
  it('adds comments with the author and lists them oldest first', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    for (const body of ['first', 'second', 'third']) {
      const res = await env
        .http()
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set(body === 'second' ? engineer() : pm())
        .send({ body });
      expect(res.status).toBe(201);
    }
    const list = await env.http().get(`/api/v1/tasks/${task.id}/comments?limit=2`).set(pm());
    expect(list.body.data.map((c: any) => c.body)).toEqual(['first', 'second']);
    expect(list.body.total).toBe(3);
    expect(list.body.data[1].authorName).toBe('SITE_ENGINEER');
  });

  it('rejects empty and oversized comments', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    for (const body of ['', '   ', 'x'.repeat(2001)]) {
      expect(
        (await env.http().post(`/api/v1/tasks/${task.id}/comments`).set(pm()).send({ body }))
          .status,
      ).toBe(400);
    }
  });

  it('publishes comment.created', async () => {
    const task = await createTask(env, orgA.tokens.projectManager, project.id);
    const seen = vi.fn();
    const off = env.container.bus.subscribe('comment.created', seen);
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set(pm())
      .send({ body: 'hello team' });
    off();
    expect(seen.mock.calls[0]![0].payload).toMatchObject({
      taskId: task.id,
      comment: { body: 'hello team' },
    });
  });
});

describe('contractor access', () => {
  it('sees only tasks given to their profile, may comment and update status, but nothing else', async () => {
    const contractorId = newId();
    const rival = newId();
    assignments.assign(contractorId, project.id);
    assignments.assign(rival, project.id);
    const mine = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Mine',
      contractorId,
    });
    const theirs = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Rival task',
      contractorId: rival,
    });
    const unassigned = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Nobody task',
    });
    const { token } = await createContractorLogin(env, orgA.organization.id, contractorId);
    const as = bearer(token);

    const list = await env.http().get('/api/v1/tasks?limit=100').set(as);
    expect(list.body.data.map((t: any) => t.title)).toEqual(['Mine']);
    expect((await env.http().get(`/api/v1/tasks/${mine.id}`).set(as)).status).toBe(200);
    for (const hidden of [theirs, unassigned]) {
      expect((await env.http().get(`/api/v1/tasks/${hidden.id}`).set(as)).status).toBe(404);
      expect(
        (
          await env
            .http()
            .post(`/api/v1/tasks/${hidden.id}/move`)
            .set(as)
            .send({ version: 0, status: 'IN_PROGRESS' })
        ).status,
      ).toBe(404);
      expect(
        (
          await env
            .http()
            .post(`/api/v1/tasks/${hidden.id}/comments`)
            .set(as)
            .send({ body: 'peek' })
        ).status,
      ).toBe(404);
    }

    expect(
      (
        await env
          .http()
          .post('/api/v1/tasks')
          .set(as)
          .send({ projectId: project.id, title: 'My own task' })
      ).status,
    ).toBe(403);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/tasks/${mine.id}`)
          .set(as)
          .send({ version: 0, priority: 'LOW' })
      ).status,
    ).toBe(403);
    expect((await env.http().delete(`/api/v1/tasks/${mine.id}`).set(as)).status).toBe(403);
    expect(
      (await env.http().post(`/api/v1/tasks/${mine.id}/comments`).set(as).send({ body: 'On it' }))
        .status,
    ).toBe(201);

    const start = await env
      .http()
      .post(`/api/v1/tasks/${mine.id}/move`)
      .set(as)
      .send({ version: 0, status: 'IN_PROGRESS' });
    expect(start.status).toBe(200);
    const review = await env
      .http()
      .post(`/api/v1/tasks/${mine.id}/move`)
      .set(as)
      .send({ version: 1, status: 'REVIEW' });
    expect(review.status).toBe(200);
    const done = await env
      .http()
      .post(`/api/v1/tasks/${mine.id}/move`)
      .set(as)
      .send({ version: 2, status: 'DONE' });
    expect(done.status).toBe(403);

    expect((await env.http().get(`/api/v1/tasks?contractorId=${rival}`).set(as)).body.data).toEqual(
      [],
    );
  });
});
