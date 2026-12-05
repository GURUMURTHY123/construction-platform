/* Event payloads are shaped by whichever service published them; this file reads them defensively. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NotificationRule } from '../notifications/notification-rules';
import type { ApproverResolver } from './approver-resolver';

/**
 * Approval notifications: tell the people who can decide a stage that something is waiting, and tell the
 * requester when the decision is final.
 */
export function buildApprovalNotificationRules(resolver: ApproverResolver): NotificationRule[] {
  const waitingFor = async (organizationId: string, approval: any) =>
    (await resolver.eligibleUserIds({ organizationId }, approval)).map((userId) => ({
      userId,
      type: 'APPROVAL_REQUESTED' as const,
      title: `Approval needed: ${approval.title}`,
      body: approval.description,
      priority: 'HIGH' as const,
      resource: { type: 'approval', id: approval.id, projectId: approval.projectId },
    }));

  return [
    {
      on: 'approval.created',
      recipients: (event) => waitingFor(event.organizationId, (event.payload as any).approval),
    },
    {
      on: 'approval.updated',
      async recipients(event) {
        const { approval, decision, comment } = event.payload as any;
        // Approved at one stage and now waiting at the next: tell the next approvers.
        if (approval.status === 'PENDING') return waitingFor(event.organizationId, approval);
        if (approval.requestedBy === event.actorId) return [];
        const outcome =
          decision === 'REJECT' ? 'rejected' : decision === 'CANCEL' ? 'cancelled' : 'approved';
        return [
          {
            userId: approval.requestedBy,
            type: 'APPROVAL_DECIDED' as const,
            title: `Your request was ${outcome}: ${approval.title}`,
            body: comment ?? '',
            priority: 'HIGH' as const,
            resource: { type: 'approval', id: approval.id, projectId: approval.projectId },
          },
        ];
      },
    },
  ];
}
