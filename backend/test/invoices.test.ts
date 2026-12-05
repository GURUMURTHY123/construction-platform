import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  createAssignment,
  createContractor,
  createContractorWithWork,
  createOrgWithUsers,
  decide,
  login,
} from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;

const pm = () => bearer(org.tokens.projectManager);
const admin = () => bearer(org.tokens.orgAdmin);
const scope = () => ({ organizationId: org.organization.id });

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'inv-a');
  other = await createOrgWithUsers(env, 'inv-b');
});
afterAll(async () => {
  await env.close();
});

type Work = Awaited<ReturnType<typeof createContractorWithWork>>;

const draft = (work: Work, amount: number, description = 'Work completed this month') =>
  env
    .http()
    .post('/api/v1/invoices')
    .set(bearer(work.token))
    .send({ assignmentId: work.assignment.id, amount, description });
const submit = (work: Work, id: string) =>
  env.http().post(`/api/v1/invoices/${id}/submit`).set(bearer(work.token));
const invoiced = async (work: Work) =>
  (
    await env.container.repositories.assignments.getOrThrow(
      scope(),
      work.assignment.id,
      'Assignment',
    )
  ).invoicedAmount;
/** What the counter should equal: the sum of invoices that are not rejected. */
const expectedInvoiced = async (work: Work) => {
  const rows = await env.container.repositories.invoices.findMany(scope(), {
    assignmentId: work.assignment.id,
  });
  return rows.filter((r) => r.status !== 'REJECTED').reduce((sum, r) => sum + r.amount, 0);
};

describe('the whole life of an invoice', () => {
  it('goes draft, submitted, approved, paid; the cost reaches the project budget once', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 100_000 });
    const created = await draft(work, 20_000.5);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      status: 'DRAFT',
      amount: 20_000.5,
      contractorId: work.contractor.id,
      projectId: work.projectId,
      approvalId: null,
      rejectionReason: '',
    });
    expect(created.body.number).toMatch(/^INV-\d{4}$/);

    const submitted = await submit(work, created.body.id);
    expect(submitted.body).toMatchObject({ status: 'SUBMITTED' });
    expect(submitted.body.approvalId).toEqual(expect.any(String));
    expect(submitted.body.submittedAt).not.toBeNull();

    const approval = (
      await env.http().get(`/api/v1/approvals/${submitted.body.approvalId}`).set(pm())
    ).body;
    expect(approval).toMatchObject({
      type: 'CONTRACTOR_INVOICE',
      amount: 20_000.5,
      requestedBy: work.userId,
    });
    expect(approval.stages).toHaveLength(1);

    expect(
      (
        await decide(
          env,
          org.tokens.projectManager,
          submitted.body.approvalId,
          'APPROVE',
          'Work verified on site',
        )
      ).status,
    ).toBe(200);
    expect(
      (await env.http().get(`/api/v1/invoices/${created.body.id}`).set(bearer(work.token))).body
        .status,
    ).toBe('APPROVED');

    const paid = await env.http().post(`/api/v1/invoices/${created.body.id}/pay`).set(pm());
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.paidAt).not.toBeNull();
    const expenses = await env.container.repositories.expenses.findMany(scope(), {
      sourceId: created.body.id,
    });
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({
      category: 'SUBCONTRACTOR',
      amount: 20_000.5,
      projectId: work.projectId,
      sourceType: 'CONTRACTOR_INVOICE',
    });
  });

  it('numbers invoices one after another, even when created at the same time', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1_000_000 });
    const results = await Promise.all(Array.from({ length: 6 }, () => draft(work, 100)));
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.number)).size).toBe(6);
  });

  it('needs a second sign-off from the admin for large invoices, and keeps the stages in order', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 500_000 });
    const created = (await draft(work, 75_000)).body;
    const submitted = (await submit(work, created.id)).body;
    expect(
      (await env.http().get(`/api/v1/approvals/${submitted.approvalId}`).set(admin())).body.stages,
    ).toHaveLength(2);

    const first = await decide(env, org.tokens.projectManager, submitted.approvalId, 'APPROVE');
    expect(first.body).toMatchObject({ status: 'PENDING', currentStage: 1 });
    expect((await env.http().get(`/api/v1/invoices/${created.id}`).set(pm())).body.status).toBe(
      'SUBMITTED',
    );
    expect(
      (await decide(env, org.tokens.projectManager, submitted.approvalId, 'APPROVE')).body.error
        .code,
    ).toBe('NOT_AN_APPROVER');
    expect((await decide(env, org.tokens.orgAdmin, submitted.approvalId, 'APPROVE')).status).toBe(
      200,
    );
    expect((await env.http().get(`/api/v1/invoices/${created.id}`).set(pm())).body.status).toBe(
      'APPROVED',
    );
  });
});

