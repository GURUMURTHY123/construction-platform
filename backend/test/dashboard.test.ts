import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createAssignment,
  createContractor,
  createOrgWithUsers,
  createProjectWithEngineers,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let empty: OrgFixture;
let p1: { id: string; code: string };
let p2: { id: string; code: string };

const PAST = new Date('2020-01-01');
const FUTURE = new Date('2999-01-01');
const scopeA = () => ({ organizationId: org.organization.id });
const get = (token: string, query = '') =>
  env.http().get(`/api/v1/dashboard${query}`).set(bearer(token));

const repos = () => env.container.repositories;

async function addTasks(
  scope: { organizationId: string },
  projectId: string,
  statuses: string[],
  creatorId: string,
) {
  let position = 1000;
  for (const status of statuses) {
    await repos().tasks.insert(scope, {
      projectId,
      milestoneId: null,
      title: `Task ${position}`,
      description: '',
      status,
      priority: 'MEDIUM',
      position: position++,
      dueDate: null,
      assigneeId: null,
      contractorId: null,
      dependsOn: [],
      completedAt: status === 'DONE' ? new Date() : null,
      createdBy: creatorId,
      version: 0,
    });
  }
}

const addExpense = (
  scope: { organizationId: string },
  projectId: string,
  category: string,
  amount: number,
) =>
  repos().expenses.insert(scope, {
    projectId,
    category,
    amount,
    sourceType: 'MANUAL',
    sourceId: null,
    description: `${category} cost`,
    incurredAt: new Date(),
    createdBy: null,
  });

const addMilestone = (projectId: string, status: string, dueDate: Date) =>
  repos().milestones.insert(scopeA(), {
    projectId,
    phaseId: 'phase-not-needed',
    name: `Milestone ${status}`,
    dueDate,
    status,
    completedAt: status === 'COMPLETED' ? new Date() : null,
    approvalId: null,
  });

const addRequest = (projectId: string, status: string) =>
  repos().materialRequests.insert(scopeA(), {
    projectId,
    materialId: 'material-1',
    materialName: 'Cement',
    materialSku: 'CEM-1',
    quantity: 5,
    note: '',
    status,
    requestedBy: org.users.siteEngineer.id,
    requestedByName: 'Engineer',
    idempotencyKey: null,
    approvalId: null,
    decidedAt: null,
    issuedAt: null,
    version: 0,
  });

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'dash-a');
  other = await createOrgWithUsers(env, 'dash-b');
  empty = await createOrgWithUsers(env, 'dash-c');

  // The engineer is on project 1 only; the manager created both, so is on both.
  p1 = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id], {
    budget: 1_000_000,
  });
  p2 = await createProjectWithEngineers(env, org, [], { budget: 500_000 });
  await repos().projects.updatePlain(scopeA(), p1.id, { status: 'ACTIVE' });

  const creator = org.users.projectManager.id;
  await addTasks(scopeA(), p1.id, ['DONE', 'DONE', 'DONE', 'IN_PROGRESS', 'TODO', 'TODO'], creator);
  await addTasks(scopeA(), p2.id, ['DONE', 'REVIEW', 'TODO'], creator);

  await addExpense(scopeA(), p1.id, 'MATERIAL', 10_000.5);
  await addExpense(scopeA(), p1.id, 'LABOUR', 20_000);
  await addExpense(scopeA(), p2.id, 'MATERIAL', 5_000);
  await addExpense(scopeA(), p2.id, 'EQUIPMENT', 1_000);

  await addMilestone(p1.id, 'PENDING', PAST); // delayed
  await addMilestone(p1.id, 'COMPLETED', PAST); // done, so not delayed
  await addMilestone(p1.id, 'PENDING', FUTURE); // not due yet
  await addMilestone(p2.id, 'READY_FOR_REVIEW', PAST); // delayed

  await addRequest(p1.id, 'PENDING');
  await addRequest(p1.id, 'PENDING');
  await addRequest(p1.id, 'APPROVED');
  await addRequest(p2.id, 'PENDING');

  const a = await createContractor(env, org.tokens.projectManager);
  const b = await createContractor(env, org.tokens.projectManager);
  await createAssignment(env, org.tokens.projectManager, a.id, p1.id);
  await createAssignment(env, org.tokens.projectManager, a.id, p2.id);
  await createAssignment(env, org.tokens.projectManager, b.id, p2.id);

  // Another organization with plenty of its own data, which must never show up above.
  const scopeB = { organizationId: other.organization.id };
  const pb = await createProjectWithEngineers(env, other, [], { budget: 9_000_000 });
  await addTasks(scopeB, pb.id, ['DONE', 'DONE', 'TODO'], other.users.projectManager.id);
  await addExpense(scopeB, pb.id, 'LABOUR', 777_777);
});
afterAll(async () => {
  await env.close();
});

