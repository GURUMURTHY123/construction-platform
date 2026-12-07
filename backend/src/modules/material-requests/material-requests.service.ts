import { Types } from 'mongoose';
import { levelAtLeast } from '@site/shared';
import type {
  CreateMaterialRequestInput,
  CreateTaskMaterialRequestInput,
  ListMaterialRequestsQuery,
  MaterialOptionDto,
} from '@site/shared';
import { isContractor, type AuthUser } from '../../common/context';
import { conflict, forbidden, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { Clock } from '../../common/ports';
import { containsFilter } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { TenantScope } from '../../common/tenancy';
import type { ApprovalEngine } from '../approvals/approval-engine';
import type { ExpenseRecorder } from '../budget/expense-recorder';
import type { InventoryService } from '../materials/inventory.service';
import type { MaterialRepository } from '../materials/materials.repository';
import type { ProjectAccess } from '../projects/project-access';
import type { ProjectRepository } from '../projects/projects.repository';
import { toMaterialRequestDto } from './material-requests.mapper';
import type { MaterialRequest, MaterialRequestRepository } from './material-requests.repository';

export interface CreateResult {
  request: MaterialRequest;
  /** True when this was a retry of a request that already exists (same Idempotency-Key). */
  replayed: boolean;
}

/**
 * What this module needs to know about a task. The tasks module provides it, including its visibility
 * rules (a contractor only sees their own tasks), so a hidden task answers 404 here too.
 */
export interface TaskLookup {
  getVisibleTask(
    user: AuthUser,
    taskId: string,
  ): Promise<{ id: string; projectId: string; contractorId: string | null; title: string }>;
}

export class MaterialRequestService {
  constructor(
    private readonly tasks: TaskLookup,
    private readonly requests: MaterialRequestRepository,
    private readonly materials: MaterialRepository,
    private readonly projects: ProjectRepository,
    private readonly inventory: InventoryService,
    private readonly approvals: ApprovalEngine,
    private readonly expenses: ExpenseRecorder,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  async list(
    user: AuthUser,
    query: ListMaterialRequestsQuery,
    page: PageRequest,
  ): Promise<Page<MaterialRequest>> {
    const conditions: object[] = [];
    const ids = await this.access.accessibleProjectIds(user);
    if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    }
    if (query.status) conditions.push({ status: query.status });
    if (query.materialId) conditions.push({ materialId: query.materialId });
    if (query.mine) conditions.push({ requestedBy: user.id });
    return this.requests.page(scopeOf(user), conditions.length ? { $and: conditions } : {}, page);
  }

  async get(user: AuthUser, id: string): Promise<MaterialRequest> {
    const request = await this.requests.getOrThrow(scopeOf(user), id, 'Material request');
    await this.access.assertCanAccess(user, request.projectId);
    return request;
  }

  /**
   * Request stock for a project. The stock is reserved immediately (atomically, so two people asking for
   * the last units at once cannot both get them) and an approval is opened. If any later step fails, the
   * reservation is given back, so a failed request never holds stock.
   */
  async create(
    user: AuthUser,
    input: CreateMaterialRequestInput,
    idempotencyKey?: string,
  ): Promise<CreateResult> {
    if (user.contractorId || !levelAtLeast(user.permissions.inventory, 'EDIT')) {
      throw forbidden('You cannot request materials');
    }
    if (input.taskId) {
      const task = await this.tasks.getVisibleTask(user, input.taskId);
      if (task.projectId !== input.projectId) {
        throw unprocessable('TASK_NOT_IN_PROJECT', 'That task does not belong to this project');
      }
    }
    return this.place(user, input, idempotencyKey);
  }

  /**
   * Request material for a task (from the task drawer). Staff need inventory access as above; a
   * contractor may do it only for a task assigned to them (the task lookup hides everyone else's),
   * which lets them ask for what their work needs without opening the whole inventory module to them.
   */
  async createForTask(
    user: AuthUser,
    taskId: string,
    input: CreateTaskMaterialRequestInput,
    idempotencyKey?: string,
  ): Promise<CreateResult> {
    const task = await this.tasks.getVisibleTask(user, taskId);
    if (!isContractor(user) && !levelAtLeast(user.permissions.inventory, 'EDIT')) {
      throw forbidden('You cannot request materials');
    }
    return this.place(
      user,
      { ...input, projectId: task.projectId, taskId: task.id },
      idempotencyKey,
    );
  }

  /** The material requests made for a task, newest first. */
  async listForTask(user: AuthUser, taskId: string): Promise<MaterialRequest[]> {
    await this.tasks.getVisibleTask(user, taskId);
    return this.requests.findMany(scopeOf(user), { taskId }, { createdAt: -1 });
  }

  /** Materials to choose from when requesting for a task: names and available stock, never costs. */
  async materialOptions(user: AuthUser, taskId: string, q?: string): Promise<MaterialOptionDto[]> {
    await this.tasks.getVisibleTask(user, taskId);
    const page = await this.materials.page(scopeOf(user), containsFilter(q, ['name', 'sku']), {
      page: 1,
      limit: 50,
      sort: { name: 1 },
    });
    return page.data.map((material) => ({
      id: material.id,
      sku: material.sku,
      name: material.name,
      unit: material.unit,
      available: material.onHand - material.reserved,
    }));
  }

  /**
   * The shared part of every request: reserve the stock, record the request, open the approval. If any
   * later step fails, the reservation is given back, so a failed request never holds stock.
   */
  private async place(
    user: AuthUser,
    input: CreateMaterialRequestInput,
    idempotencyKey?: string,
  ): Promise<CreateResult> {
    const scope = scopeOf(user);
    await this.access.assertCanAccess(user, input.projectId);
    const project = await this.projects.getOrThrow(scope, input.projectId, 'Project');
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      throw unprocessable('PROJECT_CLOSED', 'Materials cannot be requested for a closed project');
    }
    const material = await this.materials.getOrThrow(scope, input.materialId, 'Material');

    if (idempotencyKey) {
      const earlier = await this.findReplay(scope, user, input, idempotencyKey);
      if (earlier) return { request: earlier, replayed: true };
    }

    const requestId = new Types.ObjectId().toHexString();
    // Step 1: take the stock. Throws INSUFFICIENT_STOCK (and creates nothing) when it is not there.
    await this.inventory.reserve(scope, material.id, input.quantity, {
      actorId: user.id,
      uniqueKey: `reserve:${requestId}`,
      requestId,
      projectId: project.id,
      reason: `Requested by ${user.name}`,
    });

    // Step 2: record the request.
    let request: MaterialRequest;
    try {
      request = await this.requests.insert(scope, {
        _id: requestId,
        projectId: project.id,
        taskId: input.taskId ?? null,
        materialId: material.id,
        materialName: material.name,
        materialSku: material.sku,
        quantity: input.quantity,
        note: input.note,
        status: 'PENDING',
        requestedBy: user.id,
        requestedByName: user.name,
        idempotencyKey: idempotencyKey ?? null,
        approvalId: null,
        decidedAt: null,
        issuedAt: null,
        version: 0,
      });
    } catch (error) {
      await this.giveBack(scope, requestId, material.id, input.quantity, project.id, user.id);
      // Two simultaneous requests with the same key: the loser returns the winner's request.
      if ((error as { code?: number }).code === 11000 && idempotencyKey) {
        const winner = await this.requests.findOne(scope, { idempotencyKey });
        if (winner) return { request: winner, replayed: true };
      }
      throw error;
    }

    // Step 3: open the approval.
    try {
      const approval = await this.approvals.open(scope, {
        type: 'MATERIAL_REQUEST',
        subjectId: request.id,
        projectId: project.id,
        title: `${input.quantity} x ${material.name} for ${project.code}`,
        description: input.note || `Requested by ${user.name}`,
        requestedBy: { id: user.id, name: user.name },
      });
      request = (await this.requests.attachApproval(scope, request.id, approval.id)) ?? request;
    } catch (error) {
      await this.requests.transition(scope, request.id, ['PENDING'], {
        status: 'CANCELLED',
        decidedAt: this.clock.now(),
      });
      await this.giveBack(scope, request.id, material.id, input.quantity, project.id, user.id);
      throw error;
    }

    await this.announce(user.id, 'materialRequest.created', request);
    return { request, replayed: false };
  }

  /**
   * Withdraw a request. A pending one is cancelled through its approval (by the requester or an admin);
   * an approved one that has not been handed out yet can be returned by someone who manages inventory.
   */
  async cancel(user: AuthUser, id: string): Promise<MaterialRequest> {
    const scope = scopeOf(user);
    const request = await this.get(user, id);

    if (request.status === 'PENDING') {
      await this.approvals.cancel(user, request.approvalId!, 'Cancelled by requester');
      return this.requests.getOrThrow(scope, id, 'Material request');
    }
    if (request.status === 'APPROVED') {
      if (!levelAtLeast(user.permissions.inventory, 'FULL') && request.requestedBy !== user.id) {
        throw forbidden('Only the requester or an inventory manager can cancel this');
      }
      const moved = await this.requests.transition(scope, id, ['APPROVED'], {
        status: 'CANCELLED',
        decidedAt: this.clock.now(),
      });
      if (!moved)
        throw conflict('REQUEST_NOT_CANCELLABLE', 'This request can no longer be cancelled');
      await this.giveBack(
        scope,
        id,
        request.materialId,
        request.quantity,
        request.projectId,
        user.id,
      );
      await this.announce(user.id, 'materialRequest.updated', moved);
      return moved;
    }
    throw conflict(
      'REQUEST_NOT_CANCELLABLE',
      `A ${request.status.toLowerCase()} request cannot be cancelled`,
    );
  }

  /**
   * Hand the approved units out. Stock leaves the warehouse, the reservation closes, and the cost lands on
   * the project's budget. Every step is repeat-safe, so a failure in the middle can simply be retried.
   */
  async issue(user: AuthUser, id: string): Promise<MaterialRequest> {
    if (!levelAtLeast(user.permissions.inventory, 'FULL'))
      throw forbidden('Only inventory managers can issue stock');
    const scope = scopeOf(user);
    const request = await this.get(user, id);
    if (request.status !== 'APPROVED') {
      throw conflict(
        'REQUEST_NOT_APPROVED',
        `Only approved requests can be issued (this one is ${request.status.toLowerCase()})`,
      );
    }
    const material = await this.materials.getOrThrow(scope, request.materialId, 'Material');

    await this.inventory.issue(scope, request.materialId, request.quantity, {
      actorId: user.id,
      uniqueKey: `issue:${id}`,
      requestId: id,
      projectId: request.projectId,
      reason: 'Issued to project',
    });
    const issued = await this.requests.transition(scope, id, ['APPROVED'], {
      status: 'ISSUED',
      issuedAt: this.clock.now(),
    });
    if (!issued)
      throw conflict('REQUEST_NOT_APPROVED', 'This request was already issued or cancelled');

    await this.expenses.record(scope, {
      projectId: request.projectId,
      category: 'MATERIAL',
      amount: material.unitCost * request.quantity,
      sourceType: 'MATERIAL_REQUEST',
      sourceId: id,
      description: `${request.quantity} x ${request.materialName} issued`,
      createdBy: user.id,
    });
    await this.announce(user.id, 'materialRequest.updated', issued);
    return issued;
  }

  // ----------------------------------------------------------------- helpers

  /** A retry must be the same request from the same person; reusing a key for something else is an error. */
  private async findReplay(
    scope: TenantScope,
    user: AuthUser,
    input: CreateMaterialRequestInput,
    key: string,
  ): Promise<MaterialRequest | null> {
    const earlier = await this.requests.findOne(scope, { idempotencyKey: key });
    if (!earlier) return null;
    const same =
      earlier.requestedBy === user.id &&
      earlier.projectId === input.projectId &&
      earlier.materialId === input.materialId &&
      earlier.quantity === input.quantity;
    if (!same) {
      throw unprocessable(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request',
      );
    }
    return earlier;
  }

  private giveBack(
    scope: TenantScope,
    requestId: string,
    materialId: string,
    quantity: number,
    projectId: string,
    actorId: string,
  ) {
    return this.inventory.release(scope, materialId, quantity, {
      actorId,
      uniqueKey: `release:${requestId}`,
      requestId,
      projectId,
      reason: 'Request not fulfilled',
    });
  }

  private announce(
    actorId: string,
    type: 'materialRequest.created' | 'materialRequest.updated',
    request: MaterialRequest,
  ) {
    return this.bus.publish({
      type,
      organizationId: request.organizationId,
      actorId,
      projectId: request.projectId,
      payload: { request: toMaterialRequestDto(request), status: request.status },
    });
  }
}