describe('the agreed-cost cap', () => {
  it('refuses an invoice that would take the total over the agreed cost, and explains', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    expect((await draft(work, 600)).status).toBe(201);
    const over = await draft(work, 500);
    expect(over.status).toBe(422);
    expect(over.body.error).toMatchObject({
      code: 'EXCEEDS_AGREED_COST',
      details: { agreedCost: 1000, alreadyInvoiced: 600, requested: 500 },
    });
    expect((await draft(work, 400)).status).toBe(201); // exactly the remainder is fine
    expect((await draft(work, 0.01)).status).toBe(422);
    expect(await invoiced(work)).toBe(1000);
  });

  it('never lets simultaneous invoices add up to more than the agreed cost', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const results = await Promise.all(Array.from({ length: 12 }, () => draft(work, 150)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(6); // 6 x 150 = 900; a 7th would be 1050
    expect(
      results.filter((r) => r.status === 422 && r.body.error.code === 'EXCEEDS_AGREED_COST'),
    ).toHaveLength(6);
    expect(await invoiced(work)).toBe(900);
    expect(await invoiced(work)).toBe(await expectedInvoiced(work));
  });

  it('adjusts the reserved cost when a draft is edited, refusing an edit that would not fit', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const a = (await draft(work, 400)).body;
    await draft(work, 400);
    expect(await invoiced(work)).toBe(800);

    const down = await env
      .http()
      .patch(`/api/v1/invoices/${a.id}`)
      .set(bearer(work.token))
      .send({ version: a.version, amount: 300 });
    expect(down.body).toMatchObject({ amount: 300, version: 1 });
    expect(await invoiced(work)).toBe(700);

    const tooBig = await env
      .http()
      .patch(`/api/v1/invoices/${a.id}`)
      .set(bearer(work.token))
      .send({ version: 1, amount: 700 });
    expect(tooBig.status).toBe(422);
    expect(await invoiced(work)).toBe(700);
    expect(
      (await env.http().get(`/api/v1/invoices/${a.id}`).set(bearer(work.token))).body.amount,
    ).toBe(300);

    const exact = await env
      .http()
      .patch(`/api/v1/invoices/${a.id}`)
      .set(bearer(work.token))
      .send({ version: 1, amount: 600, description: 'Final amount agreed' });
    expect(exact.status).toBe(200);
    expect(await invoiced(work)).toBe(1000);
  });

  it('refuses a stale edit (409) without disturbing the reserved cost', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const a = (await draft(work, 300)).body;
    await env
      .http()
      .patch(`/api/v1/invoices/${a.id}`)
      .set(bearer(work.token))
      .send({ version: 0, description: 'First change made' });
    const stale = await env
      .http()
      .patch(`/api/v1/invoices/${a.id}`)
      .set(bearer(work.token))
      .send({ version: 0, amount: 500 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.current.version).toBe(1);
    expect(await invoiced(work)).toBe(300);
  });

  it('gives the cost back when a draft is deleted, and refuses to delete anything that was submitted', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const a = (await draft(work, 700)).body;
    const b = (await draft(work, 300)).body;
    expect(
      (await env.http().delete(`/api/v1/invoices/${a.id}`).set(bearer(work.token))).status,
    ).toBe(204);
    expect(await invoiced(work)).toBe(300);
    await submit(work, b.id);
    const locked = await env.http().delete(`/api/v1/invoices/${b.id}`).set(bearer(work.token));
    expect(locked.status).toBe(422);
    expect(await invoiced(work)).toBe(300);
  });
});

