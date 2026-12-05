import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NotificationDto } from '@site/shared';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { useDismiss } from '@/lib/hooks';
import {
  useMarkRead,
  useNotificationRealtime,
  useNotificationsEnabled,
  useUnreadCount,
} from './hooks';
import { notificationPath } from './notification-path';
import { NotificationPanel } from './NotificationPanel';

/**
 * The bell in the top bar with its live unread count and dropdown. It is mounted once for the whole
 * signed-in session, which is also what keeps the realtime subscription alive.
 */
export function NotificationCenter() {
  const enabled = useNotificationsEnabled();
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const navigate = useNavigate();
  useNotificationRealtime();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    // Hand focus back to the bell so keyboard users do not lose their place.
    triggerRef.current?.focus();
  }, []);
  useDismiss(containerRef, open, close);

  // Move focus into the panel when it opens so Tab and Escape work straight away.
  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  const openItem = (notification: NotificationDto) => {
    if (!notification.readAt) markRead.mutate(notification);
    setOpen(false);
    navigate(notificationPath(notification.resource));
  };

  return (
    <div
      ref={containerRef}
      className="relative"
      // Tabbing out of the panel to another control closes it, like a menu.
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (open && next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <NotificationBell
        unreadCount={enabled ? (unread.data ?? 0) : 0}
        expanded={open}
        buttonRef={triggerRef}
        onClick={() => setOpen((current) => !current)}
      />
      {open && <NotificationPanel ref={panelRef} available={enabled} onOpenItem={openItem} />}
    </div>
  );
}
