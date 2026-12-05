/* Event payloads are shaped by whichever service published them; this file reads them defensively. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { EventType } from '@site/contracts';
import type { DomainEvent } from '../../core/events';
import type { NotificationDraft } from './notifications.service';

/**
 * One rule = "when this event happens, tell these people this". Rules are plain data-in, data-out, so a new
 * kind of notification is a new rule in the list; the subscriber and the service do not change.
 */
export interface NotificationRule {
  readonly on: EventType;
  recipients(event: DomainEvent): NotificationDraft[] | Promise<NotificationDraft[]>;
}

const p = (e: DomainEvent) => (e.payload ?? {}) as Record<string, any>;

/** Never notify someone about their own action. */
const notSelf = (event: DomainEvent, userId: string | null | undefined): userId is string =>
  !!userId && userId !== event.actorId;

const taskAssigned = (event: DomainEvent, task: any): NotificationDraft[] =>
  notSelf(event, task?.assigneeId)
    ? [
        {
          userId: task.assigneeId,
          type: 'TASK_ASSIGNED',
          title: 'You were assigned a task',
          body: task.title,
          priority: task.priority === 'URGENT' || task.priority === 'HIGH' ? 'HIGH' : 'LOW',
          resource: { type: 'task', id: task.id, projectId: task.projectId },
        },
      ]
    : [];

export const coreNotificationRules: NotificationRule[] = [
  {
    on: 'task.created',
    recipients: (e) => taskAssigned(e, p(e).task),
  },
  {
    on: 'task.updated',
    // Only when the assignee actually changed.
    recipients: (e) =>
      p(e).task && p(e).previousAssigneeId !== p(e).assigneeId ? taskAssigned(e, p(e).task) : [],
  },
  {
    on: 'comment.created',
    recipients: (e) =>
      notSelf(e, p(e).assigneeId)
        ? [
            {
              userId: p(e).assigneeId,
              type: 'COMMENT_ADDED',
              title: `New comment on "${p(e).taskTitle}"`,
              body: p(e).comment?.body ?? '',
              resource: { type: 'task', id: p(e).taskId, projectId: e.projectId ?? null },
            },
          ]
        : [],
  },
  {
    on: 'project.updated',
    recipients: (e) =>
      (Array.isArray(p(e).teamAdded) ? (p(e).teamAdded as string[]) : [])
        .filter((userId) => notSelf(e, userId))
        .map((userId) => ({
          userId,
          type: 'ADDED_TO_PROJECT' as const,
          title: 'You were added to a project',
          body: p(e).projectName ?? '',
          resource: { type: 'project', id: p(e).id, projectId: p(e).id },
        })),
  },
];
