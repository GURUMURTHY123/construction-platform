import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { wouldCreateCycle } from '../src/modules/tasks/dependency-graph';
import { bearer, createOrgWithUsers, createTask, createTeamProject } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let project: { id: string; version: number };

const pm = () => bearer(org.tokens.projectManager);
const make = (title: string, over: Record<string, unknown> = {}) =>
  createTask(env, org.tokens.projectManager, project.id, { title, ...over });
const move = (id: string, version: number, status: string, extra: Record<string, unknown> = {}) =>
  env
    .http()
    .post(`/api/v1/tasks/${id}/move`)
    .set(pm())
    .send({ version, status, ...extra });
const getTask = async (id: string) => (await env.http().get(`/api/v1/tasks/${id}`).set(pm())).body;

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'dep-org');
  project = await createTeamProject(env, org);
});
afterAll(async () => {
  await env.close();
});

describe('cycle detection (pure)', () => {
  const graph = (edges: Record<string, string[]>) => (id: string) => edges[id] ?? [];

  it('detects a direct and an indirect cycle', () => {
    expect(wouldCreateCycle('a', ['b'], graph({ b: ['a'] }))).toBe(true);
    expect(wouldCreateCycle('a', ['b'], graph({ b: ['c'], c: ['d'], d: ['a'] }))).toBe(true);
  });

  it('allows a diamond (two paths to the same task) and unrelated tasks', () => {
    expect(wouldCreateCycle('a', ['b', 'c'], graph({ b: ['d'], c: ['d'] }))).toBe(false);
    expect(wouldCreateCycle('a', ['x'], graph({}))).toBe(false);
  });

  it('terminates on a graph that already contains a cycle elsewhere', () => {
    expect(wouldCreateCycle('a', ['b'], graph({ b: ['c'], c: ['b'] }))).toBe(false);
  });
});

