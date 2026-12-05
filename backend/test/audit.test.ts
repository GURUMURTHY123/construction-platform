import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogModel } from '../src/modules/audit/audit.schema';
import {
  bearer,
  createOrgWithUsers,
  createProject,
  createTask,
  createTeamProject,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;

const asAdmin = () => bearer(orgA.tokens.orgAdmin);
const rows = (org: OrgFixture, filter: object = {}) =>
  env.container.repositories.audit.findMany({ organizationId: org.organization.id }, filter, {
    createdAt: 1,
  });

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'audit-a');
  orgB = await createOrgWithUsers(env, 'audit-b');
});
afterAll(async () => {
  await env.close();
});

describe('what gets recorded', () => {
  it('records who changed what on a project, with a field-level diff', async () => {
    const project = await createProject(env, orgA.tokens.projectManager);
    await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, name: 'Renamed tower', budget: 9_000_000 });

    const updates = await rows(orgA, { resourceId: project.id, action: 'project.updated' });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      actorId: orgA.users.projectManager.id,
      actorName: 'PROJECT_MANAGER',
      resourceType: 'project',
      projectId: project.id,
    });
    const byField = Object.fromEntries(updates[0]!.meta.map((m) => [m.field, m]));
    expect(byField.name).toMatchObject({ oldValue: 'Riverside Tower', newValue: 'Renamed tower' });
    expect(byField.budget).toMatchObject({ oldValue: 5_000_000, newValue: 9_000_000 });

    const created = await rows(orgA, { resourceId: project.id, action: 'project.created' });
    expect(created[0]!.summary).toContain('Riverside Tower');
  });

  it('records task creation, moves (with from and to), comments and deletion', async () => {
    const project = await createTeamProject(env, orgA);
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Audited task',
    });
    const pm = bearer(orgA.tokens.projectManager);
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/move`)
      .set(pm)
      .send({ version: 0, status: 'IN_PROGRESS' });
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set(pm)
      .send({ body: 'Started work' });
    await env.http().delete(`/api/v1/tasks/${task.id}`).set(pm);

    const trail = (await rows(orgA, { projectId: project.id })).filter(
      (r) => r.resourceType === 'task' || r.resourceType === 'comment',
    );
    expect(trail.map((r) => r.action)).toEqual([
      'task.created',
      'task.moved',
      'comment.created',
      'task.deleted',
    ]);
    const moved = trail.find((r) => r.action === 'task.moved')!;
    expect(moved.meta).toEqual([{ field: 'status', oldValue: 'TODO', newValue: 'IN_PROGRESS' }]);
    expect(moved.summary).toContain('Audited task');
  });

  it('does not record events that are not meant for the trail (notifications)', async () => {
    const all = await rows(orgA);
    expect(all.some((r) => r.action === 'notification.created')).toBe(false);
  });

  it('records the organization of the event only', async () => {
    const project = await createProject(env, orgB.tokens.projectManager);
    const fromB = await rows(orgB, { resourceId: project.id });
    const leaked = await rows(orgA, { resourceId: project.id });
    expect(fromB.length).toBeGreaterThan(0);
    expect(leaked).toHaveLength(0);
  });
});

describe('append-only', () => {
  it('refuses any update or delete of an entry', async () => {
    await createProject(env, orgA.tokens.projectManager);
    const [entry] = await rows(orgA);
    await expect(
      AuditLogModel.updateOne({ _id: entry!.id }, { $set: { summary: 'tampered' } }),
    ).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(
      AuditLogModel.findOneAndUpdate({ _id: entry!.id }, { $set: { actorName: 'x' } }),
    ).rejects.toThrow(/append-only/);
    expect((await rows(orgA, { _id: entry!.id }))[0]!.summary).not.toBe('tampered');
  });

  it('exposes no route that changes entries', async () => {
    const [entry] = await rows(orgA);
    for (const method of ['patch', 'put', 'delete'] as const) {
      const res = await env.http()[method](`/api/v1/audit-logs/${entry!.id}`).set(asAdmin());
      expect(res.status).toBe(404);
    }
    expect((await env.http().post('/api/v1/audit-logs').set(asAdmin()).send({})).status).toBe(404);
  });
});

describe('reading the audit log', () => {
  it('is for admins and managers; engineers and contractors get 403', async () => {
    expect((await env.http().get('/api/v1/audit-logs').set(asAdmin())).status).toBe(200);
    expect(
      (await env.http().get('/api/v1/audit-logs').set(bearer(orgA.tokens.projectManager))).status,
    ).toBe(200);
    for (const token of [orgA.tokens.siteEngineer, orgA.tokens.contractor]) {
      expect((await env.http().get('/api/v1/audit-logs').set(bearer(token))).status).toBe(403);
    }
    expect((await env.http().get('/api/v1/audit-logs')).status).toBe(401);
  });

  it('shows a manager only entries about projects they belong to; the admin sees everything', async () => {
    const adminOnly = await createProject(env, orgA.tokens.orgAdmin, {
      name: 'Admin-only project',
    });
    const mine = await createProject(env, orgA.tokens.projectManager, { name: 'Manager project' });

    const asPm = await env
      .http()
      .get('/api/v1/audit-logs?limit=100')
      .set(bearer(orgA.tokens.projectManager));
    const ids = asPm.body.data.map((r: any) => r.projectId);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(adminOnly.id);

    const asAdminList = await env.http().get('/api/v1/audit-logs?limit=100').set(asAdmin());
    expect(asAdminList.body.data.map((r: any) => r.projectId)).toEqual(
      expect.arrayContaining([mine.id, adminOnly.id]),
    );
    expect(
      (
        await env
          .http()
          .get(`/api/v1/audit-logs?projectId=${adminOnly.id}`)
          .set(bearer(orgA.tokens.projectManager))
      ).status,
    ).toBe(404);
  });

  it('filters by actor, resource type, action, project and date, and paginates newest first', async () => {
    const org = await createOrgWithUsers(env, 'audit-filter');
    const project = await createTeamProject(env, org);
    for (let i = 0; i < 5; i++)
      await createTask(env, org.tokens.projectManager, project.id, { title: `Filter task ${i}` });
    const as = bearer(org.tokens.orgAdmin);

    const tasks = await env.http().get('/api/v1/audit-logs?resourceType=task&limit=100').set(as);
    expect(tasks.body.total).toBe(5);
    expect(
      tasks.body.data.every(
        (r: any) => r.action === 'task.created' && r.actorId === org.users.projectManager.id,
      ),
    ).toBe(true);
    expect(
      (await env.http().get(`/api/v1/audit-logs?actorId=${org.users.siteEngineer.id}`).set(as)).body
        .total,
    ).toBe(0);
    expect(
      (await env.http().get('/api/v1/audit-logs?action=project.created').set(as)).body.total,
    ).toBeGreaterThanOrEqual(1);
    expect((await env.http().get('/api/v1/audit-logs?from=2999-01-01').set(as)).body.total).toBe(0);
    expect((await env.http().get('/api/v1/audit-logs?to=2000-01-01').set(as)).body.total).toBe(0);

    const p1 = await env.http().get('/api/v1/audit-logs?resourceType=task&limit=2&page=1').set(as);
    const p2 = await env.http().get('/api/v1/audit-logs?resourceType=task&limit=2&page=2').set(as);
    const times = [...p1.body.data, ...p2.body.data].map((r: any) => r.createdAt);
    expect(times).toEqual([...times].sort().reverse());
    expect(new Set([...p1.body.data, ...p2.body.data].map((r: any) => r.id)).size).toBe(4);
  });

  it('never shows another organization’s entries', async () => {
    const res = await env
      .http()
      .get('/api/v1/audit-logs?limit=100')
      .set(bearer(orgB.tokens.orgAdmin));
    expect(res.body.data.every((r: any) => r.summary !== 'Admin-only project')).toBe(true);
    const mineIds = new Set((await rows(orgB)).map((r) => r.id));
    expect(res.body.data.every((r: any) => mineIds.has(r.id))).toBe(true);
  });

  it('rejects a bad filter value', async () => {
    expect((await env.http().get('/api/v1/audit-logs?actorId=nope').set(asAdmin())).status).toBe(
      400,
    );
    expect((await env.http().get('/api/v1/audit-logs?from=notadate').set(asAdmin())).status).toBe(
      400,
    );
  });
});
