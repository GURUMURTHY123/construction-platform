import type { Ref } from 'react';
import { Bell } from 'lucide-react';
import { IconButton } from '@/components/ui';

interface NotificationBellProps {
  /** The real unread count (NotificationCenter supplies it); 0 hides the badge. */
  unreadCount?: number;
  onClick?: () => void;
  /** True while the notification panel is open (announced to screen readers). */
  expanded?: boolean;
  /** Lets the panel return focus to the button when it closes. */
  buttonRef?: Ref<HTMLButtonElement>;
}

export function NotificationBell({
  unreadCount = 0,
  onClick,
  expanded,
  buttonRef,
}: NotificationBellProps) {
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
  return (
    <span className="relative inline-flex">
      <IconButton
        ref={buttonRef}
        aria-label={label}
        aria-haspopup={expanded === undefined ? undefined : 'dialog'}
        aria-expanded={expanded}
        icon={<Bell className="size-5" />}
        onClick={onClick}
      />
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
