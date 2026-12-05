import {
  AlarmClock,
  Bell,
  BadgeCheck,
  ClipboardCheck,
  FolderKanban,
  ListTodo,
  MessageSquare,
  Package,
  Receipt,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationPriority, NotificationType } from '@site/shared';
import { cn } from '@/lib/cn';

const ICONS: Record<NotificationType, LucideIcon> = {
  TASK_ASSIGNED: ListTodo,
  COMMENT_ADDED: MessageSquare,
  ADDED_TO_PROJECT: UserPlus,
  APPROVAL_REQUESTED: ClipboardCheck,
  APPROVAL_DECIDED: BadgeCheck,
  DEADLINE_APPROACHING: AlarmClock,
  MATERIAL_REQUEST_UPDATED: Package,
  INVOICE_UPDATED: Receipt,
  PROJECT_UPDATED: FolderKanban,
};

/** A round icon per notification type; urgent ones switch to the danger colours. */
export function NotificationIcon({
  type,
  priority,
}: {
  type: NotificationType;
  priority: NotificationPriority;
}) {
  const Icon = ICONS[type] ?? Bell;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full',
        priority === 'HIGH' ? 'bg-danger-soft text-danger-ink' : 'bg-brand-soft text-brand-strong',
      )}
    >
      <Icon className="size-4.5" />
    </span>
  );
}
