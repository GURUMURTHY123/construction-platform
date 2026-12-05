import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createContractorWithWork,
  createMaterial,
  createOrgWithUsers,
  createProject,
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

const pm = () => bearer(org.tokens.projectManager);
const admin = () => bearer(org.tokens.orgAdmin);

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'bud-a');
  other = await createOrgWithUsers(env, 'bud-b');
});
afterAll(async () => {
  await env.close();
});

const expense = (token: string, body: Record<string, unknown>) =>
  env.http().post('/api/v1/expenses').set(bearer(token)).send(body);
const budgetOf = async (projectId: string, token = org.tokens.projectManager) =>
  (await env.http().get(`/api/v1/budget/projects/${projectId}`).set(bearer(token))).body;

describe('spending against the budget', () => {
  it('adds up manual expenses, issued materials and paid invoices by category', async () => {
    const project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id], {
      budget: 100_000,
    });
    await expense(org.tokens.projectManager, {
      projectId: project.id,
      category: 'LABOUR',
      amount: 12_000.5,
      description: 'Mason crew for a week',
    });
    await expense(org.tokens.projectManager, {
      projectId: project.id,
      category: 'EQUIPMENT',
      amount: 4000,
      description: 'Crane rental, two days',
    });

    const material = await createMaterial(env, org.tokens.orgAdmin, { onHand: 100, unitCost: 250 });
    const req = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 8,
    });
    await decide(env, org.tokens.projectManager, req.body.approvalId, 'APPROVE');
    await env.http().post(`/api/v1/material-requests/${req.body.id}/issue`).set(pm());

    const work = await createContractorWithWork(env, org, {
      projectId: project.id,
      agreedCost: 50_000,
    });
    const invoice = (
      await env.http().post('/api/v1/invoices').set(bearer(work.token)).send({
        assignmentId: work.assignment.id,
        amount: 15_000,
        description: 'Plumbing, first stage',
      })
    ).body;
    const submitted = (
      await env.http().post(`/api/v1/invoices/${invoice.id}/submit`).set(bearer(work.token))
    ).body;
    await decide(env, org.tokens.projectManager, submitted.approvalId, 'APPROVE');
    await env.http().post(`/api/v1/invoices/${invoice.id}/pay`).set(pm());

    const budget = await budgetOf(project.id);
    expect(budget).toMatchObject({
      projectId: project.id,
      budget: 100_000,
      actual: 33_000.5,
      remaining: 66_999.5,
      overBudget: false,
      byCategory: {
        LABOUR: 12_000.5,
        EQUIPMENT: 4000,
        MATERIAL: 2000,
        SUBCONTRACTOR: 15_000,
        OTHER: 0,
      },
    });
    expect(budget.utilization).toBeCloseTo(0.33, 2);
  });

  it('does not count materials that were only requested or invoices that were only approved', async () => {
    const project = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id], {
      budget: 50_000,
    });
    const material = await createMaterial(env, org.tokens.orgAdmin, { onHand: 100, unitCost: 100 });
    const req = await requestMaterial(env, org.tokens.siteEngineer, {
      projectId: project.id,
      materialId: material.id,
      quantity: 5,
    });
    await decide(env, org.tokens.projectManager, req.body.approvalId, 'APPROVE'); // approved, not issued
    expect((await budgetOf(project.id)).actual).toBe(0);
  });

  it('flags a project that has spent more than its budget, and the overview can show only those', async () => {
    const fresh = await createOrgWithUsers(env, 'bud-over');
    const as = bearer(fresh.tokens.orgAdmin);
    const small = await createProject(env, fresh.tokens.orgAdmin, {
      name: 'Small budget job',
      budget: 1000,
    });
    const big = await createProject(env, fresh.tokens.orgAdmin, {
      name: 'Big budget job',
      budget: 1_000_000,
    });
    await expense(fresh.tokens.orgAdmin, {
      projectId: small.id,
      category: 'LABOUR',
      amount: 1500,
      description: 'Overtime for the crew',
    });
    await expense(fresh.tokens.orgAdmin, {
      projectId: big.id,
      category: 'OTHER',
      amount: 10,
      description: 'Site tea and snacks',
    });

    const overall = await env.http().get('/api/v1/budget/projects').set(as);
    expect(overall.body.total).toBe(2);
    expect(overall.body.data[0]).toMatchObject({
      projectId: small.id,
      overBudget: true,
      remaining: -500,
      utilization: 1.5,
    });
    expect(overall.body.data[1]).toMatchObject({ projectId: big.id, overBudget: false });

    const only = await env.http().get('/api/v1/budget/projects?overBudget=true').set(as);
    expect(only.body.data.map((r: any) => r.projectId)).toEqual([small.id]);
    expect(only.body.total).toBe(1);
  });

  it('is exact with decimals: 0.1 + 0.2 is 0.3', async () => {
    const project = await createProjectWithEngineers(env, org, [], { budget: 100 });
    await expense(org.tokens.projectManager, {
      projectId: project.id,
      category: 'OTHER',
      amount: 0.1,
      description: 'First small cost',
    });
    await expense(org.tokens.projectManager, {
      projectId: project.id,
      category: 'OTHER',
      amount: 0.2,
      description: 'Second small cost',
    });
    expect((await budgetOf(project.id)).byCategory.OTHER).toBe(0.3);
  });

  it('shows a project with no spending as zero, never as an error', async () => {
    const project = await createProjectWithEngineers(env, org, [], { budget: 0 });
    expect(await budgetOf(project.id)).toMatchObject({
      actual: 0,
      utilization: 0,
      overBudget: false,
    });
  });
});

