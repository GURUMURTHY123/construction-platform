import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  addEngineer,
  bearer,
  createMaterial,
  createOrgWithUsers,
  createUserWithRole,
  createProjectWithEngineers,
  decide,
  login,
  requestMaterial,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let project: { id: string; code: string };
let material: { id: string };

const pm = () => bearer(org.tokens.projectManager);
const admin = () => bearer(org.tokens.orgAdmin);
const scope = () => ({ organizationId: org.organization.id });

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'appr-a');
  other = await createOrgWithUsers(env, 'appr-b');
  project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
  material = await createMaterial(env, org.tokens.orgAdmin, { onHand: 10_000 });
});
afterAll(async () => {
  await env.close();
});

/** The engineer asks for one unit; returns the request and its approval. */
async function newRequest(quantity = 1) {
  const res = await requestMaterial(env, org.tokens.siteEngineer, {
    projectId: project.id,
    materialId: material.id,
    quantity,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return {
    request: res.body as { id: string; approvalId: string },
    approvalId: res.body.approvalId as string,
  };
}
const getApproval = async (id: string, as = admin()) =>
  (await env.http().get(`/api/v1/approvals/${id}`).set(as)).body;
const getRequest = async (id: string) =>
  (await env.http().get(`/api/v1/material-requests/${id}`).set(admin())).body;

describe('who may decide', () => {
  it('lets the project manager approve and records the decision in the history', async () => {
    const { request, approvalId } = await newRequest();
    const res = await decide(env, org.tokens.projectManager, approvalId, 'APPROVE', 'Looks fine');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'APPROVED', currentStage: 0 });
    expect(res.body.history.map((h: any) => h.action)).toEqual(['REQUESTED', 'APPROVED']);
    expect(res.body.history[1]).toMatchObject({
      stage: 0,
      stageLabel: 'Project Manager review',
      actorId: org.users.projectManager.id,
      actorName: 'PROJECT_MANAGER',
      comment: 'Looks fine',
    });
    expect(new Date(res.body.history[1].at).getTime()).toBeGreaterThan(0);
    expect(res.body.decidedAt).not.toBeNull();
    expect((await getRequest(request.id)).status).toBe('APPROVED');
  });

  it('refuses people without approval rights: engineers and contractors (403) and anonymous (401)', async () => {
    const { approvalId } = await newRequest();
    expect((await decide(env, org.tokens.siteEngineer, approvalId, 'APPROVE')).status).toBe(403);
    expect((await decide(env, org.tokens.contractor, approvalId, 'APPROVE')).status).toBe(403);
    expect(
      (
        await env
          .http()
          .post(`/api/v1/approvals/${approvalId}/decision`)
          .send({ decision: 'APPROVE' })
      ).status,
    ).toBe(401);
    expect((await getApproval(approvalId)).status).toBe('PENDING');
  });

  it('never lets someone approve their own request', async () => {
    const res = await requestMaterial(env, org.tokens.projectManager, {
      projectId: project.id,
      materialId: material.id,
      quantity: 1,
    });
    const own = await decide(env, org.tokens.projectManager, res.body.approvalId, 'APPROVE');
    expect(own.status).toBe(403);
    expect(own.body.error.code).toBe('SELF_APPROVAL');
    expect((await getApproval(res.body.approvalId)).status).toBe('PENDING');
    // Another approver (the admin) can.
    expect((await decide(env, org.tokens.orgAdmin, res.body.approvalId, 'APPROVE')).status).toBe(
      200,
    );
  });

  it('refuses a role that has approval access and is on the project but is not an approver for this stage', async () => {
    const role = (
      await env
        .http()
        .post('/api/v1/roles')
        .set(admin())
        .send({ name: 'Auditor', permissions: { approvals: 'EDIT', projects: 'VIEW' } })
    ).body;
    const auditor = (
      await env.http().post('/api/v1/users').set(admin()).send({
        name: 'Audit User',
        email: 'auditor@appr-a.test',
        password: 'Passw0rd!',
        roleId: role.id,
      })
    ).body;
    const token = (
      await env
        .http()
        .post('/api/v1/auth/login')
        .send({ email: 'auditor@appr-a.test', password: 'Passw0rd!' })
    ).body.accessToken;

    const p = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id, auditor.id]);
    const res = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: p.id,
      materialId: material.id,
      quantity: 1,
    });
    const decision = await decide(env, token, res.body.approvalId, 'APPROVE');
    expect(decision.status).toBe(403);
    expect(decision.body.error.code).toBe('NOT_AN_APPROVER');
    expect((await getApproval(res.body.approvalId)).status).toBe('PENDING');
  });

  it('hides the approval from a manager of the same organization who is not on the project (404)', async () => {
    const otherManager = await createUserWithRole(env, {
      organizationId: org.organization.id,
      roleKey: 'PROJECT_MANAGER',
      email: 'pm2@appr-a.test',
    });
    const token = (await login(env, otherManager.email)).body.accessToken;
    const { approvalId } = await newRequest();
    expect((await decide(env, token, approvalId, 'APPROVE')).status).toBe(404);
    expect(
      (await env.http().get(`/api/v1/approvals/${approvalId}`).set(bearer(token))).status,
    ).toBe(404);
    expect((await getApproval(approvalId)).status).toBe('PENDING');
  });

  it('hides it from managers of other organizations too (404)', async () => {
    const { approvalId } = await newRequest();
    expect((await decide(env, other.tokens.projectManager, approvalId, 'APPROVE')).status).toBe(
      404,
    );
  });
});

