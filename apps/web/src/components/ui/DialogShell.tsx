import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type DialogPlacement = 'center' | 'right' | 'left';

interface DialogShellProps {
  open: boolean;
  onClose: () => void;
  /** id of the element that titles the dialog (aria-labelledby). */
  labelledBy: string;
  describedBy?: string;
  placement?: DialogPlacement;
  /** Tailwind classes for the panel itself (width, height, radius). */
  panelClassName?: string;
  children: ReactNode;
}

const layout: Record<DialogPlacement, { wrapper: string; panel: string }> = {
  center: {
    wrapper: 'items-end justify-center p-0 sm:items-center sm:p-4',
    panel: 'animate-pop-in rounded-t-card sm:rounded-card',
  },
  right: { wrapper: 'justify-end', panel: 'animate-slide-in-right h-full' },
  left: { wrapper: 'justify-start', panel: 'animate-slide-in-left h-full' },
};

/**
 * The accessibility behaviour shared by Modal, Drawer and the mobile navigation:
 * rendered in a portal, role="dialog" + aria-modal, focus moves in and is trapped, Escape and a
 * click on the backdrop close it, background scroll is locked, and focus returns to whatever
 * had it before the dialog opened.
 */
export function DialogShell({ open, ...props }: DialogShellProps) {
  if (!open) return null;
  return createPortal(<DialogContent {...props} />, document.body);
}

function DialogContent({
  onClose,
  labelledBy,
  describedBy,
  placement = 'center',
  panelClassName,
  children,
}: Omit<DialogShellProps, 'open'>) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Always call the latest onClose without re-running the focus effect on every render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (!panel) return;

    // Prefer an element marked data-autofocus, then the first focusable one, then the panel.
    const initial =
      panel.querySelector<HTMLElement>('[data-autofocus]') ??
      panel.querySelector<HTMLElement>(FOCUSABLE) ??
      panel;
    initial.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex animate-fade-in bg-overlay',
        layout[placement].wrapper,
      )}
      onMouseDown={(event) => {
        // Only a press on the backdrop itself counts as "outside"; presses inside bubble up here too.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={cn(
          'flex max-h-full flex-col border bg-surface-raised shadow-overlay outline-none',
          layout[placement].panel,
          panelClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