describe('the whole picture', () => {
  it('matches a hand-built fixture exactly (organization admin)', async () => {
    const res = await get(org.tokens.orgAdmin);
    expect(res.status).toBe(200);
    expect(res.body.projectId).toBeNull();
    expect(res.body.totals).toEqual({
      projects: 2,
      activeSites: 1,
      contractors: 2,
      pendingTasks: 5,
      delayedMilestones: 2,
      pendingMaterialRequests: 3,
      estimatedBudget: 1_500_000,
      actualExpenses: 36_000.5,
      overallProgress: 44,
    });
  });

  it('shapes the chart series exactly', async () => {
    const { charts } = (await get(org.tokens.orgAdmin)).body;
    expect(charts.tasksByStatus).toEqual([
      { status: 'TODO', count: 3 },
      { status: 'IN_PROGRESS', count: 1 },
      { status: 'REVIEW', count: 1 },
      { status: 'DONE', count: 4 },
    ]);
    expect(charts.expensesByCategory).toEqual([
      { category: 'LABOUR', amount: 20_000 },
      { category: 'MATERIAL', amount: 15_000.5 },
      { category: 'EQUIPMENT', amount: 1_000 },
      { category: 'SUBCONTRACTOR', amount: 0 },
      { category: 'OTHER', amount: 0 },
    ]);
    expect(charts.budgetByProject).toEqual([
      expect.objectContaining({ projectId: p1.id, budget: 1_000_000, actual: 30_000.5 }),
      expect.objectContaining({ projectId: p2.id, budget: 500_000, actual: 6_000 }),
    ]);
    expect(charts.progressByProject).toEqual([
      expect.objectContaining({ projectId: p1.id, progress: 50, doneTasks: 3, totalTasks: 6 }),
      expect.objectContaining({ projectId: p2.id, progress: 33, doneTasks: 1, totalTasks: 3 }),
    ]);
  });

  it('is identical for the project manager, who is on both projects', async () => {
    const admin = (await get(org.tokens.orgAdmin)).body;
    const manager = (await get(org.tokens.projectManager)).body;
    expect(manager.totals).toEqual(admin.totals);
  });
});

describe('narrowing to one project', () => {
  it('changes every number', async () => {
    const res = await get(org.tokens.orgAdmin, `?projectId=${p1.id}`);
    expect(res.status).toBe(200);
    expect(res.body.projectId).toBe(p1.id);
    expect(res.body.totals).toEqual({
      projects: 1,
      activeSites: 1,
      contractors: 1,
      pendingTasks: 3,
      delayedMilestones: 1,
      pendingMaterialRequests: 2,
      estimatedBudget: 1_000_000,
      actualExpenses: 30_000.5,
      overallProgress: 50,
    });
    expect(res.body.charts.progressByProject).toHaveLength(1);
    expect(res.body.charts.budgetByProject).toHaveLength(1);
  });

  it('reports a quiet project as zeros, not errors', async () => {
    const quiet = await createProjectWithEngineers(env, org, []);
    const res = await get(org.tokens.orgAdmin, `?projectId=${quiet.id}`);
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({
      pendingTasks: 0,
      delayedMilestones: 0,
      contractors: 0,
      actualExpenses: 0,
      overallProgress: 0,
    });
  });

  it('rejects a malformed project id', async () => {
    expect((await get(org.tokens.orgAdmin, '?projectId=nope')).status).toBe(400);
  });
});

describe('who sees what', () => {
  it('limits an engineer to their own projects and hides money', async () => {
    const res = await get(org.tokens.siteEngineer);
    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      projects: 1,
      activeSites: 1,
      contractors: 1,
      pendingTasks: 3,
      delayedMilestones: 1,
      pendingMaterialRequests: 2,
      estimatedBudget: null,
      actualExpenses: null,
      overallProgress: 50,
    });
    expect(res.body.charts.budgetByProject).toEqual([]);
    expect(res.body.charts.expensesByCategory).toEqual([]);
  });

  it('answers 404 when an engineer asks about a project they are not on', async () => {
    expect((await get(org.tokens.siteEngineer, `?projectId=${p2.id}`)).status).toBe(404);
  });

  it('refuses contractors and signed-out callers', async () => {
    expect((await get(org.tokens.contractor)).status).toBe(403);
    expect((await env.http().get('/api/v1/dashboard')).status).toBe(401);
  });

  it('never mixes organizations', async () => {
    const mine = (await get(other.tokens.orgAdmin)).body;
    expect(mine.totals).toMatchObject({
      projects: 1,
      pendingTasks: 1,
      estimatedBudget: 9_000_000,
      actualExpenses: 777_777,
      overallProgress: 67,
      contractors: 0,
    });
    // Asking about another organization's project looks exactly like asking about nothing.
    expect((await get(other.tokens.orgAdmin, `?projectId=${p1.id}`)).status).toBe(404);
  });

  it('is all zeros for an organization with no data', async () => {
    const res = await get(empty.tokens.orgAdmin);
    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      projects: 0,
      activeSites: 0,
      contractors: 0,
      pendingTasks: 0,
      delayedMilestones: 0,
      pendingMaterialRequests: 0,
      estimatedBudget: 0,
      actualExpenses: 0,
      overallProgress: 0,
    });
    expect(res.body.charts.progressByProject).toEqual([]);
  });
});

describe('numbers follow the data', () => {
  it('a finished task and a new expense show up on the next request', async () => {
    const before = (await get(org.tokens.orgAdmin, `?projectId=${p2.id}`)).body.totals;
    await addTasks(scopeA(), p2.id, ['DONE'], org.users.projectManager.id);
    await addExpense(scopeA(), p2.id, 'OTHER', 250.25);
    const after = (await get(org.tokens.orgAdmin, `?projectId=${p2.id}`)).body.totals;
    expect(after.overallProgress).toBeGreaterThan(before.overallProgress);
    expect(after.pendingTasks).toBe(before.pendingTasks);
    expect(after.actualExpenses).toBe(6_250.25);
  });
});
