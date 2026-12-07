import { INVOICE_STATUSES, levelAtLeast, roundMoney } from '@site/shared';
import type {
  CreateInvoiceInput,
  InvoiceSummaryDto,
  InvoiceSummaryQuery,
  ListInvoicesQuery,
  UpdateInvoiceInput,
} from '@site/shared';
import { isContractor, type AuthUser } from '../../common/context';
import { conflict, forbidden, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { Clock, SequenceGenerator } from '../../common/ports';
import { scopeOf } from '../../common/tenancy';
import type { TenantScope } from '../../common/tenancy';
import type { ApprovalEngine } from '../approvals/approval-engine';
import type { ExpenseRecorder } from '../budget/expense-recorder';
import type { ContractorPolicy } from '../contractors/contractor-policy';
import type { AssignmentRepository } from '../contractors/contractors.repository';
import type { ProjectAccess } from '../projects/project-access';
import type { InvoiceCost } from './invoice-cost';
import { toInvoiceDto } from './invoices.mapper';
import type { Invoice, InvoiceRepository } from './invoices.repository';

/** What invoices need to know about a task (the tasks repository provides it). */
export interface InvoiceTaskReader {
  findById(
    scope: TenantScope,
    id: string,
  ): Promise<{ id: string; projectId: string; contractorId: string | null; title: string } | null>;
}

/**
 * A contractor's invoice: DRAFT (editable) -> SUBMITTED (waiting for approval) -> APPROVED -> PAID, or
 * REJECTED (revise it and submit again). Every status change is a guarded, atomic transition.
 */
export class InvoiceService {
  constructor(
    private readonly tasks: InvoiceTaskReader,
    private readonly invoices: InvoiceRepository,
    private readonly assignments: AssignmentRepository,
    private readonly cost: InvoiceCost,
    private readonly approvals: ApprovalEngine,
    private readonly expenses: ExpenseRecorder,
    private readonly access: ProjectAccess,
    private readonly policy: ContractorPolicy,
    private readonly sequences: SequenceGenerator,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  async list(user: AuthUser, query: ListInvoicesQuery, page: PageRequest): Promise<Page<Invoice>> {
    return this.invoices.page(scopeOf(user), await this.visibleFilter(user, query), page);
  }

  /** Count and amount per status, over exactly the invoices the caller could list with these filters. */
  async summary(user: AuthUser, query: InvoiceSummaryQuery): Promise<InvoiceSummaryDto> {
    const rows = await this.invoices.totalsByStatus(
      scopeOf(user),
      await this.visibleFilter(user, query),
    );
    const summary = Object.fromEntries(
      INVOICE_STATUSES.map((status) => [status, { count: 0, total: 0 }]),
    ) as InvoiceSummaryDto;
    for (const row of rows)
      summary[row.status] = { count: row.count, total: roundMoney(row.total) };
    return summary;
  }

  async get(user: AuthUser, id: string): Promise<Invoice> {
    const invoice = await this.invoices.getOrThrow(scopeOf(user), id, 'Invoice');
    this.policy.assertVisible(user, invoice.contractorId);
    if (!isContractor(user)) await this.access.assertCanAccess(user, invoice.projectId);
    return invoice;
  }

  /** The contractor drafts an invoice. Its amount is set aside from the assignment's agreed cost right away. */
  async create(user: AuthUser, input: CreateInvoiceInput): Promise<Invoice> {
    const contractorId = this.policy.assertIsContractor(user);
    const scope = scopeOf(user);
    const assignment = await this.assignments.getOrThrow(scope, input.assignmentId, 'Assignment');
    this.policy.assertVisible(user, assignment.contractorId);
    if (assignment.status !== 'ACTIVE') {
      throw unprocessable(
        'ASSIGNMENT_CLOSED',
        'Invoices can only be raised on an active assignment',
      );
    }
    const task = input.taskId
      ? await this.taskForAssignment(scope, input.taskId, assignment)
      : null;
    await this.reserveOrRefuse(scope, input.assignmentId, input.amount);

    try {
      const sequence = await this.sequences.next(scope.organizationId, 'invoice');
      return await this.invoices.insert(scope, {
        number: `INV-${String(sequence).padStart(4, '0')}`,
        projectId: assignment.projectId,
        contractorId,
        contractorName: assignment.contractorName,
        assignmentId: assignment.id,
        taskId: task?.id ?? null,
        taskTitle: task?.title ?? null,
        amount: input.amount,
        description: input.description,
        status: 'DRAFT',
        approvalId: null,
        rejectionReason: '',
        reservationHeld: true,
        submittedAt: null,
        paidAt: null,
        version: 0,
        createdBy: user.id,
      });
    } catch (error) {
      await this.cost.release(scope, input.assignmentId, input.amount);
      throw error;
    }
  }

  /**
   * Edit a draft, or revise a rejected invoice (which becomes a draft again and must fit the agreed cost
   * once more). A change in amount adjusts the reserved cost by the difference.
   */
  async update(user: AuthUser, id: string, input: UpdateInvoiceInput): Promise<Invoice> {
    this.policy.assertIsContractor(user);
    const scope = scopeOf(user);
    const current = await this.get(user, id);
    if (current.status !== 'DRAFT' && current.status !== 'REJECTED') {
      throw unprocessable(
        'INVOICE_LOCKED',
        `A ${current.status.toLowerCase()} invoice cannot be edited`,
      );
    }
    if (current.version !== input.version) {
      throw conflict('VERSION_CONFLICT', 'Invoice was changed by someone else', {
        current: toInvoiceDto(current),
      });
    }

    // undefined: leave the link as it is; null: unlink; otherwise link to that (checked) task.
    let linkedTask: { id: string; title: string } | null | undefined;
    if (input.taskId === null) linkedTask = null;
    else if (input.taskId) {
      const assignment = await this.assignments.getOrThrow(
        scope,
        current.assignmentId,
        'Assignment',
      );
      linkedTask = await this.taskForAssignment(scope, input.taskId, assignment);
    }
    const newAmount = input.amount ?? current.amount;
    const revising = current.status === 'REJECTED';
    // How much more cost must be set aside: all of it when reviving a rejected invoice, else the difference.
    const reserveMore = revising ? newAmount : newAmount - current.amount;
    if (reserveMore > 0) await this.reserveOrRefuse(scope, current.assignmentId, reserveMore);
    else if (reserveMore < 0) await this.cost.release(scope, current.assignmentId, -reserveMore);

    try {
      const patch: Partial<Invoice> = {
        amount: newAmount,
        description: input.description ?? current.description,
        ...(linkedTask !== undefined && {
          taskId: linkedTask?.id ?? null,
          taskTitle: linkedTask?.title ?? null,
        }),
        ...(revising
          ? { status: 'DRAFT' as const, rejectionReason: '', reservationHeld: true }
          : {}),
      };
      return await this.invoices.updateVersionedOrThrow(
        scope,
        id,
        input.version,
        patch,
        'Invoice',
        (c) => toInvoiceDto(c),
      );
    } catch (error) {
      // The edit did not land, so undo the change to the reserved cost.
      if (reserveMore > 0) await this.cost.release(scope, current.assignmentId, reserveMore);
      else if (reserveMore < 0) await this.cost.reserve(scope, current.assignmentId, -reserveMore);
      throw error;
    }
  }

  /** Send a draft for approval. Of two simultaneous submits exactly one succeeds. */
  async submit(user: AuthUser, id: string): Promise<Invoice> {
    this.policy.assertIsContractor(user);
    const scope = scopeOf(user);
    const invoice = await this.get(user, id);
    const submitted = await this.invoices.transition(scope, id, ['DRAFT'], {
      status: 'SUBMITTED',
      submittedAt: this.clock.now(),
    });
    if (!submitted) {
      throw conflict(
        'INVOICE_NOT_DRAFT',
        `Only draft invoices can be submitted (this one is ${invoice.status.toLowerCase()})`,
      );
    }
    try {
      const approval = await this.approvals.open(scope, {
        type: 'CONTRACTOR_INVOICE',
        subjectId: id,
        projectId: invoice.projectId,
        title: `Invoice ${invoice.number} from ${invoice.contractorName}`,
        description: invoice.description,
        amount: invoice.amount,
        requestedBy: { id: user.id, name: user.name },
      });
      const linked = await this.invoices.updatePlain(scope, id, { approvalId: approval.id });
      await this.announce(user.id, linked ?? submitted);
      return linked ?? submitted;
    } catch (error) {
      await this.invoices.transition(scope, id, ['SUBMITTED'], {
        status: 'DRAFT',
        submittedAt: null,
      });
      throw error;
    }
  }

  /** The contractor takes a submitted invoice back to draft (the open approval is cancelled). */
  async withdraw(user: AuthUser, id: string): Promise<Invoice> {
    this.policy.assertIsContractor(user);
    const invoice = await this.get(user, id);
    if (invoice.status !== 'SUBMITTED' || !invoice.approvalId) {
      throw conflict('INVOICE_NOT_SUBMITTED', 'Only a submitted invoice can be withdrawn');
    }
    await this.approvals.cancel(user, invoice.approvalId, 'Withdrawn by contractor');
    return this.invoices.getOrThrow(scopeOf(user), id, 'Invoice');
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    this.policy.assertIsContractor(user);
    const scope = scopeOf(user);
    const invoice = await this.get(user, id);
    if (invoice.status !== 'DRAFT')
      throw unprocessable('INVOICE_LOCKED', 'Only draft invoices can be deleted');
    // Give the cost back first (once), then delete; a failure in between only leaves cost set aside.
    await this.cost.releaseInvoice(scope, invoice);
    if (!(await this.invoices.deleteIfStatus(scope, id, 'DRAFT'))) {
      throw conflict('INVOICE_LOCKED', 'The invoice changed while it was being deleted');
    }
  }

  /** Staff pay an approved invoice. The expense is recorded once even if two people click at the same time. */
  async markPaid(user: AuthUser, id: string): Promise<Invoice> {
    this.policy.assertNotContractor(user);
    if (!levelAtLeast(user.permissions.invoices, 'EDIT'))
      throw forbidden('You cannot pay invoices');
    const scope = scopeOf(user);
    const invoice = await this.get(user, id);
    if (invoice.status !== 'APPROVED') {
      throw conflict(
        'INVOICE_NOT_APPROVED',
        `Only approved invoices can be paid (this one is ${invoice.status.toLowerCase()})`,
      );
    }
    // Record the expense first: it is keyed by the invoice, so doing it twice is harmless, and a crash
    // before the status change just means the next attempt finishes the job.
    await this.expenses.record(scope, {
      projectId: invoice.projectId,
      category: 'SUBCONTRACTOR',
      amount: invoice.amount,
      sourceType: 'CONTRACTOR_INVOICE',
      sourceId: invoice.id,
      description: `Invoice ${invoice.number} paid to ${invoice.contractorName}`,
      createdBy: user.id,
    });
    const paid = await this.invoices.transition(scope, id, ['APPROVED'], {
      status: 'PAID',
      paidAt: this.clock.now(),
    });
    if (!paid) throw conflict('INVOICE_NOT_APPROVED', 'This invoice was just paid by someone else');
    await this.announce(user.id, paid);
    return paid;
  }

  // ----------------------------------------------------------------- helpers

  /**
   * Who sees which invoices, plus the optional filters. One method for the list and the summary, so
   * the totals can never include an invoice the list would hide.
   */
  private async visibleFilter(
    user: AuthUser,
    query: Pick<
      ListInvoicesQuery,
      'status' | 'projectId' | 'contractorId' | 'assignmentId' | 'taskId'
    >,
  ): Promise<object> {
    const conditions: object[] = [this.policy.visibilityFilter(user)];
    if (!isContractor(user)) {
      const ids = await this.access.accessibleProjectIds(user);
      if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    }
    if (query.status) conditions.push({ status: query.status });
    if (query.projectId) conditions.push({ projectId: query.projectId });
    if (query.contractorId) conditions.push({ contractorId: query.contractorId });
    if (query.assignmentId) conditions.push({ assignmentId: query.assignmentId });
    if (query.taskId) conditions.push({ taskId: query.taskId });
    const active = conditions.filter((c) => Object.keys(c).length > 0);
    // MongoDB rejects an empty `$and` in an aggregation, so "no conditions" must be an empty filter.
    return active.length > 0 ? { $and: active } : {};
  }

  /** The task an invoice bills for must be this contractor's work, in the assignment's project. */
  private async taskForAssignment(
    scope: TenantScope,
    taskId: string,
    assignment: { projectId: string; contractorId: string },
  ): Promise<{ id: string; title: string }> {
    const task = await this.tasks.findById(scope, taskId);
    if (
      !task ||
      task.projectId !== assignment.projectId ||
      task.contractorId !== assignment.contractorId
    ) {
      throw unprocessable(
        'TASK_NOT_IN_ASSIGNMENT',
        'The invoice can only be for one of your tasks in this project',
      );
    }
    return { id: task.id, title: task.title };
  }

  private async reserveOrRefuse(scope: TenantScope, assignmentId: string, amount: number) {
    if (await this.cost.reserve(scope, assignmentId, amount)) return;
    const assignment = await this.assignments.findById(scope, assignmentId);
    throw unprocessable(
      'EXCEEDS_AGREED_COST',
      'This invoice would exceed the agreed cost of the assignment',
      {
        agreedCost: assignment?.agreedCost,
        alreadyInvoiced: assignment?.invoicedAmount,
        requested: amount,
      },
    );
  }

  private announce(actorId: string, invoice: Invoice) {
    return this.bus.publish({
      type: 'invoice.updated',
      organizationId: invoice.organizationId,
      actorId,
      projectId: invoice.projectId,
      payload: {
        invoice: toInvoiceDto(invoice),
        status: invoice.status,
        contractorId: invoice.contractorId,
      },
    });
  }
}
