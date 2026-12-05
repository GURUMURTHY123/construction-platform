import type { Tone } from '@/components/ui';

/** The kinds of record the audit trail describes (the `resourceType` the server writes). */
export const RESOURCE_TYPES = [
  'project',
  'task',
  'comment',
  'milestone',
  'material',
  'materialRequest',
  'approval',
  'invoice',
  'contractor',
  'assignment',
] as const;

/** The events written to the trail (the `action` the server writes). */
export const AUDIT_ACTIONS = [
  'project.created',
  'project.updated',
  'task.created',
  'task.updated',
  'task.moved',
  'task.deleted',
  'comment.created',
  'milestone.updated',
  'material.updated',
  'materialRequest.created',
  'materialRequest.updated',
  'approval.created',
  'approval.updated',
  'invoice.updated',
  'contractor.assigned',
  'progress.submitted',
] as const;

/** "materialRequest" to "Material request"; also "IN_PROGRESS" to "In progress". */
export function humanize(text: string): string {
  const words = text
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const resourceLabel = (type: string): string => humanize(type);
export const actionLabel = (action: string): string => humanize(action);

const RESOURCE_TONES: Record<string, Tone> = {
  project: 'brand',
  task: 'info',
  comment: 'neutral',
  milestone: 'warning',
  material: 'success',
  materialRequest: 'success',
  approval: 'warning',
  invoice: 'info',
  contractor: 'brand',
  assignment: 'neutral',
};

export const resourceTone = (type: string): Tone => RESOURCE_TONES[type] ?? 'neutral';
