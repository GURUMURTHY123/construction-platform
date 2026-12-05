import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addEngineer,
  bearer,
  createMaterial,
  createOrgWithUsers,
  createProjectWithEngineers,
  decide,
  requestMaterial,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let project: { id: string };

const admin = () => bearer(org.tokens.orgAdmin);
const scope = () => ({ organizationId: org.organization.id });
const stock = (id: string) =>
  env.container.repositories.materials.getOrThrow(scope(), id, 'Material');
const consistent = async (id: string) =>
  (await env.container.services.inventory.verifyConsistency(scope(), id)).consistent;
const requestRows = (filter: object) =>
  env.container.repositories.materialRequests.count(scope(), filter);
const approvalRows = (filter: object) =>
  env.container.repositories.approvals.count(scope(), filter);
let keyCounter = 0;
const newKey = () => `mr-key-${++keyCounter}-${Math.random().toString(36).slice(2)}`;

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'mreq-a');
  other = await createOrgWithUsers(env, 'mreq-b');
  project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
});
afterAll(async () => {
  await env.close();
});

const newMaterial = (onHand: number, over: Record<string, unknown> = {}) =>
  createMaterial(env, org.tokens.orgAdmin, { onHand, unitCost: 100, ...over });

describe('requesting stock', () => {
  it('reserves the stock, opens an approval and returns a pending request', async () => {
    const material = await newMaterial(50);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 12,
      note: 'For the slab',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'PENDING',
      quantity: 12,
      materialSku: material.sku,
      requestedByName: 'SITE_ENGINEER',
      note: 'For the slab',
    });
    expect(res.body.approvalId).toEqual(expect.any(String));

    expect(await stock(material.id)).toMatchObject({ onHand: 50, reserved: 12 });
    const movements = await env.container.repositories.movements.findMany(scope(), {
      materialId: material.id,
      type: 'RESERVE',
    });
    expect(movements[0]).toMatchObject({
      quantity: 12,
      requestId: res.body.id,
      projectId: project.id,
      actorId: org.users.siteEngineer.id,
    });
    const approval = (await env.http().get(`/api/v1/approvals/${res.body.approvalId}`).set(admin()))
      .body;
    expect(approval).toMatchObject({
      type: 'MATERIAL_REQUEST',
      subjectId: res.body.id,
      status: 'PENDING',
      projectId: project.id,
    });
  });

  it('refuses when the stock is not there, creating no request, no approval and no reservation', async () => {
    const material = await newMaterial(3);
    const requestsBefore = await requestRows({});
    const approvalsBefore = await approvalRows({});
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 4,
    });
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: { available: 3, requested: 4 },
    });
    expect(await requestRows({})).toBe(requestsBefore);
    expect(await approvalRows({})).toBe(approvalsBefore);
    expect(await stock(material.id)).toMatchObject({ reserved: 0 });
  });

  it('validates the body, and rejects extra fields so nobody can name their own status', async () => {
    const material = await newMaterial(10);
    const base = { projectId: project.id, materialId: material.id, quantity: 1 };
    for (const over of [
      { quantity: 0 },
      { quantity: -2 },
      { quantity: 1.5 },
      { quantity: '3' },
      { projectId: 'x' },
      { materialId: 'x' },
      { status: 'APPROVED' },
      { requestedBy: 'someone' },
    ]) {
      const res = await requestMaterial(env, org.tokens.siteEngineer, { ...base, ...over } as any);
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
    expect((await stock(material.id)).reserved).toBe(0);
  });

  it('is limited to people on the project; contractors and outsiders cannot request', async () => {
    const material = await newMaterial(10);
    const body = { projectId: project.id, materialId: material.id, quantity: 1 };
    const outsider = await addEngineer(env, org, 'mreq-outsider');
    expect((await requestMaterial(env, outsider.token, body)).status).toBe(404);
    expect((await requestMaterial(env, org.tokens.contractor, body)).status).toBe(403);
    expect((await env.http().post('/api/v1/material-requests').send(body)).status).toBe(401);
    expect((await stock(material.id)).reserved).toBe(0);
  });

  it('answers 404 for an unknown material or project and for another organization’s material', async () => {
    const material = await newMaterial(10);
    const ghost = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    expect(
      (
        await requestMaterial(env, org.tokens.siteEngineer, {
          projectId: project.id,
          materialId: ghost,
          quantity: 1,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await requestMaterial(env, org.tokens.siteEngineer, {
          projectId: ghost,
          materialId: material.id,
          quantity: 1,
        })
      ).status,
    ).toBe(404);
    const theirs = await createMaterial(env, other.tokens.orgAdmin, { onHand: 10 });
    expect(
      (
        await requestMaterial(env, org.tokens.siteEngineer, {
          projectId: project.id,
          materialId: theirs.id,
          quantity: 1,
        })
      ).status,
    ).toBe(404);
  });

  it('refuses requests for a closed project', async () => {
    const closed = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
    await env
      .http()
      .patch(`/api/v1/projects/${closed.id}`)
      .set(bearer(org.tokens.projectManager))
      .send({ version: 1, status: 'CANCELLED' });
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: closed.id,
      materialId: material.id,
      quantity: 1,
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PROJECT_CLOSED');
  });
});

describe('the headline scenario: two engineers, the same limited stock', () => {
  it('two engineers request 8 of 10 units for different projects at the same moment: exactly one gets it', async () => {
    const material = await newMaterial(10);
    const second = await addEngineer(env, org, 'mreq-engineer-two');
    const projectOne = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id], {
      name: 'Tower One',
    });
    const projectTwo = await createProjectWithEngineers(env, org, [second.user.id], {
      name: 'Tower Two',
    });

    const [first, secondResult] = await Promise.all([
      requestMaterial(env, org.tokens.siteEngineer, {
        projectId: projectOne.id,
        materialId: material.id,
        quantity: 8,
      }),
      requestMaterial(env, second.token, {
        projectId: projectTwo.id,
        materialId: material.id,
        quantity: 8,
      }),
    ]);

    expect([first.status, secondResult.status].sort()).toEqual([201, 422]);
    const loser = first.status === 422 ? first : secondResult;
    expect(loser.body.error).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: { available: 2, requested: 8 },
    });

    expect(await stock(material.id)).toMatchObject({ onHand: 10, reserved: 8 });
    expect(await requestRows({ materialId: material.id })).toBe(1); // the loser left nothing behind
    // One approval exists, for the request that won; the loser opened none.
    expect(await approvalRows({ projectId: { $in: [projectOne.id, projectTwo.id] } })).toBe(1);
    expect(await consistent(material.id)).toBe(true);
  });

  it('twenty engineers each ask for one unit of ten at once: ten succeed, ten are refused, nothing is lost', async () => {
    const material = await newMaterial(10);
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        requestMaterial(env, org.tokens.siteEngineer, {
          projectId: project.id,
          materialId: material.id,
          quantity: 1,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(
      results.filter((r) => r.status === 422 && r.body.error.code === 'INSUFFICIENT_STOCK'),
    ).toHaveLength(10);
    expect(await stock(material.id)).toMatchObject({ onHand: 10, reserved: 10 });
    expect(await requestRows({ materialId: material.id })).toBe(10);
    expect(await consistent(material.id)).toBe(true);
  });

  it('after a rejection the freed stock can be requested again', async () => {
    const material = await newMaterial(5);
    const first = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 5,
    });
    expect(
      (
        await requestMaterial(env, org.tokens.siteEngineer, {
          projectId: project.id,
          materialId: material.id,
          quantity: 1,
        })
      ).status,
    ).toBe(422);
    await decide(
      env,
      org.tokens.projectManager,
      first.body.approvalId,
      'REJECT',
      'Not needed this week',
    );
    expect(
      (
        await requestMaterial(env, org.tokens.siteEngineer, {
          projectId: project.id,
          materialId: material.id,
          quantity: 5,
        })
      ).status,
    ).toBe(201);
    expect(await consistent(material.id)).toBe(true);
  });
});

