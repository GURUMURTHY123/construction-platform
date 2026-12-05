import type { NotificationDto } from '@site/shared';

/**
 * Where clicking a notification should take you, based on the record it is about. Unknown kinds
 * go to the dashboard rather than a broken link.
 */
export function notificationPath(resource: NotificationDto['resource']): string {
  const { type, id, projectId } = resource;
  switch (type) {
    case 'task':
      // Without a project id there is no board to open, so fall back to the project list.
      return projectId ? `/projects/${projectId}?tab=board&task=${id}` : '/projects';
    case 'project':
      return `/projects/${id}`;
    case 'approval':
      return `/approvals?focus=${id}`;
    case 'invoice':
      return '/invoices';
    case 'assignment':
      return '/contractors';
    case 'milestone':
      return projectId ? `/projects/${projectId}?tab=plan` : '/projects';
    default:
      return '/';
  }
}
