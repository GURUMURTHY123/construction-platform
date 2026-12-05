import { cn } from '@/lib/cn';

/** A pulsing placeholder block. Size it with className: <Skeleton className="h-4 w-40" />. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('animate-pulse rounded-control bg-border', className)} />
  );
}