describe('retrying a request (idempotency)', () => {
  it('returns the original request for a repeated key, and reserves only once', async () => {
    const material = await newMaterial(20);
    const key = newKey();
    const body = { projectId: project.id, materialId: material.id, quantity: 6 };
    const first = await requestMaterial(env, org.tokens.siteEngineer, body, key);
    const second = await requestMaterial(env, org.tokens.siteEngineer, body, key);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.id).toBe(first.body.id);
    expect((await stock(material.id)).reserved).toBe(6);
    expect(await requestRows({ materialId: material.id })).toBe(1);
  });

  it('five simultaneous retries with one key create exactly one request and one reservation', async () => {
    const material = await newMaterial(20);
    const key = newKey();
    const body = { projectId: project.id, materialId: material.id, quantity: 4 };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => requestMaterial(env, org.tokens.siteEngineer, body, key)),
    );
    expect(results.every((r) => [200, 201].includes(r.status))).toBe(true);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await requestRows({ materialId: material.id })).toBe(1);
    expect(await stock(material.id)).toMatchObject({ reserved: 4 });
    expect(await consistent(material.id)).toBe(true);
  });

  it('refuses a key reused for a different request, or by a different person', async () => {
    const material = await newMaterial(20);
    const key = newKey();
    const body = { projectId: project.id, materialId: material.id, quantity: 2 };
    await requestMaterial(env, org.tokens.siteEngineer, body, key);
    const changed = await requestMaterial(
      env,
      org.tokens.siteEngineer,
      { ...body, quantity: 3 },
      key,
    );
    expect(changed.status).toBe(422);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    const someoneElse = await requestMaterial(env, org.tokens.projectManager, body, key);
    expect(someoneElse.status).toBe(422);
    expect((await stock(material.id)).reserved).toBe(2);
  });

  it('rejects malformed keys', async () => {
    const material = await newMaterial(5);
    const body = { projectId: project.id, materialId: material.id, quantity: 1 };
    for (const key of ['has space', 'x'.repeat(256), '']) {
      const res = await requestMaterial(env, org.tokens.siteEngineer, body, key);
      expect(res.status, JSON.stringify(key)).toBe(400);
    }
  });

  it('the same key in another organization is a different request', async () => {
    const material = await newMaterial(5);
    const theirs = await createMaterial(env, other.tokens.orgAdmin, { onHand: 5 });
    const theirProject = await createProjectWithEngineers(env, other, [
      other.users.siteEngineer.id,
    ]);
    const key = newKey();
    expect(
      (
        await requestMaterial(
          env,
          org.tokens.siteEngineer,
          { projectId: project.id, materialId: material.id, quantity: 1 },
          key,
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await requestMaterial(
          env,
          other.tokens.siteEngineer,
          { projectId: theirProject.id, materialId: theirs.id, quantity: 1 },
          key,
        )
      ).status,
    ).toBe(201);
  });
});