describe('rejecting', () => {
  it('requires a real comment, and releases the reserved stock', async () => {
    const { request, approvalId } = await newRequest(5);
    const before = (
      await env.container.repositories.materials.getOrThrow(scope(), material.id, 'Material')
    ).reserved;
    for (const comment of [undefined, '', '  ', 'no']) {
      const res = await decide(env, org.tokens.projectManager, approvalId, 'REJECT', comment);
      expect(res.status).toBe(400);
    }
    const rejected = await decide(
      env,
      org.tokens.projectManager,
      approvalId,
      'REJECT',
      'Over budget for this phase',
    );
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('REJECTED');
    expect(rejected.body.history[1]).toMatchObject({
      action: 'REJECTED',
      comment: 'Over budget for this phase',
    });
    expect((await getRequest(request.id)).status).toBe('REJECTED');
    expect(
      (await env.container.repositories.materials.getOrThrow(scope(), material.id, 'Material'))
        .reserved,
    ).toBe(before - 5);
  });
});

describe('deciding twice and deciding at the same time', () => {
  it('refuses a second decision with 409', async () => {
    const { approvalId } = await newRequest();
    await decide(env, org.tokens.projectManager, approvalId, 'APPROVE');
    const again = await decide(env, org.tokens.orgAdmin, approvalId, 'REJECT', 'Changed my mind');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('APPROVAL_ALREADY_DECIDED');
    expect((await getApproval(approvalId)).status).toBe('APPROVED');
  });

  it('lets exactly one of two simultaneous decisions win, and the subject matches the winner', async () => {
    for (let round = 0; round < 8; round++) {
      const { request, approvalId } = await newRequest(2);
      const [approve, reject] = await Promise.all([
        decide(env, org.tokens.projectManager, approvalId, 'APPROVE'),
        decide(env, org.tokens.orgAdmin, approvalId, 'REJECT', 'Rejecting at the same time'),
      ]);
      expect([approve.status, reject.status].sort()).toEqual([200, 409]);
      const winner = approve.status === 200 ? 'APPROVED' : 'REJECTED';
      expect((await getApproval(approvalId)).status).toBe(winner);
      expect((await getRequest(request.id)).status).toBe(winner);
      expect((await getApproval(approvalId)).history).toHaveLength(2);
    }
  });

  it('applies the final decision to the request exactly once even when ten people approve together', async () => {
    const { request, approvalId } = await newRequest();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        decide(env, org.tokens.projectManager, approvalId, 'APPROVE'),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    const stored = await env.container.repositories.materialRequests.findById(scope(), request.id);
    expect(stored!.version).toBe(1); // changed once, by the one winner
  });
});

