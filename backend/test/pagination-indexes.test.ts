import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createContractorWithWork,
  createOrgWithUsers,
  createProjectWithEngineers,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let projectIds: string[] = [];
let contractorToken: string;

const ROWS = 300;
const STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];

const model = (name: string) => mongoose.models[name]!;
const orgId = () => org.organization.id;
const get = (token: string, path: string) => env.http().get(`/api/v1${path}`).set(bearer(token));

/** Plain documents inserted straight into MongoDB: the point is volume, so the planner has a real choice. */
async function insertVolume() {
  const organizationId = orgId();
  const adminId = org.users.orgAdmin.id;
  const day = 24 * 60 * 60 * 1000;
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * day);
  const pick = <T>(list: T[], i: number) => list[i % list.length]!;

  await model('Project').insertMany(
    Array.from({ length: 60 }, (_, i) => ({
      organizationId,
      code: `BULK-${String(i).padStart(3, '0')}`,
      name: `Bulk project ${i}`,
      location: { address: `${i} Test Street`, city: pick(['Pune', 'Mumbai', 'Nashik'], i) },
      budget: 100_000 + i,
      startDate: at(0),
      expectedEndDate: at(300),
      status: pick(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED'], i),
      team: [{ userId: adminId, projectRole: 'MANAGER' }],
      version: 0,
      createdBy: adminId,
    })),
  );
  await model('Task').insertMany(
    Array.from({ length: ROWS }, (_, i) => ({
      organizationId,
      projectId: pick(projectIds, i),
      milestoneId: null,
      title: `Bulk task ${i}`,
      description: '',
      status: pick(STATUSES, i),
      priority: pick(['LOW', 'MEDIUM', 'HIGH', 'URGENT'], i),
      position: 1000 + i,
      dueDate: at(i % 20), // many equal due dates: a sort on it needs a tiebreaker
      assigneeId: i % 3 === 0 ? adminId : null,
      contractorId: null,
      dependsOn: [],
      completedAt: null,
      createdBy: adminId,
      version: 0,
    })),
  );
  await model('Material').insertMany(
    Array.from({ length: 120 }, (_, i) => ({
      organizationId,
      sku: `BULK-${i}`,
      name: `Bulk material ${i % 40}`,
      unit: 'PIECE',
      unitCost: 10 + i,
      onHand: 100,
      reserved: 0,
      reorderLevel: 20,
      supplier: `Supplier ${i % 7}`,
      version: 0,
      createdBy: adminId,
    })),
  );
  await model('Contractor').insertMany(
    Array.from({ length: 80 }, (_, i) => ({
      organizationId,
      name: `Bulk contractor ${i}`,
      company: `Company ${i % 10}`,
      trade: pick(['Plumbing', 'Electrical', 'Masonry'], i),
      email: `bulk${i}@vendors.test`,
      phone: '+91 90000 00000',
      status: i % 9 === 0 ? 'INACTIVE' : 'ACTIVE',
      userId: null,
      version: 0,
      createdBy: adminId,
    })),
  );
  await model('Document').insertMany(
    Array.from({ length: ROWS }, (_, i) => ({
      organizationId,
      projectId: pick(projectIds, i),
      taskId: null,
      category: pick(['BLUEPRINT', 'INVOICE', 'PHOTO', 'OTHER'], i),
      visibility: i % 2 ? 'CONTRACTOR' : 'INTERNAL',
      name: `bulk-${i % 25}.pdf`,
      mimeType: 'application/pdf',
      size: 100 + i,
      storageKey: `${organizationId}/x/${i}.pdf`,
      uploadedBy: adminId,
      uploadedByName: 'Admin',
    })),
  );
  await model('Notification').insertMany(
    Array.from({ length: 120 }, (_, i) => ({
      organizationId,
      userId: adminId,
      type: 'TASK_ASSIGNED',
      title: `Notice ${i}`,
      body: '',
      priority: 'LOW',
      resource: { type: 'task', id: 'x', projectId: null },
      readAt: i % 2 ? null : new Date(),
      dedupeKey: null,
    })),
  );
  await model('AuditLog').insertMany(
    Array.from({ length: ROWS }, (_, i) => ({
      organizationId,
      actorId: adminId,
      actorName: 'Admin',
      action: 'task.updated',
      resourceType: pick(['task', 'project', 'invoice'], i),
      resourceId: `r${i % 30}`,
      projectId: pick(projectIds, i),
      summary: `Change ${i}`,
      meta: [],
    })),
  );
  await model('Expense').insertMany(
    Array.from({ length: ROWS }, (_, i) => ({
      organizationId,
      projectId: pick(projectIds, i),
      category: pick(['LABOUR', 'MATERIAL', 'EQUIPMENT', 'OTHER'], i),
      amount: 50 + i,
      sourceType: 'MANUAL',
      sourceId: null,
      description: `Expense ${i}`,
      incurredAt: at(i),
      createdBy: adminId,
    })),
  );
  await model('Invoice').insertMany(
    Array.from({ length: 150 }, (_, i) => ({
      organizationId,
      number: `BULK-${i}`,
      projectId: pick(projectIds, i),
      contractorId: `c${i % 10}`,
      contractorName: 'Bulk contractor',
      assignmentId: `a${i % 20}`,
      amount: 100 + i,
      description: 'Bulk invoice',
      status: pick(['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'REJECTED'], i),
      approvalId: null,
      rejectionReason: '',
      reservationHeld: false,
      submittedAt: null,
      paidAt: null,
      version: 0,
      createdBy: adminId,
    })),
  );
  await model('MaterialRequest').insertMany(
    Array.from({ length: 150 }, (_, i) => ({
      organizationId,
      projectId: pick(projectIds, i),
      materialId: `m${i % 20}`,
      materialName: 'Cement',
      materialSku: 'CEM',
      quantity: 1 + (i % 9),
      note: '',
      status: pick(['PENDING', 'APPROVED', 'REJECTED', 'ISSUED'], i),
      requestedBy: adminId,
      requestedByName: 'Admin',
      idempotencyKey: null,
      approvalId: null,
      decidedAt: null,
      issuedAt: null,
      version: 0,
    })),
  );
  await model('Approval').insertMany(
    Array.from({ length: 150 }, (_, i) => ({
      organizationId,
      type: pick(['MATERIAL_REQUEST', 'CONTRACTOR_INVOICE', 'MILESTONE_COMPLETION'], i),
      subjectId: `s${i}`,
      projectId: pick(projectIds, i),
      title: `Approval ${i}`,
      description: '',
      amount: null,
      status: pick(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'], i),
      stages: [{ label: 'Manager', approverRoles: ['PROJECT_MANAGER'] }],
      currentStage: 0,
      currentApproverRoles: ['PROJECT_MANAGER'],
      requestedBy: adminId,
      requestedByName: 'Admin',
      history: [],
      outcomeApplied: true,
      version: 0,
      decidedAt: null,
    })),
  );
}

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'idx-a');
  const first = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id]);
  const second = await createProjectWithEngineers(env, org, []);
  projectIds = [first.id, second.id];
  contractorToken = (await createContractorWithWork(env, org, { projectId: first.id })).token;
  await insertVolume();
  // Make sure every index exists on the freshly created collections before measuring.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}, 60_000);