describe('after the decision', () => {
  it('approval keeps the reservation; rejection releases it exactly once even when attempted twice at once', async () => {
    const material = await newMaterial(10);
    const approved = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 3,
    });
    await decide(env, org.tokens.projectManager, approved.body.approvalId, 'APPROVE');
    expect(await stock(material.id)).toMatchObject({ reserved: 3 });

    const rejected = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 4,
    });
    expect(await stock(material.id)).toMatchObject({ reserved: 7 });
    const results = await Promise.all([
      decide(
        env,
        org.tokens.projectManager,
        rejected.body.approvalId,
        'REJECT',
        'Not today, sorry',
      ),
      decide(env, org.tokens.orgAdmin, rejected.body.approvalId, 'REJECT', 'Not today either'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(material.id)).toMatchObject({ reserved: 3 });
    const releases = await env.container.repositories.movements.findMany(scope(), {
      materialId: material.id,
      type: 'RELEASE',
    });
    expect(releases).toHaveLength(1);
    expect(await consistent(material.id)).toBe(true);
  });

  it('the requester can cancel a pending request and the stock returns; others cannot', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 4,
    });
    const colleague = await addEngineer(env, org, 'mreq-colleague');
    await env
      .http()
      .put(`/api/v1/projects/${project.id}/team`)
      .set(bearer(org.tokens.projectManager))
      .send({
        version: (await env.http().get(`/api/v1/projects/${project.id}`).set(admin())).body.version,
        team: [
          { userId: org.users.projectManager.id, projectRole: 'MANAGER' },
          { userId: org.users.siteEngineer.id, projectRole: 'ENGINEER' },
          { userId: colleague.user.id, projectRole: 'ENGINEER' },
        ],
      });
    expect(
      (
        await env
          .http()
          .post(`/api/v1/material-requests/${res.body.id}/cancel`)
          .set(bearer(colleague.token))
      ).status,
    ).toBe(403);

    const cancelled = await env
      .http()
      .post(`/api/v1/material-requests/${res.body.id}/cancel`)
      .set(bearer(org.tokens.siteEngineer));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(await stock(material.id)).toMatchObject({ reserved: 0 });
    expect(
      (await env.http().get(`/api/v1/approvals/${res.body.approvalId}`).set(admin())).body.status,
    ).toBe('CANCELLED');
    expect(
      (
        await env
          .http()
          .post(`/api/v1/material-requests/${res.body.id}/cancel`)
          .set(bearer(org.tokens.siteEngineer))
      ).status,
    ).toBe(409);
    expect(await consistent(material.id)).toBe(true);
  });

  it('an inventory manager can take back an approved request that has not been handed out', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 4,
    });
    await decide(env, org.tokens.projectManager, res.body.approvalId, 'APPROVE');
    const cancelled = await env
      .http()
      .post(`/api/v1/material-requests/${res.body.id}/cancel`)
      .set(bearer(org.tokens.projectManager));
    expect(cancelled.status).toBe(200);
    expect(await stock(material.id)).toMatchObject({ reserved: 0 });
  });
});

