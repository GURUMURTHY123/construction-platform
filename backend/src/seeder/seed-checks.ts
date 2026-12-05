import type { SeedContext, SeededOrganization } from './seed-context';

/**
 * Final consistency checks. Each one throws with a clear message, so a seeder (or service) change that
 * leaves the demo data contradicting itself is noticed immediately instead of showing up on a screen.
 */
export async function verifySeededData(
  context: SeedContext,
  organizations: SeededOrganization[],
): Promise<void> {
  await finishUnappliedApprovals(context);
  for (const organization of organizations) {
    await verifyMaterials(context, organization);
    await verifyAssignments(context, organization);
    await verifyBudgets(context, organization);
    await verifyActivityTrail(context, organization);
  }
}

/** Every decided approval must have changed the thing it was about (stock, invoice, milestone). */
async function finishUnappliedApprovals(context: SeedContext): Promise<void> {
  const { approvalEngine } = context.container.services;
  await approvalEngine.applyPendingOutcomes();
  const stuck = await context.container.repositories.approvals.findUnappliedOutcomesAllTenants();
  if (stuck.length > 0) throw new Error(`Seeder check: ${stuck.length} approval(s) not applied`);
}

/** Stock counters match the ledger, and `reserved` equals what open requests hold. */
async function verifyMaterials(context: SeedContext, organization: SeededOrganization) {
  const { repositories, services } = context.container;
  const scope = { organizationId: organization.id };
  const holding = await repositories.materialRequests.findMany(scope, {
    status: { $in: ['PENDING', 'APPROVED'] },
  });

  for (const material of await repositories.materials.findMany(scope, {})) {
    const expectedReserved = holding
      .filter((request) => request.materialId === material.id)
      .reduce((sum, request) => sum + request.quantity, 0);
    const ledger = await services.inventory.verifyConsistency(scope, material.id);
    if (
      !ledger.consistent ||
      material.reserved !== expectedReserved ||
      material.onHand < material.reserved
    ) {
      throw new Error(
        `Seeder check: stock of ${material.sku} in ${organization.seed.slug} is inconsistent`,
      );
    }
  }
}

/** An assignment's invoiced amount is the total of its invoices that were not rejected. */
async function verifyAssignments(context: SeedContext, organization: SeededOrganization) {
  const { repositories } = context.container;
  const scope = { organizationId: organization.id };
  const invoices = await repositories.invoices.findMany(scope, {});

  for (const assignment of await repositories.assignments.findMany(scope, {})) {
    const invoiced = invoices
      .filter((invoice) => invoice.assignmentId === assignment.id && invoice.status !== 'REJECTED')
      .reduce((sum, invoice) => sum + invoice.amount, 0);
    if (Math.abs(invoiced - assignment.invoicedAmount) > 0.005) {
      throw new Error(`Seeder check: invoiced amount of assignment ${assignment.id} is wrong`);
    }
  }
}

async function verifyBudgets(context: SeedContext, organization: SeededOrganization) {
  for (const project of organization.projects) {
    const row = await context.container.services.budget.forProject(organization.admin, project.id);
    if (![row.budget, row.actual, row.remaining, row.utilization].every(Number.isFinite)) {
      throw new Error(`Seeder check: budget of ${project.seed.name} cannot be computed`);
    }
  }
}

/** Audit rows and notifications arise from events; each organization must have some of both. */
async function verifyActivityTrail(context: SeedContext, organization: SeededOrganization) {
  const { repositories } = context.container;
  const scope = { organizationId: organization.id };
  const [auditRows, notificationRows] = await Promise.all([
    repositories.audit.count(scope),
    repositories.notifications.count(scope),
  ]);
  if (auditRows === 0 || notificationRows === 0) {
    throw new Error(`Seeder check: ${organization.seed.slug} has no audit rows or notifications`);
  }
}