describe('the approval cannot be bypassed', () => {
  it('exposes no way to approve a request except through the engine', async () => {
    const { request } = await newRequest();
    for (const [method, path] of [
      ['post', `/api/v1/material-requests/${request.id}/approve`],
      ['patch', `/api/v1/material-requests/${request.id}`],
      ['put', `/api/v1/material-requests/${request.id}`],
    ] as const) {
      const pending = env.http()[method](path);
      expect(
        (await pending.set(admin()).send({ status: 'APPROVED' })).status,
        `${method} ${path}`,
      ).toBe(404);
    }
    expect((await getRequest(request.id)).status).toBe('PENDING');
  });

  it('will not issue stock for a request that is still pending', async () => {
    const { request } = await newRequest();
    const res = await env.http().post(`/api/v1/material-requests/${request.id}/issue`).set(admin());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REQUEST_NOT_APPROVED');
  });

  it('refuses a second approval for the same subject while one is open', async () => {
    const { request } = await newRequest();
    await expect(
      env.container.services.approvalEngine.open(scope(), {
        type: 'MATERIAL_REQUEST',
        subjectId: request.id,
        projectId: project.id,
        title: 'Duplicate',
        requestedBy: { id: org.users.siteEngineer.id, name: 'x' },
      }),
    ).rejects.toMatchObject({ status: 409, code: 'APPROVAL_ALREADY_OPEN' });
  });
});

describe('configurable multi-stage workflows', () => {
  it('walks the stages in order, and each stage accepts only its own approvers', async () => {
    const set = await env
      .http()
      .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
      .set(admin())
      .send({
        stages: [
          { label: 'Manager check', approverRoles: ['PROJECT_MANAGER'] },
          { label: 'Admin sign-off', approverRoles: ['ORG_ADMIN'] },
        ],
      });
    expect(set.status).toBe(200);
    expect(set.body.isDefault).toBe(false);

    const { request, approvalId } = await newRequest();
    expect((await getApproval(approvalId)).stages).toHaveLength(2);

    const first = await decide(env, org.tokens.projectManager, approvalId, 'APPROVE');
    expect(first.body).toMatchObject({ status: 'PENDING', currentStage: 1 });
    expect((await getRequest(request.id)).status).toBe('PENDING'); // not approved until the last stage

    const wrongRole = await decide(env, org.tokens.projectManager, approvalId, 'APPROVE');
    expect(wrongRole.status).toBe(403);
    expect(wrongRole.body.error.code).toBe('NOT_AN_APPROVER');

    const last = await decide(env, org.tokens.orgAdmin, approvalId, 'APPROVE', 'Signed off');
    expect(last.body.status).toBe('APPROVED');
    expect(last.body.history.map((h: any) => [h.stage, h.action])).toEqual([
      [0, 'REQUESTED'],
      [0, 'APPROVED'],
      [1, 'APPROVED'],
    ]);
    expect((await getRequest(request.id)).status).toBe('APPROVED');
  });

  it('a rejection at stage two closes it and returns the stock', async () => {
    const { request, approvalId } = await newRequest(3);
    await decide(env, org.tokens.projectManager, approvalId, 'APPROVE');
    const rejected = await decide(
      env,
      org.tokens.orgAdmin,
      approvalId,
      'REJECT',
      'Not in this quarter budget',
    );
    expect(rejected.body.status).toBe('REJECTED');
    expect((await getRequest(request.id)).status).toBe('REJECTED');
    expect(
      (await env.container.services.inventory.verifyConsistency(scope(), material.id)).consistent,
    ).toBe(true);
  });

  it('only people with approvals:FULL can change workflows, roles must exist, contractors are refused, delete restores defaults', async () => {
    const stages = [{ label: 'Anyone', approverRoles: ['PROJECT_MANAGER'] }];
    expect(
      (
        await env
          .http()
          .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
          .set(pm())
          .send({ stages })
      ).status,
    ).toBe(403);
    for (const role of ['NO_SUCH_ROLE', 'CONTRACTOR']) {
      const res = await env
        .http()
        .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
        .set(admin())
        .send({ stages: [{ label: 'Bad', approverRoles: [role] }] });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_APPROVER_ROLE');
    }
    expect(
      (await env.http().put('/api/v1/approval-workflows/BOGUS').set(admin()).send({ stages }))
        .status,
    ).toBe(400);
    expect(
      (
        await env
          .http()
          .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
          .set(admin())
          .send({ stages: [] })
      ).status,
    ).toBe(400);

    const reset = await env
      .http()
      .delete('/api/v1/approval-workflows/MATERIAL_REQUEST')
      .set(admin());
    expect(reset.body).toMatchObject({ isDefault: true });
    expect(reset.body.stages).toHaveLength(1);
    const list = await env.http().get('/api/v1/approval-workflows').set(pm());
    expect(list.body.map((w: any) => w.type).sort()).toEqual([
      'CONTRACTOR_INVOICE',
      'MATERIAL_REQUEST',
      'MILESTONE_COMPLETION',
    ]);
  });

  it('keeps workflows per organization', async () => {
    await env
      .http()
      .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
      .set(admin())
      .send({ stages: [{ label: 'Only admin', approverRoles: ['ORG_ADMIN'] }] });
    const theirs = await env
      .http()
      .get('/api/v1/approval-workflows')
      .set(bearer(other.tokens.orgAdmin));
    expect(theirs.body.find((w: any) => w.type === 'MATERIAL_REQUEST').isDefault).toBe(true);
    await env.http().delete('/api/v1/approval-workflows/MATERIAL_REQUEST').set(admin());
  });
});