describe('issuing stock', () => {
  it('takes the units out of stock, closes the reservation and books the cost on the project, once', async () => {
    const material = await newMaterial(20, { unitCost: 250.5 });
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 6,
    });
    await decide(env, org.tokens.projectManager, res.body.approvalId, 'APPROVE');

    const issued = await env
      .http()
      .post(`/api/v1/material-requests/${res.body.id}/issue`)
      .set(bearer(org.tokens.projectManager));
    expect(issued.status).toBe(200);
    expect(issued.body).toMatchObject({ status: 'ISSUED' });
    expect(issued.body.issuedAt).not.toBeNull();
    expect(await stock(material.id)).toMatchObject({ onHand: 14, reserved: 0 });

    const expenses = await env.container.repositories.expenses.findMany(scope(), {
      sourceId: res.body.id,
    });
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({
      projectId: project.id,
      category: 'MATERIAL',
      amount: 1503,
      sourceType: 'MATERIAL_REQUEST',
    });
    expect(await consistent(material.id)).toBe(true);
  });

  it('two simultaneous issue attempts hand out the stock once and book the cost once', async () => {
    const material = await newMaterial(20, { unitCost: 100 });
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 5,
    });
    await decide(env, org.tokens.projectManager, res.body.approvalId, 'APPROVE');
    const results = await Promise.all([
      env
        .http()
        .post(`/api/v1/material-requests/${res.body.id}/issue`)
        .set(bearer(org.tokens.projectManager)),
      env.http().post(`/api/v1/material-requests/${res.body.id}/issue`).set(admin()),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(material.id)).toMatchObject({ onHand: 15, reserved: 0 });
    expect(
      await env.container.repositories.expenses.count(scope(), { sourceId: res.body.id }),
    ).toBe(1);
    expect(await consistent(material.id)).toBe(true);
  });

  it('only inventory managers may issue, and only approved requests', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 2,
    });
    await decide(env, org.tokens.projectManager, res.body.approvalId, 'APPROVE');
    expect(
      (
        await env
          .http()
          .post(`/api/v1/material-requests/${res.body.id}/issue`)
          .set(bearer(org.tokens.siteEngineer))
      ).status,
    ).toBe(403);
    expect(
      (
        await env
          .http()
          .post(`/api/v1/material-requests/${res.body.id}/issue`)
          .set(bearer(org.tokens.contractor))
      ).status,
    ).toBe(403);
    await env.http().post(`/api/v1/material-requests/${res.body.id}/issue`).set(admin());
    const again = await env
      .http()
      .post(`/api/v1/material-requests/${res.body.id}/issue`)
      .set(admin());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REQUEST_NOT_APPROVED');
    expect((await stock(material.id)).onHand).toBe(8);
  });
});

