import type { ReactNode } from 'react';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

interface FormBannerProps {
  tone?: 'danger' | 'warning';
  children: ReactNode;
  /** Buttons shown under the message, e.g. "Use latest values". */
  actions?: ReactNode;
  className?: string;
}

/** An inline message inside a dialog: a failed save (danger) or a heads-up that does not block (warning). */
export function FormBanner({ tone = 'danger', children, actions, className }: FormBannerProps) {
  const Icon = tone === 'danger' ? CircleAlert : TriangleAlert;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-control border px-3 py-2.5 text-sm',
        tone === 'danger'
          ? 'border-danger/30 bg-danger-soft text-danger-ink'
          : 'border-warning/30 bg-warning-soft text-warning-ink',
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p>{children}</p>
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