describe('rejection and revision', () => {
  it('shows the reviewer’s reason, returns the cost, and a revised invoice counts again', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const created = (await draft(work, 800)).body;
    const submitted = (await submit(work, created.id)).body;
    expect(await invoiced(work)).toBe(800);

    await decide(
      env,
      org.tokens.projectManager,
      submitted.approvalId,
      'REJECT',
      'Quantities do not match the site report',
    );
    const rejected = (
      await env.http().get(`/api/v1/invoices/${created.id}`).set(bearer(work.token))
    ).body;
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Quantities do not match the site report',
    });
    expect(await invoiced(work)).toBe(0);

    const revised = await env
      .http()
      .patch(`/api/v1/invoices/${created.id}`)
      .set(bearer(work.token))
      .send({ version: rejected.version, amount: 600, description: 'Corrected quantities' });
    expect(revised.body).toMatchObject({ status: 'DRAFT', amount: 600, rejectionReason: '' });
    expect(await invoiced(work)).toBe(600);

    const again = await submit(work, created.id);
    expect(again.status).toBe(200);
    expect(
      (
        await env.http().get(`/api/v1/approvals/${again.body.approvalId}`).set(pm())
      ).body.history.map((h: any) => h.action),
    ).toEqual(['REQUESTED']);
  });

  it('will not revive a rejected invoice if the cost has been used up meanwhile', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const first = (await draft(work, 800)).body;
    const submitted = (await submit(work, first.id)).body;
    await decide(
      env,
      org.tokens.projectManager,
      submitted.approvalId,
      'REJECT',
      'Not acceptable as presented',
    );
    expect((await draft(work, 900)).status).toBe(201); // another invoice takes the room

    const rejected = (await env.http().get(`/api/v1/invoices/${first.id}`).set(bearer(work.token)))
      .body;
    const revive = await env
      .http()
      .patch(`/api/v1/invoices/${first.id}`)
      .set(bearer(work.token))
      .send({ version: rejected.version, description: 'Trying again' });
    expect(revive.status).toBe(422);
    expect(revive.body.error.code).toBe('EXCEEDS_AGREED_COST');
    expect(
      (await env.http().get(`/api/v1/invoices/${first.id}`).set(bearer(work.token))).body.status,
    ).toBe('REJECTED');
    expect(await invoiced(work)).toBe(900);
  });

  it('keeps the counter equal to the invoices after a mix of actions', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 10_000 });
    const [a, b, c] = [
      (await draft(work, 1000)).body,
      (await draft(work, 2000)).body,
      (await draft(work, 3000)).body,
    ];
    const sub = (await submit(work, b.id)).body;
    await decide(
      env,
      org.tokens.projectManager,
      sub.approvalId,
      'REJECT',
      'Rejected for the test run',
    );
    await env.http().delete(`/api/v1/invoices/${a.id}`).set(bearer(work.token));
    await env
      .http()
      .patch(`/api/v1/invoices/${c.id}`)
      .set(bearer(work.token))
      .send({ version: 0, amount: 3500 });
    expect(await invoiced(work)).toBe(await expectedInvoiced(work));
  });
});

describe('submitting, withdrawing and paying', () => {
  it('lets only one of two simultaneous submits through, with one approval', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 5000)).body;
    const results = await Promise.all([submit(work, created.id), submit(work, created.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await env.container.repositories.approvals.count(scope(), { subjectId: created.id }),
    ).toBe(1);
  });

  it('lets the contractor withdraw a submitted invoice back to a draft, keeping its cost reserved', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const created = (await draft(work, 400)).body;
    const submitted = (await submit(work, created.id)).body;
    const withdrawn = await env
      .http()
      .post(`/api/v1/invoices/${created.id}/withdraw`)
      .set(bearer(work.token));
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body).toMatchObject({ status: 'DRAFT', approvalId: null });
    expect(
      (await env.http().get(`/api/v1/approvals/${submitted.approvalId}`).set(pm())).body.status,
    ).toBe('CANCELLED');
    expect(await invoiced(work)).toBe(400);
    expect(
      (await env.http().post(`/api/v1/invoices/${created.id}/withdraw`).set(bearer(work.token)))
        .status,
    ).toBe(409);
    expect((await submit(work, created.id)).status).toBe(200); // and it can go round again
  });

  it('cannot be edited or re-submitted while it waits for approval, and only drafts can be submitted', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 500)).body;
    const submitted = (await submit(work, created.id)).body;
    const edit = await env
      .http()
      .patch(`/api/v1/invoices/${created.id}`)
      .set(bearer(work.token))
      .send({ version: submitted.version, amount: 400 });
    expect(edit.status).toBe(422);
    expect(edit.body.error.code).toBe('INVOICE_LOCKED');
    expect((await submit(work, created.id)).status).toBe(409);
  });

  it('is paid only when approved, only by staff, and only once', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 1200)).body;
    const pay = (token: string) =>
      env.http().post(`/api/v1/invoices/${created.id}/pay`).set(bearer(token));
    expect((await pay(org.tokens.projectManager)).status).toBe(409); // still a draft
    const submitted = (await submit(work, created.id)).body;
    expect((await pay(org.tokens.projectManager)).body.error.code).toBe('INVOICE_NOT_APPROVED');
    await decide(env, org.tokens.projectManager, submitted.approvalId, 'APPROVE');

    expect((await pay(work.token)).status).toBe(403);
    expect((await pay(org.tokens.siteEngineer)).status).toBe(403);
    const both = await Promise.all([pay(org.tokens.projectManager), pay(org.tokens.orgAdmin)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await env.container.repositories.expenses.count(scope(), { sourceId: created.id })).toBe(
      1,
    );
    expect((await pay(org.tokens.projectManager)).status).toBe(409);
  });

  it('tells the contractor when they are paid', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 800)).body;
    const submitted = (await submit(work, created.id)).body;
    await decide(env, org.tokens.projectManager, submitted.approvalId, 'APPROVE');
    await env.http().post(`/api/v1/invoices/${created.id}/pay`).set(pm());
    const notes = await env
      .http()
      .get('/api/v1/notifications?type=INVOICE_UPDATED')
      .set(bearer(work.token));
    expect(notes.body.total).toBe(1);
    expect(notes.body.data[0].title).toContain(created.number);
    expect(
      (await env.http().get('/api/v1/notifications?type=APPROVAL_DECIDED').set(bearer(work.token)))
        .body.total,
    ).toBe(1);
  });
});