describe('reading requests', () => {
  it('lists with filters, shows engineers only their projects, and never leaks across organizations', async () => {
    const fresh = await createOrgWithUsers(env, 'mreq-list');
    const mine = await createProjectWithEngineers(env, fresh, [fresh.users.siteEngineer.id], {
      name: 'Mine',
    });
    const theirs = await createProjectWithEngineers(env, fresh, [], { name: 'Not mine' });
    const m1 = await createMaterial(env, fresh.tokens.orgAdmin, { onHand: 100 });
    const m2 = await createMaterial(env, fresh.tokens.orgAdmin, { onHand: 100 });
    const ask = (token: string, projectId: string, materialId: string, quantity: number) =>
      requestMaterial(env, token, { projectId, materialId, quantity });
    const a = await ask(fresh.tokens.siteEngineer, mine.id, m1.id, 1);
    await ask(fresh.tokens.siteEngineer, mine.id, m2.id, 2);
    const hidden = await ask(fresh.tokens.projectManager, theirs.id, m1.id, 3);
    await decide(env, fresh.tokens.projectManager, a.body.approvalId, 'APPROVE');

    const engineer = bearer(fresh.tokens.siteEngineer);
    const list = await env.http().get('/api/v1/material-requests?limit=100').set(engineer);
    expect(list.body.data.some((r: any) => r.id === hidden.body.id)).toBe(false);
    expect(list.body.total).toBe(2);
    expect(
      (await env.http().get(`/api/v1/material-requests/${hidden.body.id}`).set(engineer)).status,
    ).toBe(404);
    expect(
      (await env.http().get(`/api/v1/material-requests?projectId=${theirs.id}`).set(engineer))
        .status,
    ).toBe(404);

    const asAdmin = bearer(fresh.tokens.orgAdmin);
    expect(
      (await env.http().get('/api/v1/material-requests?limit=100').set(asAdmin)).body.total,
    ).toBe(3);
    expect(
      (await env.http().get(`/api/v1/material-requests?materialId=${m2.id}`).set(asAdmin)).body
        .total,
    ).toBe(1);
    expect(
      (
        await env
          .http()
          .get('/api/v1/material-requests?mine=true')
          .set(bearer(fresh.tokens.projectManager))
      ).body.total,
    ).toBe(1);
    expect(
      (await env.http().get('/api/v1/material-requests?status=PENDING').set(asAdmin)).body.total,
    ).toBe(2);
    expect(
      (await env.http().get('/api/v1/material-requests?status=APPROVED').set(asAdmin)).body.total,
    ).toBe(1);

    const foreign = bearer(other.tokens.orgAdmin);
    expect(
      (await env.http().get(`/api/v1/material-requests/${a.body.id}`).set(foreign)).status,
    ).toBe(404);
    expect(
      (await env.http().get('/api/v1/material-requests?limit=100').set(foreign)).body.data.some(
        (r: any) => r.id === a.body.id,
      ),
    ).toBe(false);
    expect(
      (await env.http().post(`/api/v1/material-requests/${a.body.id}/cancel`).set(foreign)).status,
    ).toBe(404);
  });

  it('closes the loop in the audit trail', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 1,
    });
    const rows = await env.container.repositories.audit.findMany(scope(), {
      resourceId: res.body.id,
    });
    expect(rows.map((r) => r.action)).toContain('materialRequest.created');
  });
});

describe('status changes are guarded at the database', () => {
  it('moves a request out of PENDING exactly once, even when ten attempts race', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 1,
    });
    const repo = env.container.repositories.materialRequests;
    const attempts = await Promise.all(
      Array.from({ length: 10 }, () =>
        repo.transition(scope(), res.body.id, ['PENDING'], { status: 'CANCELLED' }),
      ),
    );
    expect(attempts.filter((row) => row !== null)).toHaveLength(1);
    expect((await repo.findById(scope(), res.body.id))!.version).toBe(1);
  });

  it('refuses a transition from a status the request is not in', async () => {
    const material = await newMaterial(10);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 1,
    });
    const repo = env.container.repositories.materialRequests;
    expect(
      await repo.transition(scope(), res.body.id, ['APPROVED'], { status: 'ISSUED' }),
    ).toBeNull();
    expect((await repo.findById(scope(), res.body.id))!.status).toBe('PENDING');
    expect(
      await repo.transition(scope(), 'not-an-id', ['PENDING'], { status: 'CANCELLED' }),
    ).toBeNull();
  });
});
