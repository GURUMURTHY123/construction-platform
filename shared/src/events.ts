/** Names of domain events published on the server event bus (and relayed to clients over sockets). */
export const EVENT_TYPES = [
  'project.created',
  'project.updated',
  'task.created',
  'task.updated',
  'task.moved',
  'task.deleted',
  'task.clockedIn',
  'task.clockedOut',
  'comment.created',
  'material.updated',
  'materialRequest.created',
  'materialRequest.updated',
  'approval.created',
  'approval.updated',
  'invoice.updated',
  'milestone.updated',
  'document.uploaded',
  'document.deleted',
  'contractor.assigned',
  'progress.submitted',
  'recurringTemplate.updated',
  'notification.created',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Events a connected browser should receive, grouped by the room they are sent to. */
export const PROJECT_ROOM_EVENTS: readonly EventType[] = [
  'project.updated',
  'task.created',
  'task.updated',
  'task.moved',
  'task.deleted',
  'task.clockedIn',
  'task.clockedOut',
  'comment.created',
  'milestone.updated',
  'document.uploaded',
  'document.deleted',
  'materialRequest.created',
  'materialRequest.updated',
  'approval.created',
  'approval.updated',
  'invoice.updated',
  'contractor.assigned',
  'progress.submitted',
];
export const ORG_ROOM_EVENTS: readonly EventType[] = ['material.updated', 'project.created'];