describe('who sees the budget', () => {
  it('is for admins and managers; engineers and contractors get 403', async () => {
    for (const token of [org.tokens.siteEngineer, org.tokens.contractor]) {
      expect((await env.http().get('/api/v1/budget/projects').set(bearer(token))).status).toBe(403);
      expect((await env.http().get('/api/v1/expenses').set(bearer(token))).status).toBe(403);
      expect(
        (
          await expense(token, {
            projectId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
            category: 'OTHER',
            amount: 1,
            description: 'Not allowed',
          })
        ).status,
      ).toBe(403);
    }
    expect((await env.http().get('/api/v1/budget/projects')).status).toBe(401);
  });

  it('shows a manager only the projects they are on, and 404 for others', async () => {
    const adminOnly = await createProject(env, org.tokens.orgAdmin, { name: 'Admin only budget' });
    const mine = await createProject(env, org.tokens.projectManager, { name: 'Manager budget' });
    const list = await env.http().get('/api/v1/budget/projects?limit=100').set(pm());
    const ids = list.body.data.map((r: any) => r.projectId);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(adminOnly.id);
    expect((await env.http().get(`/api/v1/budget/projects/${adminOnly.id}`).set(pm())).status).toBe(
      404,
    );
    expect(
      (await env.http().get(`/api/v1/budget/projects/${adminOnly.id}`).set(admin())).status,
    ).toBe(200);
  });

  it('never shows another organization’s budgets or expenses', async () => {
    const project = await createProject(env, org.tokens.orgAdmin, { name: 'Private budget' });
    await expense(org.tokens.orgAdmin, {
      projectId: project.id,
      category: 'LABOUR',
      amount: 500,
      description: 'Private labour cost',
    });
    const asOther = bearer(other.tokens.orgAdmin);
    expect(
      (await env.http().get(`/api/v1/budget/projects/${project.id}`).set(asOther)).status,
    ).toBe(404);
    expect(
      (await env.http().get('/api/v1/budget/projects?limit=100').set(asOther)).body.data.some(
        (r: any) => r.projectId === project.id,
      ),
    ).toBe(false);
    expect((await env.http().get('/api/v1/expenses?limit=100').set(asOther)).body.data).toEqual([]);
    expect(
      (
        await expense(other.tokens.orgAdmin, {
          projectId: project.id,
          category: 'OTHER',
          amount: 1,
          description: 'Cross organization',
        })
      ).status,
    ).toBe(404);
  });
});

