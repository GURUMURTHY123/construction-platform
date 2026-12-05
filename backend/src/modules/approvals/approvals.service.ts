import type { ApprovalStage, ApprovalType, ListApprovalsQuery, WorkflowDto } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { notFound } from '../../common/errors';
import type { Page, PageRequest } from '../../common/pagination';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { Approval, ApprovalRepository } from './approvals.repository';
import type { WorkflowProvider } from './workflow-provider';

/** Reading approvals (the inbox) and managing the workflow definitions. Deciding lives in the engine. */
export class ApprovalService {
  constructor(
    private readonly approvals: ApprovalRepository,
    private readonly access: ProjectAccess,
    private readonly workflows: WorkflowProvider,
  ) {}

  /**
   * People see approvals of projects they belong to, plus ones they requested themselves. Organization
   * admins see everything.
   */
  async list(
    user: AuthUser,
    query: ListApprovalsQuery,
    page: PageRequest,
  ): Promise<Page<Approval>> {
    const conditions: object[] = [];
    const ids = await this.access.accessibleProjectIds(user);
    if (ids !== 'ALL')
      conditions.push({ $or: [{ projectId: { $in: ids } }, { requestedBy: user.id }] });

    if (query.status) conditions.push({ status: query.status });
    if (query.type) conditions.push({ type: query.type });
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    }
    if (query.view === 'requestedByMe') conditions.push({ requestedBy: user.id });
    if (query.view === 'toDecide') {
      conditions.push({ status: 'PENDING', requestedBy: { $ne: user.id } });
      // Admins may decide any pending stage; everyone else only stages that list their role.
      if (user.roleKey !== 'ORG_ADMIN') conditions.push({ currentApproverRoles: user.roleKey });
    }
    return this.approvals.page(scopeOf(user), conditions.length ? { $and: conditions } : {}, page);
  }

  async get(user: AuthUser, id: string): Promise<Approval> {
    const approval = await this.approvals.getOrThrow(scopeOf(user), id, 'Approval');
    const isRequester = approval.requestedBy === user.id;
    if (!isRequester && approval.projectId)
      await this.access.assertCanAccess(user, approval.projectId);
    else if (!isRequester && user.roleKey !== 'ORG_ADMIN') throw notFound('Approval');
    return approval;
  }

  listWorkflows(user: AuthUser): Promise<WorkflowDto[]> {
    return this.workflows.list(scopeOf(user));
  }

  setWorkflow(user: AuthUser, type: ApprovalType, stages: ApprovalStage[]): Promise<WorkflowDto> {
    return this.workflows.set(scopeOf(user), type, stages);
  }

  resetWorkflow(user: AuthUser, type: ApprovalType): Promise<WorkflowDto> {
    return this.workflows.reset(scopeOf(user), type);
  }
}
