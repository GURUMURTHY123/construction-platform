import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TaskModel } from '../src/modules/tasks/tasks.schema';
import { bearer, createOrgWithUsers, createTask, createTeamProject } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let project: { id: string; version: number };

const pm = () => bearer(org.tokens.projectManager);
const engineer = () => bearer(org.tokens.siteEngineer);
const make = (title: string, over: Record<string, unknown> = {}) =>
  createTask(env, org.tokens.projectManager, project.id, { title, ...over });
const move = (
  id: string,
  version: number,
  status: string,
  extra: Record<string, unknown> = {},
  who = pm(),
) =>
  env
    .http()
    .post(`/api/v1/tasks/${id}/move`)
    .set(who)
    .send({ version, status, ...extra });
const getTask = async (id: string) => (await env.http().get(`/api/v1/tasks/${id}`).set(pm())).body;

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'conc-org');
  project = await createTeamProject(env, org);
});
afterAll(async () => {
  await env.close();
});

describe('simultaneous edits', () => {
  it('lets exactly one of two PATCHes with the same version win; the loser is told the winner’s state', async () => {
    const task = await make('Contended');
    const [a, b] = await Promise.all([
      env
        .http()
        .patch(`/api/v1/tasks/${task.id}`)
        .set(pm())
        .send({ version: 0, title: 'Edit by manager' }),
      env
        .http()
        .patch(`/api/v1/tasks/${task.id}`)
        .set(engineer())
        .send({ version: 0, title: 'Edit by engineer' }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winner = a.status === 200 ? a : b;
    const loser = a.status === 200 ? b : a;
    expect(loser.body.error.code).toBe('VERSION_CONFLICT');
    expect(loser.body.error.details.current.title).toBe(winner.body.title);
    expect((await getTask(task.id)).version).toBe(1);
  });

  it('applies exactly one of ten simultaneous moves with the same version', async () => {
    const task = await make('Ten movers');
    const targets = [
      'IN_PROGRESS',
      'REVIEW',
      'IN_PROGRESS',
      'REVIEW',
      'IN_PROGRESS',
      'REVIEW',
      'IN_PROGRESS',
      'REVIEW',
      'IN_PROGRESS',
      'REVIEW',
    ];
    const results = await Promise.all(targets.map((status) => move(task.id, 0, status)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    const final = await getTask(task.id);
    expect(final.version).toBe(1);
    expect(final.status).toBe(results.find((r) => r.status === 200)!.body.status);
  });

  it('a client that retries from the returned current state succeeds', async () => {
    const task = await make('Retry me');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(pm())
      .send({ version: 0, title: 'Server moved on' });
    const stale = await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(engineer())
      .send({ version: 0, priority: 'HIGH' });
    expect(stale.status).toBe(409);
    const retry = await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(engineer())
      .send({ version: stale.body.error.details.current.version, priority: 'HIGH' });
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ title: 'Server moved on', priority: 'HIGH' });
  });

  it('moves of different tasks never block each other', async () => {
    const tasks = await Promise.all(Array.from({ length: 12 }, (_, i) => make(`Parallel ${i}`)));
    const results = await Promise.all(tasks.map((t) => move(t.id, 0, 'IN_PROGRESS')));
    expect(results.every((r) => r.status === 200)).toBe(true);
  });
});

describe('board ordering', () => {
  const idsInColumn = async (status: string) =>
    (
      await env
        .http()
        .get(`/api/v1/tasks?projectId=${project.id}&status=${status}&sort=position:asc&limit=100`)
        .set(pm())
    ).body.data.map((t: any) => t.id);

  it('places a card between two neighbours and keeps the order stable', async () => {
    const org2 = await createOrgWithUsers(env, 'order-org');
    const p = await createTeamProject(env, org2);
    const t = (title: string) => createTask(env, org2.tokens.projectManager, p.id, { title });
    const [a, b, c, d] = [
      await t('Card A'),
      await t('Card B'),
      await t('Card C'),
      await t('Card D'),
    ];
    const as = bearer(org2.tokens.projectManager);
    const order = async () =>
      (
        await env
          .http()
          .get(`/api/v1/tasks?projectId=${p.id}&status=TODO&sort=position:asc&limit=100`)
          .set(as)
      ).body.data.map((x: any) => x.title);
    expect(await order()).toEqual(['Card A', 'Card B', 'Card C', 'Card D']);

    await env
      .http()
      .post(`/api/v1/tasks/${d.id}/move`)
      .set(as)
      .send({ version: 0, status: 'TODO', prevId: a.id, nextId: b.id });
    expect(await order()).toEqual(['Card A', 'Card D', 'Card B', 'Card C']);
    await env
      .http()
      .post(`/api/v1/tasks/${a.id}/move`)
      .set(as)
      .send({ version: 0, status: 'TODO', prevId: c.id });
    expect(await order()).toEqual(['Card D', 'Card B', 'Card C', 'Card A']);
    await env
      .http()
      .post(`/api/v1/tasks/${c.id}/move`)
      .set(as)
      .send({ version: 0, status: 'TODO', nextId: d.id });
    expect(await order()).toEqual(['Card C', 'Card D', 'Card B', 'Card A']);
  });

  it('appends to the end of another column when no neighbours are given', async () => {
    const a = await make('Column mover');
    await move(a.id, 0, 'REVIEW');
    const second = await make('Second mover');
    await move(second.id, 0, 'REVIEW');
    const column = await idsInColumn('REVIEW');
    expect(column.indexOf(second.id)).toBeGreaterThan(column.indexOf(a.id));
  });

  it('renumbers a column when two positions have no room left, keeping the intended order', async () => {
    const org3 = await createOrgWithUsers(env, 'renumber-org');
    const p = await createTeamProject(env, org3);
    const as = bearer(org3.tokens.projectManager);
    const a = await createTask(env, org3.tokens.projectManager, p.id, { title: 'First' });
    const b = await createTask(env, org3.tokens.projectManager, p.id, { title: 'Second' });
    const c = await createTask(env, org3.tokens.projectManager, p.id, { title: 'Mover' });
    // Squeeze A and B almost together, as dozens of drops between them would.
    await TaskModel.updateOne({ _id: a.id }, { $set: { position: 1 } });
    await TaskModel.updateOne({ _id: b.id }, { $set: { position: 1.0000000001 } });

    const res = await env
      .http()
      .post(`/api/v1/tasks/${c.id}/move`)
      .set(as)
      .send({ version: 0, status: 'TODO', prevId: a.id, nextId: b.id });
    expect(res.status).toBe(200);
    const list = (
      await env.http().get(`/api/v1/tasks?projectId=${p.id}&status=TODO&sort=position:asc`).set(as)
    ).body.data;
    expect(list.map((x: any) => x.title)).toEqual(['First', 'Mover', 'Second']);
    expect(new Set(list.map((x: any) => x.position)).size).toBe(3);
  });

  it('rejects neighbours that are in another column, the same card, or in the wrong order', async () => {
    const a = await make('Neighbour A');
    const b = await make('Neighbour B');
    await move(b.id, 0, 'REVIEW');
    const elsewhere = await move(a.id, 0, 'TODO', { prevId: b.id });
    expect(elsewhere.status).toBe(422);
    expect(elsewhere.body.error.code).toBe('INVALID_NEIGHBOR');
    expect((await move(a.id, 0, 'TODO', { prevId: a.id })).status).toBe(422);
    const low = await make('Order low');
    const high = await make('Order high');
    const wrongOrder = await move(a.id, 0, 'TODO', { prevId: high.id, nextId: low.id });
    expect(wrongOrder.status).toBe(422);
    expect(wrongOrder.body.error.code).toBe('INVALID_NEIGHBOR');
  });

  it('a stale move gets 409', async () => {
    const a = await make('Stale mover');
    await env
      .http()
      .patch(`/api/v1/tasks/${a.id}`)
      .set(pm())
      .send({ version: 0, title: 'Changed meanwhile' });
    expect((await move(a.id, 0, 'IN_PROGRESS')).status).toBe(409);
  });
});

describe('dependency rules under concurrency', () => {
  it('never ends with a DONE task whose prerequisite is not DONE, even when moves race', async () => {
    for (let round = 0; round < 12; round++) {
      const prereq = await make(`Race prereq ${round}`);
      const dependent = await make(`Race dependent ${round}`, { dependsOn: [prereq.id] });
      await move(prereq.id, 0, 'DONE'); // prerequisite is DONE, version 1

      // At the same moment: the prerequisite is reopened and its dependent is completed.
      const results = await Promise.all([
        move(prereq.id, 1, 'IN_PROGRESS'),
        move(dependent.id, 0, 'DONE'),
      ]);
      expect(results.every((r) => [200, 409, 422].includes(r.status))).toBe(true);

      const [p, d] = [await getTask(prereq.id), await getTask(dependent.id)];
      const violated = d.status === 'DONE' && p.status !== 'DONE';
      expect(violated, `round ${round}: prereq=${p.status} dependent=${d.status}`).toBe(false);
    }
  });

  it('completes many dependents of one prerequisite independently', async () => {
    const prereq = await make('Shared prerequisite');
    const children = await Promise.all(
      Array.from({ length: 6 }, (_, i) => make(`Child ${i}`, { dependsOn: [prereq.id] })),
    );
    expect((await move(children[0]!.id, 0, 'DONE')).status).toBe(422);
    await move(prereq.id, 0, 'DONE');
    const results = await Promise.all(children.map((c) => move(c.id, 0, 'DONE')));
    expect(results.every((r) => r.status === 200)).toBe(true);
  });
});
