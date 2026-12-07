import type { ReactNode } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

const TONES = {
  danger: { box: 'border-danger/30 bg-danger-soft text-danger-ink', icon: CircleAlert },
  warning: { box: 'border-warning/30 bg-warning-soft text-warning-ink', icon: TriangleAlert },
  info: { box: 'border-info/30 bg-info-soft text-info-ink', icon: Info },
} as const;

export interface AlertProps {
  tone?: keyof typeof TONES;
  title?: string;
  children: ReactNode;
  /** Buttons such as "Load latest values", shown under the message. */
  action?: ReactNode;
  className?: string;
}

/**
 * A message inside a form, dialog or card: a failed save, a conflict, a rejection reason or a note.
 * Problems and warnings (such as "someone else changed this") are announced immediately (`alert`);
 * informational notes politely (`status`).
 */
export function Alert({ tone = 'danger', title, children, action, className }: AlertProps) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div
      role={tone === 'info' ? 'status' : 'alert'}
      className={cn('flex gap-3 rounded-control border p-3 text-sm', box, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? 'mt-0.5' : undefined}>{children}</div>
        {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}