describe('who can see and do what', () => {
  it('only contractors raise invoices, and only on their own active assignment', async () => {
    const work = await createContractorWithWork(env, org);
    const rival = await createContractorWithWork(env, org);
    const body = {
      assignmentId: work.assignment.id,
      amount: 100,
      description: 'Raised by someone else',
    };
    expect((await env.http().post('/api/v1/invoices').set(pm()).send(body)).status).toBe(403);
    expect(
      (await env.http().post('/api/v1/invoices').set(bearer(rival.token)).send(body)).status,
    ).toBe(404);
    expect(
      (await env.http().post('/api/v1/invoices').set(bearer(org.tokens.siteEngineer)).send(body))
        .status,
    ).toBe(403);
    expect(
      (await env.http().post('/api/v1/invoices').set(bearer(other.tokens.orgAdmin)).send(body))
        .status,
    ).toBe(403);

    await env
      .http()
      .patch(`/api/v1/assignments/${work.assignment.id}`)
      .set(pm())
      .send({ status: 'CANCELLED' });
    const closed = await draft(work, 100);
    expect(closed.status).toBe(422);
    expect(closed.body.error.code).toBe('ASSIGNMENT_CLOSED');
  });

  it('shows a contractor only their invoices, a manager only their projects’, and engineers nothing', async () => {
    const mine = await createContractorWithWork(env, org);
    const theirs = await createContractorWithWork(env, org);
    const a = (await draft(mine, 100)).body;
    const b = (await draft(theirs, 100)).body;

    const own = await env.http().get('/api/v1/invoices?limit=100').set(bearer(mine.token));
    expect(own.body.data.map((i: any) => i.id)).toEqual([a.id]);
    expect((await env.http().get(`/api/v1/invoices/${b.id}`).set(bearer(mine.token))).status).toBe(
      404,
    );
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/invoices/${b.id}`)
          .set(bearer(mine.token))
          .send({ version: 0, amount: 5 })
      ).status,
    ).toBe(404);
    expect(
      (await env.http().post(`/api/v1/invoices/${b.id}/submit`).set(bearer(mine.token))).status,
    ).toBe(404);

    const all = await env.http().get('/api/v1/invoices?limit=100').set(admin());
    expect(all.body.data.map((i: any) => i.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(
      (await env.http().get('/api/v1/invoices').set(bearer(org.tokens.siteEngineer))).status,
    ).toBe(403);
    expect(
      (await env.http().get('/api/v1/invoices').set(bearer(org.tokens.contractor))).status,
    ).toBe(200); // a contractor login with no profile sees nothing
    expect(
      (await env.http().get('/api/v1/invoices').set(bearer(org.tokens.contractor))).body.data,
    ).toEqual([]);
  });

  it('keeps a manager from invoices of projects they are not on (404)', async () => {
    // A project run by the admin only: the project manager is not on its team.
    const hidden = await env
      .http()
      .post('/api/v1/projects')
      .set(admin())
      .send({
        name: 'Admin run project',
        description: '',
        location: { address: '9 Hill Road', city: 'Pune' },
        budget: 100000,
        startDate: '2026-01-01',
        expectedEndDate: '2026-12-31',
      });
    const contractor = await createContractor(env, org.tokens.orgAdmin);
    const assignment = await createAssignment(
      env,
      org.tokens.orgAdmin,
      contractor.id,
      hidden.body.id,
      { agreedCost: 5000 },
    );
    const token = (await login(env, contractor.email)).body.accessToken;
    const created = (
      await env.http().post('/api/v1/invoices').set(bearer(token)).send({
        assignmentId: assignment.id,
        amount: 200,
        description: 'On a project the manager cannot see',
      })
    ).body;

    expect((await env.http().get(`/api/v1/invoices/${created.id}`).set(pm())).status).toBe(404);
    expect((await env.http().post(`/api/v1/invoices/${created.id}/pay`).set(pm())).status).toBe(
      404,
    );
    const list = await env.http().get('/api/v1/invoices?limit=100').set(pm());
    expect(list.body.data.some((i: any) => i.id === created.id)).toBe(false);
    expect((await env.http().get(`/api/v1/invoices/${created.id}`).set(admin())).status).toBe(200);
  });

  it('never exposes invoices across organizations (404)', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 300)).body;
    const asOther = bearer(other.tokens.orgAdmin);
    expect((await env.http().get(`/api/v1/invoices/${created.id}`).set(asOther)).status).toBe(404);
    expect((await env.http().post(`/api/v1/invoices/${created.id}/pay`).set(asOther)).status).toBe(
      404,
    );
    expect(
      (await env.http().get('/api/v1/invoices?limit=100').set(asOther)).body.data.some(
        (i: any) => i.id === created.id,
      ),
    ).toBe(false);
  });

  it('validates the body, rejecting extra fields so nobody can name their own status', async () => {
    const work = await createContractorWithWork(env, org);
    const base = {
      assignmentId: work.assignment.id,
      amount: 100,
      description: 'A valid description',
    };
    for (const over of [
      { amount: 0 },
      { amount: -5 },
      { amount: 'ten' },
      { description: 'x' },
      { assignmentId: 'bad' },
      { status: 'APPROVED' },
      { amount: 99.999 },
    ]) {
      const res = await env
        .http()
        .post('/api/v1/invoices')
        .set(bearer(work.token))
        .send({ ...base, ...over });
      if (over.amount === 99.999) expect(res.status).toBe(201);
      else expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });

  it('records invoice changes in the audit trail', async () => {
    const work = await createContractorWithWork(env, org);
    const created = (await draft(work, 150)).body;
    await submit(work, created.id);
    const rows = await env.container.repositories.audit.findMany(scope(), {
      resourceType: 'invoice',
      resourceId: created.id,
    });
    expect(rows.map((r) => r.summary)).toContain(`Invoice ${created.number} is submitted`);
  });
});

describe('giving the cost back happens once', () => {
  it('releases a rejected invoice’s cost exactly once, however many times or how fast it is attempted', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const created = (await draft(work, 700)).body;
    const repo = env.container.repositories.invoices;

    const attempts = await Promise.all(
      Array.from({ length: 10 }, () => repo.releaseReservationFlag(scope(), created.id)),
    );
    expect(attempts.filter((won) => won)).toHaveLength(1);
    expect(await repo.releaseReservationFlag(scope(), created.id)).toBe(false);
  });

  it('retrying the rejection outcome does not return the cost a second time', async () => {
    const work = await createContractorWithWork(env, org, { agreedCost: 1000 });
    const first = (await draft(work, 600)).body;
    const other = (await draft(work, 300)).body;
    const submitted = (await submit(work, first.id)).body;
    await decide(
      env,
      org.tokens.projectManager,
      submitted.approvalId,
      'REJECT',
      'Rejected, then retried safely',
    );
    expect(await invoiced(work)).toBe(300); // only the 300 draft still counts

    // Mark the outcome as not applied and run the safety-net job: the handler runs again.
    const { ApprovalModel } = await import('../src/modules/approvals/approvals.schema');
    await ApprovalModel.updateOne(
      { _id: submitted.approvalId },
      { $set: { outcomeApplied: false } },
    );
    expect(
      await env.container.services.approvalEngine.applyPendingOutcomes(),
    ).toBeGreaterThanOrEqual(1);

    expect(await invoiced(work)).toBe(300);
    expect(await invoiced(work)).toBe(await expectedInvoiced(work));
    expect(other.id).toBeTruthy();
  });
});