describe('manual expenses', () => {
  it('records labour, equipment and other costs; material and subcontractor costs arrive on their own', async () => {
    const project = await createProject(env, org.tokens.orgAdmin);
    for (const category of ['LABOUR', 'EQUIPMENT', 'OTHER']) {
      const res = await expense(org.tokens.orgAdmin, {
        projectId: project.id,
        category,
        amount: 100,
        description: `A ${category} cost`,
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        category,
        amount: 100,
        sourceType: 'MANUAL',
        sourceId: null,
      });
    }
    for (const category of ['MATERIAL', 'SUBCONTRACTOR', 'NOPE']) {
      expect(
        (
          await expense(org.tokens.orgAdmin, {
            projectId: project.id,
            category,
            amount: 100,
            description: 'Not by hand',
          })
        ).status,
        category,
      ).toBe(400);
    }
  });

  it('validates amounts and descriptions, and rounds to two places', async () => {
    const project = await createProject(env, org.tokens.orgAdmin);
    for (const over of [
      { amount: 0 },
      { amount: -10 },
      { amount: 'ten' },
      { description: 'ab' },
      { projectId: 'bad' },
      { sourceType: 'MATERIAL_REQUEST' },
    ]) {
      const res = await expense(org.tokens.orgAdmin, {
        projectId: project.id,
        category: 'OTHER',
        amount: 10,
        description: 'A valid description',
        ...over,
      });
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
    expect(
      (
        await expense(org.tokens.orgAdmin, {
          projectId: project.id,
          category: 'OTHER',
          amount: 10.456,
          description: 'Rounded cost',
        })
      ).body.amount,
    ).toBe(10.46);
  });

  it('is refused on a cancelled project and on an unknown one', async () => {
    const project = await createProject(env, org.tokens.orgAdmin);
    await env
      .http()
      .patch(`/api/v1/projects/${project.id}`)
      .set(admin())
      .send({ version: 0, status: 'CANCELLED' });
    const res = await expense(org.tokens.orgAdmin, {
      projectId: project.id,
      category: 'OTHER',
      amount: 5,
      description: 'After cancelling',
    });
    expect(res.status).toBe(422);
    expect(
      (
        await expense(org.tokens.orgAdmin, {
          projectId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
          category: 'OTHER',
          amount: 5,
          description: 'Ghost project',
        })
      ).status,
    ).toBe(404);
  });

  it('lists with filters and pagination, newest first', async () => {
    const fresh = await createOrgWithUsers(env, 'bud-list');
    const as = bearer(fresh.tokens.orgAdmin);
    const a = await createProject(env, fresh.tokens.orgAdmin, { name: 'Alpha job' });
    const b = await createProject(env, fresh.tokens.orgAdmin, { name: 'Beta job' });
    for (let i = 0; i < 4; i++) {
      await expense(fresh.tokens.orgAdmin, {
        projectId: a.id,
        category: 'LABOUR',
        amount: 100 + i,
        description: `Labour ${i}`,
        incurredAt: `2026-03-0${i + 1}`,
      });
    }
    await expense(fresh.tokens.orgAdmin, {
      projectId: b.id,
      category: 'OTHER',
      amount: 5,
      description: 'Other job cost',
      incurredAt: '2026-04-01',
    });

    expect((await env.http().get('/api/v1/expenses?limit=100').set(as)).body.total).toBe(5);
    expect((await env.http().get(`/api/v1/expenses?projectId=${a.id}`).set(as)).body.total).toBe(4);
    expect((await env.http().get('/api/v1/expenses?category=OTHER').set(as)).body.total).toBe(1);
    expect(
      (await env.http().get('/api/v1/expenses?from=2026-03-03&to=2026-03-31').set(as)).body.total,
    ).toBe(2);
    const page = await env.http().get(`/api/v1/expenses?projectId=${a.id}&limit=3`).set(as);
    expect(page.body.data.map((e: any) => e.description)).toEqual([
      'Labour 3',
      'Labour 2',
      'Labour 1',
    ]);
    expect((await env.http().get('/api/v1/expenses?sort=secret:asc').set(as)).status).toBe(400);
    expect((await env.http().get('/api/v1/expenses?category=BAD').set(as)).status).toBe(400);
  });
});
