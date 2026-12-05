import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

// Every pair is a soft fill with its own ink colour, so contrast holds in both themes.
const PALETTE = [
  'bg-brand-soft text-brand-strong',
  'bg-success-soft text-success-ink',
  'bg-info-soft text-info-ink',
  'bg-warning-soft text-warning-ink',
  'bg-danger-soft text-danger-ink',
  'bg-surface-sunken text-ink',
] as const;

const SIZES = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-12 text-base' } as const;

/** Same name, same colour, every time. */
export function colorIndexFor(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PALETTE.length;
}

interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}

export function Avatar({ name, size = 'md', className }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-1 ring-inset ring-border select-none',
        PALETTE[colorIndexFor(name)],
        SIZES[size],
        className,
      )}
    >
      <span aria-hidden="true">{initials(name)}</span>
    </span>
  );
}
