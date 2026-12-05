import { INVOICE_ADMIN_THRESHOLD } from '../modules/approvals/workflow-provider';
import { INVOICE_DESCRIPTIONS, INVOICE_REJECTION_COMMENTS } from './data/text-pools';
import { ApprovalDriver } from './approval-driver';
import type { DecisionPlan } from './approval-driver';
import { roundTo } from './seed-dates';
import type {
  SeedContext,
  SeededAssignment,
  SeededOrganization,
  SeededProject,
} from './seed-context';
import type { InvoicePlan } from './seed-types';

/**
 * Contractors with a login raise invoices on their assignments; managers (and the administrator for
 * large amounts) review them; managers pay approved ones. The invoice and approval services keep the
 * assignment's "invoiced so far" and the project's expenses consistent, so nothing is written by hand.
 */
export async function seedInvoices(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const driver = new ApprovalDriver(context.container);

  for (const project of organization.projects) {
    if (project.seed.invoices.length === 0) continue;
    const billable = project.assignments.filter((a) => a.contractor.seed.hasLogin);
    if (billable.length === 0)
      throw new Error(`Seeder: ${project.seed.name} has no billable contractor`);

    for (const [index, plan] of project.seed.invoices.entries()) {
      const assignment = billable[index % billable.length]!;
      await raiseInvoice(context, organization, driver, project, assignment, plan, index);
    }
  }
}

async function raiseInvoice(
  context: SeedContext,
  organization: SeededOrganization,
  driver: ApprovalDriver,
  project: SeededProject,
  assignment: SeededAssignment,
  plan: InvoicePlan,
  index: number,
): Promise<void> {
  const { invoices } = context.container.services;
  const contractorUser = await context.actors.byEmail(assignment.contractor.email);
  const amount = await chooseAmount(context, organization.id, assignment, plan);
  if (amount === null) return; // The assignment has no room left for this invoice.

  const draft = await invoices.create(contractorUser, {
    assignmentId: assignment.id,
    amount,
    description: INVOICE_DESCRIPTIONS[index % INVOICE_DESCRIPTIONS.length]!,
  });
  if (plan.outcome === 'DRAFT') return;

  const submitted = await invoices.submit(contractorUser, draft.id);
  if (plan.outcome === 'WITHDRAWN') {
    await invoices.withdraw(contractorUser, draft.id);
    return;
  }

  const manager = project.managers[0]!;
  await driver.drive(
    organization.id,
    submitted.approvalId!,
    { manager, admin: organization.admin },
    await decisionFor(context, organization.id, submitted.approvalId!, plan),
  );
  if (plan.outcome === 'PAID') await invoices.markPaid(manager, draft.id);
}

async function decisionFor(
  context: SeedContext,
  organizationId: string,
  approvalId: string,
  plan: InvoicePlan,
): Promise<DecisionPlan> {
  switch (plan.outcome) {
    case 'APPROVED':
    case 'PAID':
      return { kind: 'APPROVE_ALL' };
    case 'REJECTED':
      return { kind: 'REJECT', comment: context.random.pick(INVOICE_REJECTION_COMMENTS) };
    case 'AT_SECOND_STAGE': {
      // Large invoices get the administrator stage automatically; approve only the manager's stage.
      const approval = await context.container.repositories.approvals.getOrThrow(
        { organizationId },
        approvalId,
        'Approval',
      );
      return approval.stages.length > 1 ? { kind: 'APPROVE_STAGES', stages: 1 } : { kind: 'LEAVE' };
    }
    default:
      return { kind: 'LEAVE' };
  }
}

/** Small invoices stay under the admin threshold, large ones go above it; both must fit the agreed cost. */
async function chooseAmount(
  context: SeedContext,
  organizationId: string,
  assignment: SeededAssignment,
  plan: InvoicePlan,
): Promise<number | null> {
  const current = await context.container.repositories.assignments.getOrThrow(
    { organizationId },
    assignment.id,
    'Assignment',
  );
  const remaining = current.agreedCost - current.invoicedAmount;
  const wanted =
    plan.size === 'LARGE'
      ? Math.max(
          INVOICE_ADMIN_THRESHOLD + 5_000,
          roundTo(assignment.agreedCost * (context.random.int(12, 22) / 100), 500),
        )
      : roundTo(context.random.int(15_000, 45_000), 500);
  const amount = Math.min(wanted, remaining);
  const fits = plan.size === 'LARGE' ? amount > INVOICE_ADMIN_THRESHOLD : amount >= 10_000;
  return fits ? amount : null;
}
