import { Bell } from 'lucide-react';
import { IconButton } from '@/components/ui';

interface NotificationBellProps {
  /** Later features pass the real unread count; 0 hides the badge. */
  unreadCount?: number;
  onClick?: () => void;
}

export function NotificationBell({ unreadCount = 0, onClick }: NotificationBellProps) {
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
  return (
    <span className="relative inline-flex">
      <IconButton aria-label={label} icon={<Bell className="size-5" />} onClick={onClick} />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-5 font-semibold text-on-solid ring-2 ring-surface-raised"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </span>
  );
}
