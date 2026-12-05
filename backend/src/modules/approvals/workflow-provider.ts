import { APPROVAL_TYPES } from '@site/shared';
import type { ApprovalStage, ApprovalType, WorkflowDto } from '@site/shared';
import { unprocessable } from '../../common/errors';
import type { TenantScope } from '../../common/tenancy';
import type { RoleRepository } from '../roles/roles.repository';
import type { ApprovalWorkflowRepository } from './approvals.repository';

/** Invoices above this amount need a second sign-off from the Organization Admin. */
export const INVOICE_ADMIN_THRESHOLD = 50_000;

const PROJECT_MANAGER_STAGE: ApprovalStage = {
  label: 'Project Manager review',
  approverRoles: ['PROJECT_MANAGER'],
};
const ADMIN_STAGE: ApprovalStage = {
  label: 'Organization Admin sign-off',
  approverRoles: ['ORG_ADMIN'],
};

/**
 * Which stages does an approval go through? An organization may define its own for each type; otherwise
 * the defaults apply (one Project Manager stage, plus an admin stage for large invoices).
 */
export class WorkflowProvider {
  constructor(
    private readonly workflows: ApprovalWorkflowRepository,
    private readonly roles: RoleRepository,
  ) {}

  async stagesFor(
    scope: TenantScope,
    type: ApprovalType,
    context: { amount?: number | null } = {},
  ): Promise<ApprovalStage[]> {
    const custom = await this.workflows.findOne(scope, { type });
    if (custom) return custom.stages;
    return this.defaultStages(type, context.amount ?? 0);
  }

  async list(scope: TenantScope): Promise<WorkflowDto[]> {
    return Promise.all(
      APPROVAL_TYPES.map(async (type) => {
        const custom = await this.workflows.findOne(scope, { type });
        return { type, stages: custom?.stages ?? this.defaultStages(type, 0), isDefault: !custom };
      }),
    );
  }

  async set(scope: TenantScope, type: ApprovalType, stages: ApprovalStage[]): Promise<WorkflowDto> {
    await this.assertRolesExist(scope, stages);
    await this.workflows.upsert(scope, type, stages);
    return { type, stages, isDefault: false };
  }

  async reset(scope: TenantScope, type: ApprovalType): Promise<WorkflowDto> {
    await this.workflows.remove(scope, type);
    return { type, stages: this.defaultStages(type, 0), isDefault: true };
  }

  private defaultStages(type: ApprovalType, amount: number): ApprovalStage[] {
    if (type === 'CONTRACTOR_INVOICE' && amount > INVOICE_ADMIN_THRESHOLD) {
      return [PROJECT_MANAGER_STAGE, ADMIN_STAGE];
    }
    return [PROJECT_MANAGER_STAGE];
  }

  /** Approver roles must be roles of this organization; contractors can never approve anything. */
  private async assertRolesExist(scope: TenantScope, stages: ApprovalStage[]) {
    const keys = [...new Set(stages.flatMap((stage) => stage.approverRoles))];
    const known = await this.roles.findMany(scope, { key: { $in: keys } });
    const knownKeys = new Set(known.map((role) => role.key));
    const invalid = keys.filter((key) => !knownKeys.has(key) || key === 'CONTRACTOR');
    if (invalid.length > 0) {
      throw unprocessable(
        'INVALID_APPROVER_ROLE',
        'These approver roles do not exist or cannot approve',
        { invalid },
      );
    }
  }
}
