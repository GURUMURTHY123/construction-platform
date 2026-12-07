import { PROJECT_TRANSITIONS } from '@site/shared';
import type {
  CreateProjectInput,
  ListProjectsQuery,
  ProjectMemberDto,
  SetTeamInput,
  UpdateProjectInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { diffFields } from '../../common/diff';
import { conflict, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { SequenceGenerator } from '../../common/ports';
import { containsFilter, escapeRegex } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { TenantScope } from '../../common/tenancy';
import type { UserRepository } from '../users/users.repository';
import type { ProjectAccess } from './project-access';
import { toProjectDto } from './projects.mapper';
import type { MilestoneRepository, Project, ProjectRepository } from './projects.repository';

const AUDITED_FIELDS = [
  'name',
  'description',
  'location',
  'budget',
  'startDate',
  'expectedEndDate',
  'status',
];

export class ProjectService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly users: UserRepository,
    private readonly milestones: MilestoneRepository,
    private readonly access: ProjectAccess,
    private readonly sequences: SequenceGenerator,
    private readonly bus: EventBus,
  ) {}

  async list(user: AuthUser, query: ListProjectsQuery, page: PageRequest): Promise<Page<Project>> {
    const scope = scopeOf(user);
    const ids = await this.access.accessibleProjectIds(user);
    const filter: Record<string, unknown> = {
      ...containsFilter(query.q, [
        'name',
        'code',
        'description',
        'location.city',
        'location.address',
      ]),
    };
    if (ids !== 'ALL') filter._id = { $in: ids };
    if (query.status) filter.status = query.status;
    if (query.city) filter['location.city'] = { $regex: escapeRegex(query.city), $options: 'i' };
    return this.projects.page(scope, filter, page);
  }

  async get(user: AuthUser, id: string): Promise<Project> {
    await this.access.assertCanAccess(user, id);
    return this.projects.getOrThrow(scopeOf(user), id, 'Project');
  }

  async create(user: AuthUser, input: CreateProjectInput): Promise<Project> {
    const scope = scopeOf(user);
    await this.assertValidTeam(scope, input.team);

    const team = [...input.team];
    // A manager who creates a project is on its team, otherwise they could not see it afterwards.
    if (user.roleKey !== 'ORG_ADMIN' && !team.some((m) => m.userId === user.id)) {
      team.push({ userId: user.id, projectRole: 'MANAGER' });
    }

    const sequence = await this.sequences.next(scope.organizationId, 'project');
    const project = await this.projects.insert(scope, {
      code: `PRJ-${String(sequence).padStart(3, '0')}`,
      name: input.name,
      description: input.description,
      location: input.location,
      budget: input.budget,
      startDate: input.startDate,
      expectedEndDate: input.expectedEndDate,
      status: 'PLANNING',
      team,
      version: 0,
      createdBy: user.id,
    });
    await this.bus.publish({
      type: 'project.created',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: project.id,
      payload: { id: project.id, code: project.code, name: project.name },
    });
    return project;
  }

  async update(user: AuthUser, id: string, input: UpdateProjectInput): Promise<Project> {
    const scope = scopeOf(user);
    const current = await this.get(user, id);
    this.assertFresh(current, input.version, user);
    if (current.status === 'COMPLETED' || current.status === 'CANCELLED') {
      throw unprocessable(
        'PROJECT_CLOSED',
        `A ${current.status.toLowerCase()} project cannot be edited`,
      );
    }

    const { version, status, ...fields } = input;
    const patch: Record<string, unknown> = { ...fields };
    const startDate = input.startDate ?? current.startDate;
    const expectedEndDate = input.expectedEndDate ?? current.expectedEndDate;
    if (expectedEndDate < startDate) {
      throw unprocessable('INVALID_DATES', 'expectedEndDate must be on or after startDate');
    }
    if (status !== undefined && status !== current.status) {
      await this.assertTransition(scope, current, status);
      patch.status = status;
    }

    const updated = await this.projects.updateVersionedOrThrow(
      scope,
      id,
      version,
      patch,
      'Project',
      (c) => toProjectDto(c, user),
    );
    await this.bus.publish({
      type: 'project.updated',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: id,
      payload: {
        id,
        version: updated.version,
        changes: diffFields(current, updated, AUDITED_FIELDS),
      },
    });
    return updated;
  }

  async setTeam(user: AuthUser, id: string, input: SetTeamInput): Promise<Project> {
    const scope = scopeOf(user);
    const current = await this.get(user, id);
    this.assertFresh(current, input.version, user);
    await this.assertValidTeam(scope, input.team);
    const updated = await this.projects.updateVersionedOrThrow(
      scope,
      id,
      input.version,
      { team: input.team },
      'Project',
      (c) => toProjectDto(c, user),
    );
    await this.bus.publish({
      type: 'project.updated',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: id,
      payload: {
        id,
        version: updated.version,
        changes: [{ field: 'team', oldValue: current.team, newValue: updated.team }],
        projectName: updated.name,
        teamAdded: input.team
          .map((m) => m.userId)
          .filter((u) => !current.team.some((t) => t.userId === u)),
      },
    });
    return updated;
  }

  /** Team members with names, for assignee pickers and board headers. */
  async members(user: AuthUser, id: string): Promise<ProjectMemberDto[]> {
    const project = await this.get(user, id);
    const ids = project.team.map((m) => m.userId);
    const found = await this.users.findMany(scopeOf(user), { _id: { $in: ids } });
    const byId = new Map(found.map((u) => [u.id, u]));
    return project.team.flatMap((m) => {
      const u = byId.get(m.userId);
      return u
        ? [{ userId: u.id, name: u.name, roleKey: u.roleKey, projectRole: m.projectRole }]
        : [];
    });
  }

  /** Fail fast with the current state when the client edited from an old copy. */
  private assertFresh(current: Project, version: number, user: AuthUser) {
    if (current.version !== version) {
      throw conflict('VERSION_CONFLICT', 'Project was changed by someone else', {
        current: toProjectDto(current, user),
      });
    }
  }

  private async assertTransition(scope: TenantScope, current: Project, next: Project['status']) {
    const allowed = PROJECT_TRANSITIONS[current.status];
    if (!allowed.includes(next)) {
      throw unprocessable(
        'INVALID_TRANSITION',
        `Cannot move a project from ${current.status} to ${next}`,
        {
          from: current.status,
          to: next,
          allowed,
        },
      );
    }
    if (next === 'COMPLETED') {
      const open = await this.milestones.count(scope, {
        projectId: current.id,
        status: { $ne: 'COMPLETED' },
      });
      if (open > 0) {
        throw unprocessable(
          'MILESTONES_INCOMPLETE',
          'Complete every milestone before completing the project',
          {
            openMilestones: open,
          },
        );
      }
    }
  }

  /** Team members must be active, internal (not contractors) users of this organization. */
  private async assertValidTeam(scope: TenantScope, team: Array<{ userId: string }>) {
    if (team.length === 0) return;
    const ids = [...new Set(team.map((m) => m.userId))];
    const found = await this.users.findMany(scope, { _id: { $in: ids } });
    const valid = found.filter((u) => u.isActive && u.roleKey !== 'CONTRACTOR' && !u.contractorId);
    if (valid.length !== ids.length) {
      throw unprocessable(
        'TEAM_MEMBER_INVALID',
        'Team members must be active, internal users of this organization',
      );
    }
  }
}