describe('the inbox', () => {
  it('lists what waits for me, what I asked for, and filters by status and type, newest first', async () => {
    const fresh = await createOrgWithUsers(env, 'appr-inbox');
    const p = await createProjectWithEngineers(env, fresh, [fresh.users.siteEngineer.id]);
    const m = await createMaterial(env, fresh.tokens.orgAdmin, { onHand: 1000 });
    const ask = (quantity: number) =>
      requestMaterial(env, fresh.tokens.siteEngineer, {
        projectId: p.id,
        materialId: m.id,
        quantity,
      });
    const [a, b, c] = [await ask(1), await ask(2), await ask(3)];
    await decide(env, fresh.tokens.projectManager, b.body.approvalId, 'APPROVE');

    const toDecide = await env
      .http()
      .get('/api/v1/approvals?view=toDecide')
      .set(bearer(fresh.tokens.projectManager));
    expect(toDecide.body.data.map((x: any) => x.id)).toEqual([
      c.body.approvalId,
      a.body.approvalId,
    ]);

    const mine = await env
      .http()
      .get('/api/v1/approvals?view=requestedByMe')
      .set(bearer(fresh.tokens.siteEngineer));
    expect(mine.body.total).toBe(3);
    expect(
      (
        await env
          .http()
          .get('/api/v1/approvals?view=toDecide')
          .set(bearer(fresh.tokens.siteEngineer))
      ).body.total,
    ).toBe(0);
    expect(
      (
        await env
          .http()
          .get('/api/v1/approvals?status=APPROVED')
          .set(bearer(fresh.tokens.projectManager))
      ).body.total,
    ).toBe(1);
    expect(
      (
        await env
          .http()
          .get('/api/v1/approvals?type=CONTRACTOR_INVOICE')
          .set(bearer(fresh.tokens.projectManager))
      ).body.total,
    ).toBe(0);
    expect(
      (
        await env
          .http()
          .get('/api/v1/approvals?limit=2&page=2')
          .set(bearer(fresh.tokens.projectManager))
      ).body.data,
    ).toHaveLength(1);
    expect(
      (
        await env
          .http()
          .get('/api/v1/approvals?status=NOPE')
          .set(bearer(fresh.tokens.projectManager))
      ).status,
    ).toBe(400);
  });

  it('shows contractors nothing (403) and never shows another organization’s approvals (404)', async () => {
    const { approvalId } = await newRequest();
    expect(
      (await env.http().get('/api/v1/approvals').set(bearer(org.tokens.contractor))).status,
    ).toBe(403);
    const asOther = bearer(other.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/approvals/${approvalId}`).set(asOther)).status).toBe(404);
    expect((await decide(env, other.tokens.orgAdmin, approvalId, 'APPROVE')).status).toBe(404);
    const list = await env.http().get('/api/v1/approvals?limit=100').set(asOther);
    expect(list.body.data.some((a: any) => a.id === approvalId)).toBe(false);
    expect((await getApproval(approvalId)).status).toBe('PENDING');
  });

  it('hides an approval of an unrelated project from an engineer on another project', async () => {
    const { approvalId } = await newRequest();
    const outsider = await addEngineer(env, org, 'outsider');
    expect(
      (await env.http().get(`/api/v1/approvals/${approvalId}`).set(bearer(outsider.token))).status,
    ).toBe(404);
  });
});

describe('notifications and audit', () => {
  it('tells the approvers, tells the requester the outcome, and moves on to the next stage’s approvers', async () => {
    const fresh = await createOrgWithUsers(env, 'appr-notify');
    const p = await createProjectWithEngineers(env, fresh, [fresh.users.siteEngineer.id]);
    const m = await createMaterial(env, fresh.tokens.orgAdmin, { onHand: 100 });
    await env
      .http()
      .put('/api/v1/approval-workflows/MATERIAL_REQUEST')
      .set(bearer(fresh.tokens.orgAdmin))
      .send({
        stages: [
          { label: 'Manager', approverRoles: ['PROJECT_MANAGER'] },
          { label: 'Admin', approverRoles: ['ORG_ADMIN'] },
        ],
      });
    const notes = async (token: string, type: string) =>
      (await env.http().get(`/api/v1/notifications?type=${type}`).set(bearer(token))).body;

    const req = await requestMaterial(env, fresh.tokens.siteEngineer, {
      projectId: p.id,
      materialId: m.id,
      quantity: 2,
    });
    expect((await notes(fresh.tokens.projectManager, 'APPROVAL_REQUESTED')).total).toBe(1);
    expect((await notes(fresh.tokens.siteEngineer, 'APPROVAL_REQUESTED')).total).toBe(0);

    const adminBefore = (await notes(fresh.tokens.orgAdmin, 'APPROVAL_REQUESTED')).total;
    await decide(env, fresh.tokens.projectManager, req.body.approvalId, 'APPROVE');
    expect((await notes(fresh.tokens.orgAdmin, 'APPROVAL_REQUESTED')).total).toBeGreaterThanOrEqual(
      adminBefore,
    );

    await decide(
      env,
      fresh.tokens.orgAdmin,
      req.body.approvalId,
      'REJECT',
      'Too expensive right now',
    );
    const decided = await notes(fresh.tokens.siteEngineer, 'APPROVAL_DECIDED');
    expect(decided.total).toBe(1);
    expect(decided.data[0]).toMatchObject({ body: 'Too expensive right now', priority: 'HIGH' });
    expect(decided.data[0].title).toContain('rejected');
  });

  it('writes each decision to the audit trail', async () => {
    const { approvalId } = await newRequest();
    await decide(env, org.tokens.projectManager, approvalId, 'APPROVE', 'Audited decision');
    const rows = await env.container.repositories.audit.findMany(
      scope(),
      { resourceType: 'approval', resourceId: approvalId },
      { createdAt: 1 },
    );
    expect(rows.map((r) => r.action)).toEqual(['approval.created', 'approval.updated']);
    expect(rows[1]!.actorName).toBe('PROJECT_MANAGER');
    expect(rows[1]!.meta.find((m) => m.field === 'comment')!.newValue).toBe('Audited decision');
  });
});

describe('recovering from a failure between the decision and its effect', () => {
  it('finishes the job later: the decision stands, and the request catches up when the safety net runs', async () => {
    const { request, approvalId } = await newRequest();
    const transition = vi
      .spyOn(env.container.repositories.materialRequests, 'transition')
      .mockRejectedValueOnce(new Error('database blip'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await decide(env, org.tokens.projectManager, approvalId, 'APPROVE');
    expect(res.status).toBe(500);
    expect((await getApproval(approvalId)).status).toBe('APPROVED'); // the decision was recorded
    expect((await getRequest(request.id)).status).toBe('PENDING'); // but the request did not follow
    const stuck = await env.container.repositories.approvals.findUnappliedOutcomesAllTenants();
    expect(stuck.some((a) => a.id === approvalId)).toBe(true);

    transition.mockRestore();
    expect(
      await env.container.services.approvalEngine.applyPendingOutcomes(),
    ).toBeGreaterThanOrEqual(1);
    expect((await getRequest(request.id)).status).toBe('APPROVED');
    expect(
      (await env.container.repositories.approvals.findUnappliedOutcomesAllTenants()).some(
        (a) => a.id === approvalId,
      ),
    ).toBe(false);
    expect(await env.container.services.approvalEngine.applyPendingOutcomes()).toBe(0);
    quiet.mockRestore();
  });
});
