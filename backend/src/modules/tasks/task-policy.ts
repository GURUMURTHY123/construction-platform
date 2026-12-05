import { levelAtLeast } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { forbidden, notFound } from '../../common/errors';
import type { Task } from './tasks.repository';

/**
 * Task rules that roles alone cannot express. Contractors are outside the company: they see only tasks
 * assigned to their contractor profile, may update status and comment, and may do nothing else.
 */
export class TaskPolicy {
  isContractor(user: AuthUser): boolean {
    return user.contractorId !== null || user.roleKey === 'CONTRACTOR';
  }

  /** Extra list condition for the caller (an empty object means "no extra restriction"). */
  visibilityFilter(user: AuthUser): Record<string, unknown> {
    if (!this.isContractor(user)) return {};
    return { contractorId: user.contractorId ?? '__none__' };
  }

  /** 404 (not 403) when a contractor asks for a task that is not theirs. */
  assertVisible(user: AuthUser, task: Task): void {
    if (
      this.isContractor(user) &&
      (!user.contractorId || task.contractorId !== user.contractorId)
    ) {
      throw notFound('Task');
    }
  }

  assertCanCreate(user: AuthUser): void {
    if (this.isContractor(user) || !levelAtLeast(user.permissions.tasks, 'EDIT')) {
      throw forbidden('You cannot create tasks');
    }
  }

  assertCanEditFields(user: AuthUser): void {
    if (this.isContractor(user))
      throw forbidden('Contractors can only update the status of their tasks');
  }

  /** Only the company confirms a task as finished; a contractor can take it as far as REVIEW. */
  assertCanMoveTo(user: AuthUser, status: string): void {
    if (this.isContractor(user) && status === 'DONE') {
      throw forbidden('Only the project team can mark a task as done; move it to Review instead');
    }
  }

  assertCanDelete(user: AuthUser): void {
    if (this.isContractor(user) || !levelAtLeast(user.permissions.tasks, 'FULL')) {
      throw forbidden('You cannot delete tasks');
    }
  }
}
