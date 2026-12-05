import type { MaterialRequestStatus } from '@site/shared';
import type { EventBus } from '../../common/events';
import type { Clock } from '../../common/ports';
import type { ActorRef, ApprovalSubjectHandler } from '../approvals/approval-handler';
import type { Approval } from '../approvals/approvals.repository';
import type { InventoryService } from '../materials/inventory.service';
import { toMaterialRequestDto } from './material-requests.mapper';
import type { MaterialRequest, MaterialRequestRepository } from './material-requests.repository';

/**
 * What a final approval decision does to a material request:
 *  - approved: the request becomes APPROVED and keeps its reserved stock until it is issued;
 *  - rejected or cancelled: the request closes and the reserved stock goes back, exactly once.
 * Both are safe to run twice (the status change is guarded and the stock release is keyed by request).
 */
export class MaterialRequestApprovalHandler implements ApprovalSubjectHandler {
  readonly type = 'MATERIAL_REQUEST' as const;

  constructor(
    private readonly requests: MaterialRequestRepository,
    private readonly inventory: InventoryService,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  async onApproved(approval: Approval, decidedBy: ActorRef): Promise<void> {
    await this.close(approval, decidedBy, 'APPROVED');
  }

  async onRejected(approval: Approval, decidedBy: ActorRef): Promise<void> {
    const request = await this.close(approval, decidedBy, 'REJECTED');
    if (request) await this.releaseReservation(request, decidedBy.id);
  }

  async onCancelled(approval: Approval, decidedBy: ActorRef): Promise<void> {
    const request = await this.close(approval, decidedBy, 'CANCELLED');
    if (request) await this.releaseReservation(request, decidedBy.id);
  }

  /** Moves the request out of PENDING; if that already happened, just reads it back. */
  private async close(approval: Approval, decidedBy: ActorRef, status: MaterialRequestStatus) {
    const scope = { organizationId: approval.organizationId };
    const moved = await this.requests.transition(scope, approval.subjectId, ['PENDING'], {
      status,
      decidedAt: this.clock.now(),
    });
    if (moved) {
      await this.bus.publish({
        type: 'materialRequest.updated',
        organizationId: scope.organizationId,
        actorId: decidedBy.id,
        projectId: moved.projectId,
        payload: { request: toMaterialRequestDto(moved), status },
      });
    }
    return moved ?? (await this.requests.findById(scope, approval.subjectId));
  }

  private async releaseReservation(request: MaterialRequest, actorId: string): Promise<void> {
    // The key is derived from the request, so a repeated release changes nothing.
    await this.inventory.release(
      { organizationId: request.organizationId },
      request.materialId,
      request.quantity,
      {
        actorId,
        uniqueKey: `release:${request.id}`,
        requestId: request.id,
        projectId: request.projectId,
        reason: 'Request not fulfilled',
      },
    );
  }
}
