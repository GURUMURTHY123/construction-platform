import type {
  CreateAssignmentInput,
  ListAssignmentsQuery,
  SubmitProgressInput,
  UpdateAssignmentInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { conflict, notFound, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { ProjectRepository } from '../projects/projects.repository';
import type { ContractorPolicy } from './contractor-policy';
import { toAssignmentDto, toProgressDto } from './contractors.mapper';
import type {
  Assignment,
  AssignmentRepository,
  ContractorRepository,
  Progress,
  ProgressRepository,
} from './contractors.repository';

/** Work given to a contractor on a project, at an agreed cost, and the progress they report on it. */
export class AssignmentService {
  constructor(
    private readonly assignments: AssignmentRepository,
    private readonly contractors: ContractorRepository,
    private readonly progress: ProgressRepository,
    private readonly projects: ProjectRepository,
    private readonly access: ProjectAccess,
    private readonly policy: ContractorPolicy,
    private readonly bus: EventBus,
  ) {}

  async list(
    user: AuthUser,
    query: ListAssignmentsQuery,
    page: PageRequest,
  ): Promise<Page<Assignment>> {
    const conditions: object[] = [this.policy.visibilityFilter(user)];
    if (!this.policy.isContractor(user)) {
      const ids = await this.access.accessibleProjectIds(user);
      if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    }
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    }
    if (query.contractorId) conditions.push({ contractorId: query.contractorId });
    if (query.status) conditions.push({ status: query.status });
    const filter = { $and: conditions.filter((c) => Object.keys(c).length > 0) };
    return this.assignments.page(scopeOf(user), filter, page);
  }

  async get(user: AuthUser, id: string): Promise<Assignment> {
    const assignment = await this.assignments.getOrThrow(scopeOf(user), id, 'Assignment');
    this.policy.assertVisible(user, assignment.contractorId);
    if (!this.policy.isContractor(user))
      await this.access.assertCanAccess(user, assignment.projectId);
    return assignment;
  }

  async create(
    user: AuthUser,
    contractorId: string,
    input: CreateAssignmentInput,
  ): Promise<Assignment> {
    this.policy.assertNotContractor(user);
    const scope = scopeOf(user);
    const contractor = await this.contractors.getOrThrow(scope, contractorId, 'Contractor');
    if (contractor.status !== 'ACTIVE') {
      throw unprocessable(
        'CONTRACTOR_INACTIVE',
        'An inactive contractor cannot be assigned new work',
      );
    }
    await this.access.assertCanAccess(user, input.projectId);
    const project = await this.projects.getOrThrow(scope, input.projectId, 'Project');
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      throw unprocessable('PROJECT_CLOSED', 'Work cannot be assigned on a closed project');
    }

    let assignment: Assignment;
    try {
      assignment = await this.assignments.insert(scope, {
        contractorId,
        contractorName: contractor.name,
        projectId: input.projectId,
        scope: input.scope,
        agreedCost: input.agreedCost,
        invoicedAmount: 0,
        status: 'ACTIVE',
        percentComplete: 0,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        version: 0,
        createdBy: user.id,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict(
          'ASSIGNMENT_EXISTS',
          'This contractor already has this scope of work on this project',
        );
      }
      throw error;
    }
    await this.bus.publish({
      type: 'contractor.assigned',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: project.id,
      payload: {
        kind: 'ASSIGNED',
        assignment: toAssignmentDto(assignment),
        contractorId,
        contractorUserId: contractor.userId,
        projectName: project.name,
      },
    });
    return assignment;
  }

  async update(user: AuthUser, id: string, input: UpdateAssignmentInput): Promise<Assignment> {
    this.policy.assertNotContractor(user);
    const scope = scopeOf(user);
    const current = await this.get(user, id);
    if (current.status !== 'ACTIVE') {
      throw unprocessable(
        'ASSIGNMENT_CLOSED',
        `A ${current.status.toLowerCase()} assignment cannot be changed`,
      );
    }
    if (input.agreedCost !== undefined && input.agreedCost < current.invoicedAmount) {
      throw unprocessable(
        'BELOW_INVOICED',
        'The agreed cost cannot be lower than what has already been invoiced',
        {
          invoiced: current.invoicedAmount,
        },
      );
    }
    const patch: Record<string, unknown> = { ...input };
    if (input.status === 'COMPLETED') patch.percentComplete = 100;
    const updated = (await this.assignments.updatePlain(scope, id, patch))!;
    await this.publishUpdate(user, updated, 'ASSIGNMENT_UPDATED');
    return updated;
  }

  /** Only the contractor on the assignment reports progress, and the figure can only go up. */
  async submitProgress(user: AuthUser, id: string, input: SubmitProgressInput): Promise<Progress> {
    const contractorId = this.policy.assertIsContractor(user);
    const scope = scopeOf(user);
    const assignment = await this.assignments.getOrThrow(scope, id, 'Assignment');
    this.policy.assertVisible(user, assignment.contractorId);
    if (assignment.status !== 'ACTIVE') {
      throw unprocessable(
        'ASSIGNMENT_CLOSED',
        'Progress can only be reported on an active assignment',
      );
    }

    const raised = await this.assignments.raiseProgress(scope, id, input.percentComplete);
    if (!raised) {
      const latest = await this.assignments.findById(scope, id);
      if (!latest) throw notFound('Assignment');
      throw unprocessable(
        'PROGRESS_REGRESSION',
        'Progress cannot go down: report the same or a higher percentage',
        {
          current: latest.percentComplete,
        },
      );
    }
    const submission = await this.progress.insert(scope, {
      assignmentId: id,
      contractorId,
      projectId: assignment.projectId,
      percentComplete: input.percentComplete,
      notes: input.notes,
    });
    await this.bus.publish({
      type: 'progress.submitted',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: assignment.projectId,
      payload: {
        progress: toProgressDto(submission),
        assignment: toAssignmentDto(raised),
        contractorId,
        contractorName: assignment.contractorName,
      },
    });
    return submission;
  }

  async listProgress(user: AuthUser, id: string, page: PageRequest): Promise<Page<Progress>> {
    await this.get(user, id);
    return this.progress.page(scopeOf(user), { assignmentId: id }, page);
  }

  private publishUpdate(user: AuthUser, assignment: Assignment, kind: string) {
    return this.bus.publish({
      type: 'contractor.assigned',
      organizationId: assignment.organizationId,
      actorId: user.id,
      projectId: assignment.projectId,
      payload: {
        kind,
        assignment: toAssignmentDto(assignment),
        contractorId: assignment.contractorId,
      },
    });
  }
}
