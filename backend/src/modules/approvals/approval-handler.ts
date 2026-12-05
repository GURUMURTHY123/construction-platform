import type { ApprovalType } from '@site/shared';
import type { Approval } from './approvals.repository';

/** Who made the decision (also used when an unapplied outcome is retried later). */
export interface ActorRef {
  id: string;
  name: string;
}

/**
 * What happens to the thing being approved once a decision is final. Each approval type has one handler.
 * Handlers must be safe to run twice, because a failed run is retried: they move the subject with a
 * guarded status change that does nothing if it has already happened.
 */
export interface ApprovalSubjectHandler {
  readonly type: ApprovalType;
  onApproved(approval: Approval, decidedBy: ActorRef): Promise<void>;
  onRejected(approval: Approval, decidedBy: ActorRef): Promise<void>;
  onCancelled(approval: Approval, decidedBy: ActorRef): Promise<void>;
}

/** Adding a new approvable thing means registering one more handler; the engine does not change. */
export class ApprovalHandlerRegistry {
  private readonly handlers = new Map<ApprovalType, ApprovalSubjectHandler>();

  register(handler: ApprovalSubjectHandler): void {
    this.handlers.set(handler.type, handler);
  }

  get(type: ApprovalType): ApprovalSubjectHandler {
    const handler = this.handlers.get(type);
    if (!handler) throw new Error(`No approval handler registered for ${type}`);
    return handler;
  }
}