afterAll(async () => {
  await env.close();
});

/** Every paginated list, with a sort field that has many equal values. */
const LISTS: Array<{ name: string; path: string; sort?: string }> = [
  { name: 'projects', path: '/projects', sort: 'status' },
  { name: 'tasks', path: '/tasks', sort: 'dueDate' },
  { name: 'materials', path: '/materials', sort: 'name' },
  { name: 'documents', path: '/documents', sort: 'category' },
  { name: 'invoices', path: '/invoices', sort: 'createdAt' },
  { name: 'material requests', path: '/material-requests', sort: 'quantity' },
  { name: 'users', path: '/users', sort: 'name' },
  { name: 'contractors', path: '/contractors' },
  { name: 'approvals', path: '/approvals' },
  { name: 'notifications', path: '/notifications' },
  { name: 'audit log', path: '/audit-logs' },
  { name: 'expenses', path: `/expenses` },
];

describe('pagination rules apply to every list', () => {
  it.each(LISTS)('$name: refuses a limit above 100', async ({ path }) => {
    const sep = path.includes('?') ? '&' : '?';
    const res = await get(org.tokens.orgAdmin, `${path}${sep}limit=101`);
    expect(res.status).toBe(400);
  });

  it.each(LISTS)(
    '$name: a page past the end is empty but still reports the total',
    async ({ path }) => {
      const sep = path.includes('?') ? '&' : '?';
      const first = await get(org.tokens.orgAdmin, `${path}${sep}limit=10`);
      expect(first.status).toBe(200);
      const beyond = await get(org.tokens.orgAdmin, `${path}${sep}limit=10&page=9999`);
      expect(beyond.status).toBe(200);
      expect(beyond.body.data).toEqual([]);
      expect(beyond.body.total).toBe(first.body.total);
      expect(beyond.body.totalPages).toBe(Math.ceil(first.body.total / 10));
    },
  );

  it.each(LISTS.filter((l) => l.sort))(
    '$name: walking every page returns each row exactly once, even with equal sort values',
    async ({ path, sort }) => {
      const seen: string[] = [];
      let total = 0;
      for (let page = 1; page <= 200; page++) {
        const res = await get(
          org.tokens.orgAdmin,
          `${path}?sort=${sort}:asc&limit=17&page=${page}`,
        );
        expect(res.status).toBe(200);
        total = res.body.total;
        if (res.body.data.length === 0) break;
        seen.push(...res.body.data.map((row: { id: string }) => row.id));
      }
      expect(seen).toHaveLength(total);
      expect(new Set(seen).size).toBe(total);
    },
  );

  it.each(['/projects', '/tasks', '/materials', '/documents', '/invoices', '/users'])(
    '%s: refuses to sort by a field that is not allowed',
    async (path) => {
      const res = await get(org.tokens.orgAdmin, `${path}?sort=passwordHash:asc`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_SORT');
    },
  );

  it('searches by text where a search box exists', async () => {
    const materials = await get(org.tokens.orgAdmin, '/materials?q=Supplier&limit=100');
    expect(materials.body.total).toBeGreaterThan(0);
    const contractors = await get(org.tokens.orgAdmin, '/contractors?q=plumbing');
    expect(contractors.body.total).toBeGreaterThan(0);
    const projects = await get(org.tokens.orgAdmin, '/projects?q=Bulk project 7');
    expect(projects.body.total).toBeGreaterThan(0);
  });
});

describe('every query the API runs is backed by an index', () => {
  it('shows no collection scan for any list, filter or search, for any role', async () => {
    const db = mongoose.connection.db!;
    await db.command({ profile: 2 });
    const [project] = projectIds;
    const requests: Array<[string, string]> = [];
    for (const token of [org.tokens.orgAdmin, org.tokens.projectManager, org.tokens.siteEngineer]) {
      requests.push(
        [token, '/projects?status=ACTIVE&sort=name:asc'],
        [token, '/projects?city=Pune'],
        [token, '/projects?q=Bulk'],
        [token, `/tasks?projectId=${project}&sort=position:asc`],
        [token, `/tasks?projectId=${project}&status=TODO&priority=HIGH`],
        [token, '/tasks?mine=true'],
        [token, '/tasks?overdue=true'],
        [token, '/tasks?q=Bulk'],
        [token, '/materials?q=Bulk'],
        [token, '/materials?lowStock=true'],
        [token, '/materials?sort=onHand:desc'],
        [token, '/contractors?status=ACTIVE'],
        [token, '/contractors?trade=Plumbing'],
        [token, '/contractors?q=Company'],
        [token, `/documents?projectId=${project}&category=PHOTO`],
        [token, '/documents?q=bulk'],
        [token, '/invoices?status=SUBMITTED'],
        [token, '/material-requests?status=PENDING'],
        [token, '/approvals?view=toDecide'],
        [token, '/approvals?view=requestedByMe'],
        [token, '/approvals?status=PENDING&type=MATERIAL_REQUEST'],
        [token, '/notifications'],
        [token, '/notifications?unread=true'],
        [token, '/notifications/unread-count'],
        [token, '/audit-logs'],
        [token, `/audit-logs?projectId=${project}`],
        [token, '/audit-logs?resourceType=task'],
        [token, `/expenses?projectId=${project}`],
        [token, '/budget/projects'],
        [token, '/dashboard'],
        [token, '/users?q=a'],
      );
    }
    requests.push(
      [contractorToken, '/tasks'],
      [contractorToken, '/documents'],
      [contractorToken, '/invoices'],
      [contractorToken, '/contractors'],
    );
    for (const [token, path] of requests) await get(token, path);
    await db.command({ profile: 0 });

    const entries = await db
      .collection('system.profile')
      .find({
        ns: { $regex: `^${db.databaseName}\\.(?!system\\.)` },
        planSummary: { $exists: true },
      })
      .toArray();
    expect(entries.length).toBeGreaterThan(50); // the profiler really captured the queries

    const scans = entries.filter((e) => String(e.planSummary).includes('COLLSCAN'));
    const readable = scans.map(
      (e) =>
        `${e.ns}: ${JSON.stringify(e.command?.filter ?? e.command?.pipeline ?? e.command).slice(0, 200)}`,
    );
    expect(readable).toEqual([]);
  });

  it('has the indexes the list queries rely on', async () => {
    const wanted: Record<string, string[]> = {
      Project: [
        'organizationId_1_code_1',
        'organizationId_1_status_1_expectedEndDate_1',
        'organizationId_1_team.userId_1',
      ],
      Task: ['organizationId_1_projectId_1_status_1_position_1'],
      Material: ['organizationId_1_sku_1'],
      Contractor: ['organizationId_1_email_1'],
      Invoice: ['organizationId_1_number_1'],
      Approval: ['organizationId_1_status_1_type_1_createdAt_-1'],
      Notification: ['organizationId_1_userId_1_readAt_1_createdAt_-1'],
      AuditLog: ['organizationId_1_createdAt_-1'],
      Document: ['organizationId_1_projectId_1_createdAt_-1'],
    };
    for (const [name, expected] of Object.entries(wanted)) {
      const names = (await model(name).collection.indexes()).map((i) => i.name);
      for (const index of expected) expect(names, `${name} index ${index}`).toContain(index);
    }
  });
});
