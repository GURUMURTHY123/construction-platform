import type { ReactNode } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

const TONES = {
  danger: { box: 'border-danger/30 bg-danger-soft text-danger-ink', icon: CircleAlert },
  warning: { box: 'border-warning/30 bg-warning-soft text-warning-ink', icon: TriangleAlert },
  info: { box: 'border-info/30 bg-info-soft text-info-ink', icon: Info },
} as const;

interface InlineAlertProps {
  tone?: keyof typeof TONES;
  title?: string;
  children: ReactNode;
  /** A button such as "Load latest values". */
  action?: ReactNode;
  className?: string;
}

/** A message that sits inside a form or card (server errors, conflicts, rejection reasons). */
export function InlineAlert({
  tone = 'danger',
  title,
  children,
  action,
  className,
}: InlineAlertProps) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div
      role="alert"
      className={cn('flex gap-3 rounded-control border p-3 text-sm', box, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? 'mt-0.5' : undefined}>{children}</div>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}
