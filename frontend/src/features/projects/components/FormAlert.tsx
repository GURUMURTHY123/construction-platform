import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** A banner for form-level problems (server errors, conflicts) shown above the fields. */
export function FormAlert({
  children,
  tone = 'danger',
  className,
}: {
  children: ReactNode;
  tone?: 'danger' | 'warning';
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'rounded-control px-3 py-2 text-sm',
        tone === 'danger' ? 'bg-danger-soft text-danger-ink' : 'bg-warning-soft text-warning-ink',
        className,
      )}
    >
      {children}
    </div>
  );
}
