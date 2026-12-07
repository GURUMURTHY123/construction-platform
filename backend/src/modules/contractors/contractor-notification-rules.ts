/* Event payloads are shaped by whichever service published them; this file reads them defensively. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NotificationRule } from '../notifications/notification-rules';
import type { ProjectRepository } from '../projects/projects.repository';
import type { ContractorRepository } from './contractors.repository';

/**
 * Tells contractors about new work and payments, and project managers about reported progress and
 * contractors' comments.
 */
export function buildContractorNotificationRules(
  projects: ProjectRepository,
  contractors: ContractorRepository,
): NotificationRule[] {
  return [
    {
      on: 'contractor.assigned',
      recipients(event) {
        const p = event.payload as any;
        if (p.kind !== 'ASSIGNED' || !p.contractorUserId) return [];
        return [
          {
            userId: p.contractorUserId,
            type: 'ADDED_TO_PROJECT',
            title: 'You were assigned new work',
            body: `${p.assignment.scope} (${p.projectName})`,
            priority: 'HIGH',
            resource: {
              type: 'assignment',
              id: p.assignment.id,
              projectId: event.projectId ?? null,
            },
          },
        ];
      },
    },
    {
      // The assignee hears about every comment (core rule). A contractor's comment is often something
      // only a manager can act on, such as a material to add to the catalog, so the project's managers
      // hear about it too.
      on: 'comment.created',
      async recipients(event) {
        const p = event.payload as any;
        if (!p.byContractor || !event.projectId) return [];
        const project = await projects.findById(
          { organizationId: event.organizationId },
          event.projectId,
        );
        return (project?.team ?? [])
          .filter(
            (member) =>
              member.projectRole === 'MANAGER' &&
              member.userId !== event.actorId &&
              member.userId !== p.assigneeId,
          )
          .map((member) => ({
            userId: member.userId,
            type: 'COMMENT_ADDED' as const,
            title: `${p.comment?.authorName ?? 'A contractor'} commented on "${p.taskTitle}"`,
            body: p.comment?.body ?? '',
            resource: { type: 'task', id: p.taskId, projectId: event.projectId ?? null },
          }));
      },
    },
    {
      on: 'progress.submitted',
      async recipients(event) {
        const p = event.payload as any;
        const project = event.projectId
          ? await projects.findById({ organizationId: event.organizationId }, event.projectId)
          : null;
        return (project?.team ?? [])
          .filter((member) => member.projectRole === 'MANAGER' && member.userId !== event.actorId)
          .map((member) => ({
            userId: member.userId,
            type: 'PROJECT_UPDATED' as const,
            title: `${p.contractorName} reported ${p.progress.percentComplete}% complete`,
            body: p.progress.notes,
            resource: {
              type: 'assignment',
              id: p.assignment.id,
              projectId: event.projectId ?? null,
            },
          }));
      },
    },
    {
      on: 'invoice.updated',
      async recipients(event) {
        const p = event.payload as any;
        // Approval and rejection are announced by the approval notifications; payment is announced here.
        if (p.status !== 'PAID') return [];
        const contractor = await contractors.findById(
          { organizationId: event.organizationId },
          p.contractorId,
        );
        return contractor?.userId
          ? [
              {
                userId: contractor.userId,
                type: 'INVOICE_UPDATED' as const,
                title: `Invoice ${p.invoice.number} was paid`,
                body: `${p.invoice.amount}`,
                resource: { type: 'invoice', id: p.invoice.id, projectId: event.projectId ?? null },
              },
            ]
          : [];
      },
    },
  ];
}
