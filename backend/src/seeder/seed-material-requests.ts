import { MATERIAL_REJECTION_COMMENTS, MATERIAL_REQUEST_NOTES } from './data/text-pools';
import { ApprovalDriver } from './approval-driver';
import type { DecisionPlan, Reviewers } from './approval-driver';
import type { SeedContext, SeededOrganization, SeededProject } from './seed-context';
import type { MaterialRequestOutcome } from './seed-types';

/**
 * Engineers request materials, managers (and, in a two-stage workflow, the administrator) decide, and
 * managers issue approved stock. Everything goes through MaterialRequestService, so stock is reserved when a
 * request is made, released when it is rejected or cancelled, and issued (with an expense) at the end.
 */
export async function seedMaterialRequests(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const driver = new ApprovalDriver(context.container);
  const wellStocked = organization.materials.filter((material) => material.stock === 'WELL');
  let nextMaterial = 0;

  for (const project of organization.projects) {
    for (const [index, outcome] of project.seed.materialRequests.entries()) {
      const material = wellStocked[nextMaterial++ % wellStocked.length]!;
      const requester = project.engineers[index % project.engineers.length]!;
      await requestAndDecide(context, organization, driver, project, {
        requester,
        materialId: material.id,
        outcome,
      });
    }
  }
  await reserveAllOfScarceMaterials(context, organization, driver);
}

interface RequestPlan {
  requester: SeededProject['engineers'][number];
  materialId: string;
  outcome: MaterialRequestOutcome;
  /** Ask for everything that is available (used to leave a material fully reserved). */
  takeAll?: boolean;
}

async function requestAndDecide(
  context: SeedContext,
  organization: SeededOrganization,
  driver: ApprovalDriver,
  project: SeededProject,
  plan: RequestPlan,
): Promise<void> {
  const { materials, materialRequests } = context.container.services;
  const material = await materials.get(organization.admin, plan.materialId);
  const available = material.onHand - material.reserved;
  const quantity = plan.takeAll
    ? available
    : Math.max(1, Math.floor(available * (context.random.int(3, 10) / 100)));

  const { request } = await materialRequests.create(plan.requester, {
    projectId: project.id,
    materialId: plan.materialId,
    quantity,
    note: context.random.pick(MATERIAL_REQUEST_NOTES),
  });

  const manager = project.managers[0]!;
  const reviewers: Reviewers = { manager, admin: organization.admin };
  if (plan.outcome === 'CANCELLED') {
    await materialRequests.cancel(plan.requester, request.id);
    return;
  }
  await driver.drive(
    organization.id,
    request.approvalId!,
    reviewers,
    await decisionFor(context, organization.id, request.approvalId!, plan.outcome),
  );
  if (plan.outcome === 'ISSUED') await materialRequests.issue(manager, request.id);
}

async function decisionFor(
  context: SeedContext,
  organizationId: string,
  approvalId: string,
  outcome: MaterialRequestOutcome,
): Promise<DecisionPlan> {
  switch (outcome) {
    case 'ISSUED':
    case 'APPROVED':
      return { kind: 'APPROVE_ALL' };
    case 'REJECTED':
      return { kind: 'REJECT', comment: context.random.pick(MATERIAL_REJECTION_COMMENTS) };
    case 'PENDING_STAGE_2': {
      // Only meaningful when the workflow has a second stage; otherwise the request just stays pending.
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

/** Materials created with very little stock get one pending request for all of it ("fully reserved"). */
async function reserveAllOfScarceMaterials(
  context: SeedContext,
  organization: SeededOrganization,
  driver: ApprovalDriver,
): Promise<void> {
  const project = organization.projects.find((candidate) => candidate.seed.status === 'ACTIVE');
  if (!project) return;
  for (const material of organization.materials.filter((m) => m.stock === 'RESERVED')) {
    await requestAndDecide(context, organization, driver, project, {
      requester: project.engineers[0]!,
      materialId: material.id,
      outcome: 'PENDING',
      takeAll: true,
    });
  }
}
