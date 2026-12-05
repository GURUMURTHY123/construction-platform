import { HardHat } from 'lucide-react';
import { cn } from '@/lib/cn';

/** The SiteOps mark and name. Pass `nameClassName` to hide the name responsively (icon rail). */
export function Logo({ nameClassName }: { nameClassName?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-brand text-brand-ink shadow-xs">
        <HardHat aria-hidden="true" className="size-5" />
      </span>
      <span className={cn('text-lg font-semibold tracking-tight text-ink', nameClassName)}>
        SiteOps
      </span>
    </div>
  );
}