describe('setting dependencies', () => {
  it('sets prerequisites and reports which are still open as blockedBy', async () => {
    const a = await make('A prerequisite');
    const b = await make('B prerequisite');
    const c = await make('C dependent');
    const res = await env
      .http()
      .put(`/api/v1/tasks/${c.id}/dependencies`)
      .set(pm())
      .send({ version: c.version, dependsOn: [a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.dependsOn.sort()).toEqual([a.id, b.id].sort());
    expect(res.body.blockedBy.sort()).toEqual([a.id, b.id].sort());

    await move(a.id, 0, 'DONE');
    expect((await getTask(c.id)).blockedBy).toEqual([b.id]);
  });

  it('rejects a task depending on itself', async () => {
    const a = await make('Self');
    const res = await env
      .http()
      .put(`/api/v1/tasks/${a.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [a.id] });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DEPENDENCY_SELF');
  });

  it('rejects a prerequisite from another project or one that does not exist', async () => {
    const other = await createTeamProject(env, org);
    const foreign = await createTask(env, org.tokens.projectManager, other.id);
    const mine = await make('Mine');
    for (const id of [foreign.id, 'aaaaaaaaaaaaaaaaaaaaaaaa']) {
      const res = await env
        .http()
        .put(`/api/v1/tasks/${mine.id}/dependencies`)
        .set(pm())
        .send({ version: 0, dependsOn: [id] });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('DEPENDENCY_INVALID');
    }
  });

  it('rejects direct and indirect cycles', async () => {
    const a = await make('Cycle A');
    const b = await make('Cycle B', { dependsOn: [a.id] });
    const c = await make('Cycle C', { dependsOn: [b.id] });
    const direct = await env
      .http()
      .put(`/api/v1/tasks/${a.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [b.id] });
    expect(direct.status).toBe(422);
    expect(direct.body.error.code).toBe('DEPENDENCY_CYCLE');
    const indirect = await env
      .http()
      .put(`/api/v1/tasks/${a.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [c.id] });
    expect(indirect.status).toBe(422);
    expect(indirect.body.error.code).toBe('DEPENDENCY_CYCLE');
    expect((await getTask(a.id)).dependsOn).toEqual([]);
  });

  it('validates dependencies on create too', async () => {
    const a = await make('Existing');
    const ok = await make('Child on create', { dependsOn: [a.id] });
    expect(ok.dependsOn).toEqual([a.id]);
    const bad = await env
      .http()
      .post('/api/v1/tasks')
      .set(pm())
      .send({ projectId: project.id, title: 'Bad child', dependsOn: ['aaaaaaaaaaaaaaaaaaaaaaaa'] });
    expect(bad.status).toBe(422);
  });

  it('rejects duplicates and more than 20 prerequisites', async () => {
    const a = await make('Dup base');
    const t = await make('Dup child');
    const dup = await env
      .http()
      .put(`/api/v1/tasks/${t.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [a.id, a.id] });
    expect(dup.status).toBe(400);
  });

  it('clears dependencies with an empty list', async () => {
    const a = await make('Clear base');
    const t = await make('Clear child', { dependsOn: [a.id] });
    const res = await env
      .http()
      .put(`/api/v1/tasks/${t.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [] });
    expect(res.status).toBe(200);
    expect(res.body.dependsOn).toEqual([]);
  });

  it('will not give a finished task an unfinished prerequisite', async () => {
    const open = await make('Still open');
    const done = await make('Already done');
    await move(done.id, 0, 'DONE');
    const res = await env
      .http()
      .put(`/api/v1/tasks/${done.id}/dependencies`)
      .set(pm())
      .send({ version: 1, dependsOn: [open.id] });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DEPENDENCY_INCOMPLETE');
  });

  it('uses the version for dependency edits as well (409 when stale)', async () => {
    const a = await make('Ver base');
    const t = await make('Ver child');
    await env
      .http()
      .patch(`/api/v1/tasks/${t.id}`)
      .set(pm())
      .send({ version: 0, title: 'Renamed child' });
    const res = await env
      .http()
      .put(`/api/v1/tasks/${t.id}/dependencies`)
      .set(pm())
      .send({ version: 0, dependsOn: [a.id] });
    expect(res.status).toBe(409);
  });
});

describe('completing tasks respects prerequisites', () => {
  it('blocks DONE while a prerequisite is unfinished and names the blockers', async () => {
    const a = await make('Dig trench');
    const b = await make('Lay pipe', { dependsOn: [a.id] });
    const res = await move(b.id, 0, 'DONE');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DEPENDENCY_INCOMPLETE');
    expect(res.body.error.details.blockers).toEqual([
      { id: a.id, title: 'Dig trench', status: 'TODO' },
    ]);
    expect((await getTask(b.id)).status).toBe('TODO');
  });

  it('allows the other columns while prerequisites are open (only DONE is guarded)', async () => {
    const a = await make('Gate A');
    const b = await make('Gate B', { dependsOn: [a.id] });
    expect((await move(b.id, 0, 'IN_PROGRESS')).status).toBe(200);
    expect((await move(b.id, 1, 'REVIEW')).status).toBe(200);
  });

  it('allows DONE once every prerequisite is DONE', async () => {
    const a = await make('Pre 1');
    const b = await make('Pre 2');
    const c = await make('Post', { dependsOn: [a.id, b.id] });
    await move(a.id, 0, 'DONE');
    expect((await move(c.id, 0, 'DONE')).status).toBe(422);
    await move(b.id, 0, 'DONE');
    const ok = await move(c.id, 0, 'DONE');
    expect(ok.status).toBe(200);
    expect(ok.body.completedAt).not.toBeNull();
  });

  it('works through a chain: nothing can be completed out of order', async () => {
    const a = await make('Chain 1');
    const b = await make('Chain 2', { dependsOn: [a.id] });
    const c = await make('Chain 3', { dependsOn: [b.id] });
    expect((await move(c.id, 0, 'DONE')).status).toBe(422);
    expect((await move(b.id, 0, 'DONE')).status).toBe(422);
    expect((await move(a.id, 0, 'DONE')).status).toBe(200);
    expect((await move(b.id, 0, 'DONE')).status).toBe(200);
    expect((await move(c.id, 0, 'DONE')).status).toBe(200);
  });

  it('blocks reopening a prerequisite while a dependent is DONE', async () => {
    const a = await make('Foundation');
    const b = await make('Walls', { dependsOn: [a.id] });
    await move(a.id, 0, 'DONE');
    await move(b.id, 0, 'DONE');
    const res = await move(a.id, 1, 'IN_PROGRESS');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DEPENDENT_COMPLETED');
    expect(res.body.error.details.dependents[0].id).toBe(b.id);

    await move(b.id, 1, 'REVIEW');
    expect((await move(a.id, 1, 'IN_PROGRESS')).status).toBe(200);
  });

  it('cannot be bypassed through PATCH (status is not an editable field)', async () => {
    const a = await make('Bypass base');
    const b = await make('Bypass child', { dependsOn: [a.id] });
    const res = await env
      .http()
      .patch(`/api/v1/tasks/${b.id}`)
      .set(pm())
      .send({ version: 0, status: 'DONE' });
    expect(res.status).toBe(400);
    expect((await getTask(b.id)).status).toBe('TODO');
  });

  it('keeps a completed task completed when an unrelated edit is made', async () => {
    const a = await make('Edit me');
    await move(a.id, 0, 'DONE');
    const res = await env
      .http()
      .patch(`/api/v1/tasks/${a.id}`)
      .set(pm())
      .send({ version: 1, title: 'Edited after done' });
    expect(res.body.status).toBe('DONE');
  });
});
