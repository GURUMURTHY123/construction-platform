/* Event payloads are shaped by whichever service published them; this file reads them defensively. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { EventType } from '@site/shared';
import type { FieldChange } from '../../common/diff';
import type { DomainEvent } from '../../common/events';

/**
 * How each important event is written into the audit trail: what kind of thing it is about, which one,
 * a readable sentence and (for updates) the field-level changes. Supporting a new event means adding one
 * entry here; the subscriber does not change.
 */
export interface AuditDescriptor {
  resourceType: string;
  /** Return false to leave this particular event out of the trail. */
  include?(event: DomainEvent): boolean;
  resourceId(event: DomainEvent): string | null;
  summary(event: DomainEvent): string;
  meta?(event: DomainEvent): FieldChange[];
}

// Event payloads are shaped by their services; these helpers read them defensively.
const p = (e: DomainEvent) => (e.payload ?? {}) as Record<string, any>;
const changesOf = (e: DomainEvent): FieldChange[] =>
  Array.isArray(p(e).changes) ? p(e).changes : [];

export const AUDIT_DESCRIPTORS: Partial<Record<EventType, AuditDescriptor>> = {
  'project.created': {
    resourceType: 'project',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => `Created project ${p(e).code} "${p(e).name}"`,
  },
  'project.updated': {
    resourceType: 'project',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => (p(e).section ? `Changed the project ${p(e).section}s` : 'Updated the project'),
    meta: changesOf,
  },
  'task.created': {
    resourceType: 'task',
    resourceId: (e) => p(e).task?.id ?? null,
    summary: (e) => `Created task "${p(e).task?.title}"`,
  },
  'task.updated': {
    resourceType: 'task',
    resourceId: (e) => p(e).task?.id ?? null,
    summary: (e) => (p(e).task ? `Updated task "${p(e).task.title}"` : 'Reordered a column'),
    meta: changesOf,
  },
  'task.moved': {
    resourceType: 'task',
    resourceId: (e) => p(e).task?.id ?? null,
    summary: (e) => `Moved task "${p(e).task?.title}" from ${p(e).from} to ${p(e).to}`,
    meta: (e) => [{ field: 'status', oldValue: p(e).from, newValue: p(e).to }],
  },
  'task.deleted': {
    resourceType: 'task',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => `Deleted task "${p(e).title}"`,
  },
  'task.clockedIn': {
    resourceType: 'task',
    resourceId: (e) => p(e).taskId ?? null,
    summary: (e) => `Clocked in on "${p(e).taskTitle}"`,
  },
  'task.clockedOut': {
    resourceType: 'task',
    resourceId: (e) => p(e).taskId ?? null,
    summary: (e) => {
      const s = p(e).session ?? {};
      const who = s.forced ? `Clocked ${s.userName} out of` : 'Clocked out of';
      return `${who} "${p(e).taskTitle}" after ${s.minutes ?? 0} min`;
    },
  },
  'comment.created': {
    resourceType: 'comment',
    resourceId: (e) => p(e).comment?.id ?? null,
    summary: (e) => `Commented on "${p(e).taskTitle}"`,
  },
  'document.uploaded': {
    resourceType: 'document',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => `Uploaded ${String(p(e).category).toLowerCase()} "${p(e).name}"`,
  },
  'document.deleted': {
    resourceType: 'document',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => `Deleted "${p(e).name}"`,
  },
  'milestone.updated': {
    resourceType: 'milestone',
    resourceId: (e) => p(e).id ?? null,
    summary: (e) => `Milestone "${p(e).name}" is ${String(p(e).status ?? '').toLowerCase()}`,
  },
  'material.updated': {
    resourceType: 'material',
    // Stock moved by requests is already described by the request's own events; keep manual changes here.
    include: (e) => ['CREATE', 'EDIT', 'ADJUST', 'RECEIPT'].includes(p(e).reason),
    resourceId: (e) => p(e).material?.id ?? null,
    summary: (e) => {
      const m = p(e).material;
      const what: Record<string, string> = {
        CREATE: 'Added material',
        EDIT: 'Edited material',
        ADJUST: 'Adjusted stock of',
        RECEIPT: 'Received stock of',
      };
      return `${what[p(e).reason] ?? 'Changed'} ${m?.sku} "${m?.name}"`;
    },
    meta: changesOf,
  },
  'materialRequest.created': {
    resourceType: 'materialRequest',
    resourceId: (e) => p(e).request?.id ?? null,
    summary: (e) => `Requested ${p(e).request?.quantity} x ${p(e).request?.materialName}`,
  },
  'materialRequest.updated': {
    resourceType: 'materialRequest',
    resourceId: (e) => p(e).request?.id ?? null,
    summary: (e) =>
      `Material request for ${p(e).request?.materialName} is ${String(p(e).status).toLowerCase()}`,
  },
  'approval.created': {
    resourceType: 'approval',
    resourceId: (e) => p(e).approval?.id ?? null,
    summary: (e) => `Asked for approval: ${p(e).approval?.title}`,
  },
  'approval.updated': {
    resourceType: 'approval',
    resourceId: (e) => p(e).approval?.id ?? null,
    summary: (e) => {
      const verb: Record<string, string> = {
        APPROVE: 'Approved',
        REJECT: 'Rejected',
        CANCEL: 'Cancelled',
      };
      return `${verb[p(e).decision] ?? 'Updated'}: ${p(e).approval?.title}`;
    },
    meta: (e) => [
      { field: 'comment', oldValue: null, newValue: p(e).comment ?? '' },
      { field: 'status', oldValue: null, newValue: p(e).approval?.status },
    ],
  },
  'contractor.assigned': {
    resourceType: 'contractor',
    resourceId: (e) => p(e).contractorId ?? null,
    summary: (e) => {
      if (p(e).kind === 'ASSIGNED')
        return `Assigned ${p(e).assignment?.contractorName} to "${p(e).assignment?.scope}"`;
      if (p(e).kind === 'ASSIGNMENT_UPDATED')
        return `Updated the assignment "${p(e).assignment?.scope}"`;
      return `Updated contractor ${p(e).contractor?.name}`;
    },
    meta: changesOf,
  },
  'progress.submitted': {
    resourceType: 'assignment',
    resourceId: (e) => p(e).assignment?.id ?? null,
    summary: (e) => `${p(e).contractorName} reported ${p(e).progress?.percentComplete}% complete`,
  },
  'invoice.updated': {
    resourceType: 'invoice',
    resourceId: (e) => p(e).invoice?.id ?? null,
    summary: (e) => `Invoice ${p(e).invoice?.number} is ${String(p(e).status).toLowerCase()}`,
  },
};
