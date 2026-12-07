import type {
  CreateTaskInput,
  ListTasksQuery,
  MoveTaskInput,
  SetDependenciesInput,
  TaskStatus,
  UpdateTaskInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { diffFields } from '../../common/diff';
import { conflict, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { Clock } from '../../common/ports';
import { containsFilter } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { TenantScope } from '../../common/tenancy';
import type { ContractorAssignmentLookup, ProjectAccess } from '../projects/project-access';
import type { MilestoneRepository, ProjectRepository } from '../projects/projects.repository';
import type { UserRepository } from '../users/users.repository';
import { wouldCreateCycle } from './dependency-graph';
import type { TaskPolicy } from './task-policy';
import { toTaskDto } from './tasks.mapper';
import type { TaskView } from './tasks.mapper';
import type { WorkSessionRepository } from './work-sessions.repository';
import { POSITION_STEP } from './tasks.repository';
import type { Task, TaskRepository } from './tasks.repository';

/** Optional facts about the HTTP request that travel with the events a mutation publishes. */
export interface MutationMeta {
  clientMutationId?: string;
}

const AUDITED_FIELDS = [
  'title',
  'description',
  'priority',
  'dueDate',
  'assigneeId',
  'contractorId',
  'milestoneId',
];
/** Below this gap two positions are too close to split again; the column is renumbered. */
const MIN_POSITION_GAP = 1e-6;

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly milestones: MilestoneRepository,
    private readonly projects: ProjectRepository,
    private readonly users: UserRepository,
    private readonly access: ProjectAccess,
    private readonly assignments: ContractorAssignmentLookup,
    private readonly policy: TaskPolicy,
    private readonly bus: EventBus,
    private readonly clock: Clock,
    private readonly workSessions: WorkSessionRepository,
  ) {}

  // ------------------------------------------------------------------- reads

  async list(user: AuthUser, query: ListTasksQuery, page: PageRequest): Promise<Page<TaskView>> {
    const scope = scopeOf(user);
    const conditions: object[] = [
      containsFilter(query.q, ['title', 'description']),
      this.policy.visibilityFilter(user),
    ];

    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    } else {
      const ids = await this.access.accessibleProjectIds(user);
      if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    }
    if (query.status) conditions.push({ status: query.status });
    if (query.priority) conditions.push({ priority: query.priority });
    if (query.assigneeId) conditions.push({ assigneeId: query.assigneeId });
    if (query.contractorId) conditions.push({ contractorId: query.contractorId });
    if (query.milestoneId) conditions.push({ milestoneId: query.milestoneId });
    if (query.mine) conditions.push({ assigneeId: user.id });
    if (query.dueBefore) conditions.push({ dueDate: { $lt: query.dueBefore } });
    if (query.dueAfter) conditions.push({ dueDate: { $gt: query.dueAfter } });
    if (query.overdue)
      conditions.push({ dueDate: { $lt: this.clock.now() }, status: { $ne: 'DONE' } });

    const result = await this.tasks.page(
      scope,
      { $and: conditions.filter((c) => Object.keys(c).length > 0) },
      page,
    );
    return { ...result, data: await this.decorate(scope, result.data) };
  }

  async get(user: AuthUser, id: string): Promise<TaskView> {
    const task = await this.getVisible(user, id);
    return (await this.decorate(scopeOf(user), [task]))[0]!;
  }

  // ------------------------------------------------------------------ writes

  async create(user: AuthUser, input: CreateTaskInput, meta: MutationMeta = {}): Promise<TaskView> {
    this.policy.assertCanCreate(user);
    await this.access.assertCanAccess(user, input.projectId);
    const scope = scopeOf(user);

    await this.assertLinksValid(scope, input.projectId, input);
    await this.assertDependenciesValid(scope, input.projectId, null, input.dependsOn);

    const task = await this.tasks.insert(scope, {
      projectId: input.projectId,
      milestoneId: input.milestoneId,
      title: input.title,
      description: input.description,
      status: 'TODO',
      priority: input.priority,
      position: await this.tasks.nextPositionInColumn(scope, input.projectId, 'TODO'),
      dueDate: input.dueDate,
      assigneeId: input.assigneeId,
      contractorId: input.contractorId,
      dependsOn: input.dependsOn,
      completedAt: null,
      createdBy: user.id,
      version: 0,
    });
    const view = (await this.decorate(scope, [task]))[0]!;
    await this.publish('task.created', user, view, meta, { assigneeId: view.assigneeId });
    return view;
  }

  async update(
    user: AuthUser,
    id: string,
    input: UpdateTaskInput,
    meta: MutationMeta = {},
  ): Promise<TaskView> {
    this.policy.assertCanEditFields(user);
    const scope = scopeOf(user);
    const current = await this.getVisible(user, id);
    await this.assertFresh(scope, current, input.version);

    const { version, ...patch } = input;
    await this.assertLinksValid(scope, current.projectId, patch);
    const updated = await this.tasks.updateVersionedOrThrow(
      scope,
      id,
      version,
      patch,
      'Task',
      (c) => this.presentSync(c),
    );
    const view = (await this.decorate(scope, [updated]))[0]!;
    await this.publish('task.updated', user, view, meta, {
      changes: diffFields(current, updated, AUDITED_FIELDS),
      previousAssigneeId: current.assigneeId,
      assigneeId: updated.assigneeId,
    });
    return view;
  }

  /**
   * Change a card's column and/or position. This is the only way a status changes, so the dependency
   * rules cannot be bypassed.
   */
  async move(
    user: AuthUser,
    id: string,
    input: MoveTaskInput,
    meta: MutationMeta = {},
  ): Promise<TaskView> {
    const scope = scopeOf(user);
    const task = await this.getVisible(user, id);
    this.policy.assertCanMoveTo(user, input.status);
    await this.assertFresh(scope, task, input.version);

    const from = task.status;
    const to = input.status;
    if (to === 'DONE' && from !== 'DONE') await this.assertPrerequisitesDone(scope, task);
    if (from === 'DONE' && to !== 'DONE') await this.assertNoCompletedDependents(scope, task);

    const position = await this.positionFor(scope, task, input);
    const updated = await this.tasks.updateVersionedOrThrow(
      scope,
      id,
      input.version,
      {
        status: to,
        position: position.value,
        completedAt: to === 'DONE' ? this.clock.now() : null,
      },
      'Task',
      (c) => this.presentSync(c),
    );

    // Verify after writing. The checks above read other tasks that may be changing at this very moment
    // (a prerequisite leaving DONE while its dependent enters DONE). If the rule no longer holds, undo
    // this move, so the invariant "a DONE task never has an unfinished prerequisite" survives races.
    const broken =
      (to === 'DONE' && from !== 'DONE' && !(await this.prerequisitesAreDone(scope, updated))) ||
      (from === 'DONE' && to !== 'DONE' && (await this.hasCompletedDependents(scope, updated)));
    if (broken) {
      await this.tasks.updateVersioned(scope, id, updated.version, {
        status: from,
        position: task.position,
        completedAt: task.completedAt,
      });
      throw conflict(
        'DEPENDENCY_CHANGED',
        'A related task changed at the same time; please try again',
      );
    }

    const view = (await this.decorate(scope, [updated]))[0]!;
    await this.publish('task.moved', user, view, meta, { from, to });
    if (position.renumbered) {
      await this.bus.publish({
        type: 'task.updated',
        organizationId: scope.organizationId,
        actorId: user.id,
        projectId: task.projectId,
        payload: { reorder: { projectId: task.projectId, status: to } },
      });
    }
    return view;
  }

  async setDependencies(
    user: AuthUser,
    id: string,
    input: SetDependenciesInput,
    meta: MutationMeta = {},
  ): Promise<TaskView> {
    this.policy.assertCanEditFields(user);
    const scope = scopeOf(user);
    const current = await this.getVisible(user, id);
    await this.assertFresh(scope, current, input.version);

    const graph = await this.assertDependenciesValid(scope, current.projectId, id, input.dependsOn);
    if (current.status === 'DONE') {
      const open = input.dependsOn.map((d) => graph.get(d)!).filter((d) => d.status !== 'DONE');
      if (open.length > 0) {
        throw unprocessable(
          'DEPENDENCY_INCOMPLETE',
          'A completed task cannot depend on unfinished tasks',
          {
            blockers: open.map(this.blockerSummary),
          },
        );
      }
    }
    const updated = await this.tasks.updateVersionedOrThrow(
      scope,
      id,
      input.version,
      { dependsOn: input.dependsOn },
      'Task',
      (c) => this.presentSync(c),
    );
    const view = (await this.decorate(scope, [updated]))[0]!;
    await this.publish('task.updated', user, view, meta, {
      changes: [{ field: 'dependsOn', oldValue: current.dependsOn, newValue: updated.dependsOn }],
    });
    return view;
  }

  async remove(user: AuthUser, id: string, meta: MutationMeta = {}): Promise<void> {
    this.policy.assertCanDelete(user);
    const scope = scopeOf(user);
    const task = await this.getVisible(user, id);
    await this.tasks.deleteById(scope, id);
    await this.tasks.removeDependency(scope, id);
    await this.bus.publish({
      type: 'task.deleted',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: task.projectId,
      payload: {
        id,
        title: task.title,
        projectId: task.projectId,
        contractorId: task.contractorId,
        clientMutationId: meta.clientMutationId,
      },
    });
  }

  // ----------------------------------------------------------------- helpers

  /** The task, if the caller may see it: project access first, then contractor visibility. */
  async getVisible(user: AuthUser, id: string): Promise<Task> {
    const scope = scopeOf(user);
    const task = await this.tasks.getOrThrow(scope, id, 'Task');
    await this.access.assertCanAccess(user, task.projectId);
    this.policy.assertVisible(user, task);
    return task;
  }

  /** Fail fast with the current state when the client edited from an old copy. */
  private async assertFresh(scope: TenantScope, current: Task, version: number) {
    if (current.version !== version) {
      const [view] = await this.decorate(scope, [current]);
      throw conflict('VERSION_CONFLICT', 'Task was changed by someone else', {
        current: toTaskDto(view!),
      });
    }
  }

  /** Adds `blockedBy` (prerequisites that are not DONE) with one extra query for the whole batch. */
  async decorate(scope: TenantScope, tasks: Task[]): Promise<TaskView[]> {
    const ids = [...new Set(tasks.flatMap((t) => t.dependsOn))];
    const statusById = new Map<string, TaskStatus>();
    if (ids.length > 0) {
      for (const dep of await this.tasks.findDependencyStatuses(scope, ids)) {
        statusById.set(dep.id, dep.status);
      }
    }
    const clockedIn = await this.workSessions.openByTask(
      scope,
      tasks.map((t) => t.id),
    );
    return tasks.map((t) => ({
      ...t,
      blockedBy: t.dependsOn.filter((d) => statusById.has(d) && statusById.get(d) !== 'DONE'),
      clockedInUserIds: clockedIn.get(t.id) ?? [],
    }));
  }

  /** Conflict responses shape `current` through the same DTO as normal responses. */
  private presentSync(task: Task) {
    return toTaskDto({ ...task, blockedBy: [], clockedInUserIds: [] });
  }

  private blockerSummary = (t: Task) => ({ id: t.id, title: t.title, status: t.status });

  private async assertLinksValid(
    scope: TenantScope,
    projectId: string,
    fields: {
      assigneeId?: string | null;
      contractorId?: string | null;
      milestoneId?: string | null;
    },
  ) {
    if (fields.assigneeId) {
      const [assignee, project] = await Promise.all([
        this.users.findById(scope, fields.assigneeId),
        this.projects.getOrThrow(scope, projectId, 'Project'),
      ]);
      const onTeam =
        project.team.some((m) => m.userId === fields.assigneeId) ||
        assignee?.roleKey === 'ORG_ADMIN';
      if (!assignee || !assignee.isActive || assignee.roleKey === 'CONTRACTOR' || !onTeam) {
        throw unprocessable(
          'ASSIGNEE_NOT_ON_TEAM',
          'The assignee must be an active member of the project team',
        );
      }
    }
    if (
      fields.contractorId &&
      !(await this.assignments.isAssigned(scope, fields.contractorId, projectId))
    ) {
      throw unprocessable(
        'CONTRACTOR_NOT_ASSIGNED',
        'That contractor is not assigned to this project',
      );
    }
    if (fields.milestoneId) {
      const milestone = await this.milestones.findById(scope, fields.milestoneId);
      if (!milestone || milestone.projectId !== projectId) {
        throw unprocessable(
          'MILESTONE_NOT_IN_PROJECT',
          'That milestone does not belong to this project',
        );
      }
    }
  }

  /**
   * Prerequisites must exist in the same project, must not include the task itself, and must not
   * create a cycle. Returns the project's tasks by id so callers can reuse the lookup.
   */
  private async assertDependenciesValid(
    scope: TenantScope,
    projectId: string,
    taskId: string | null,
    dependsOn: string[],
  ): Promise<Map<string, Task>> {
    const graph = new Map<string, Task>();
    if (dependsOn.length === 0) return graph;
    if (taskId && dependsOn.includes(taskId)) {
      throw unprocessable('DEPENDENCY_SELF', 'A task cannot depend on itself');
    }
    for (const t of await this.tasks.findMany(scope, { projectId })) graph.set(t.id, t);
    if (dependsOn.some((d) => !graph.has(d))) {
      throw unprocessable(
        'DEPENDENCY_INVALID',
        'Every prerequisite must be an existing task of the same project',
      );
    }
    if (taskId && wouldCreateCycle(taskId, dependsOn, (id) => graph.get(id)?.dependsOn ?? [])) {
      throw unprocessable(
        'DEPENDENCY_CYCLE',
        'These prerequisites would create a circular dependency',
      );
    }
    return graph;
  }

  private async assertPrerequisitesDone(scope: TenantScope, task: Task) {
    const blockers = await this.openPrerequisites(scope, task);
    if (blockers.length > 0) {
      throw unprocessable('DEPENDENCY_INCOMPLETE', 'Finish the prerequisite tasks first', {
        blockers: blockers.map(this.blockerSummary),
      });
    }
  }

  private async assertNoCompletedDependents(scope: TenantScope, task: Task) {
    const done = (await this.tasks.findDependents(scope, task.id)).filter(
      (t) => t.status === 'DONE',
    );
    if (done.length > 0) {
      throw unprocessable('DEPENDENT_COMPLETED', 'Reopen the tasks that depend on this one first', {
        dependents: done.map(this.blockerSummary),
      });
    }
  }

  private async openPrerequisites(scope: TenantScope, task: Task): Promise<Task[]> {
    if (task.dependsOn.length === 0) return [];
    const deps = await this.tasks.findMany(scope, { _id: { $in: task.dependsOn } });
    return deps.filter((d) => d.status !== 'DONE');
  }

  private async prerequisitesAreDone(scope: TenantScope, task: Task): Promise<boolean> {
    return (await this.openPrerequisites(scope, task)).length === 0;
  }

  private async hasCompletedDependents(scope: TenantScope, task: Task): Promise<boolean> {
    return (await this.tasks.findDependents(scope, task.id)).some((t) => t.status === 'DONE');
  }

  /**
   * Where does the card go? Between its two neighbours (midpoint), at the end of the column, or
   * unchanged when it stays in place. A column is renumbered only when two positions run out of room.
   */
  private async positionFor(
    scope: TenantScope,
    task: Task,
    input: MoveTaskInput,
  ): Promise<{ value: number; renumbered: boolean }> {
    const { prevId, nextId } = input;
    if (!prevId && !nextId) {
      if (input.status === task.status) return { value: task.position, renumbered: false };
      return {
        value: await this.tasks.nextPositionInColumn(scope, task.projectId, input.status),
        renumbered: false,
      };
    }

    let renumbered = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const prev = prevId ? await this.neighbour(scope, task, input.status, prevId) : null;
      const next = nextId ? await this.neighbour(scope, task, input.status, nextId) : null;
      if (prev && next) {
        if (prev.position >= next.position) {
          throw unprocessable(
            'INVALID_NEIGHBOR',
            'The neighbouring cards are not in the stated order',
          );
        }
        if (next.position - prev.position < MIN_POSITION_GAP) {
          await this.tasks.renumberColumn(scope, task.projectId, input.status);
          renumbered = true;
          continue;
        }
        return { value: (prev.position + next.position) / 2, renumbered };
      }
      if (prev) return { value: prev.position + POSITION_STEP, renumbered };
      return { value: next!.position - POSITION_STEP, renumbered };
    }
    throw unprocessable('INVALID_NEIGHBOR', 'Could not place the card; please reload the board');
  }

  private async neighbour(
    scope: TenantScope,
    task: Task,
    status: TaskStatus,
    id: string,
  ): Promise<Task> {
    const found = await this.tasks.findById(scope, id);
    if (
      !found ||
      found.id === task.id ||
      found.projectId !== task.projectId ||
      found.status !== status
    ) {
      throw unprocessable('INVALID_NEIGHBOR', 'A neighbouring card is not in the target column');
    }
    return found;
  }

  private publish(
    type: 'task.created' | 'task.updated' | 'task.moved',
    user: AuthUser,
    task: TaskView,
    meta: MutationMeta,
    extra: Record<string, unknown> = {},
  ) {
    return this.bus.publish({
      type,
      organizationId: task.organizationId,
      actorId: user.id,
      projectId: task.projectId,
      payload: {
        task: toTaskDto(task),
        contractorId: task.contractorId,
        clientMutationId: meta.clientMutationId,
        ...extra,
      },
    });
  }
}
