import { cn } from '@/lib/cn';
import type { Tone } from './Badge';

const FILL: Record<Tone, string> = {
  neutral: 'bg-ink-muted',
  brand: 'bg-brand',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
};

interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: Tone;
  /** Accessible name, e.g. "Budget used". */
  label: string;
  showValue?: boolean;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  tone = 'brand',
  label,
  showValue = false,
  className,
}: ProgressBarProps) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(max, Math.max(0, value))}
        className="h-2 flex-1 overflow-hidden rounded-full bg-border"
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', FILL[tone])}
          style={{ width: `${percent}%` }}
        />
      </div>
      {showValue && (
        <span className="w-10 text-right text-xs font-medium text-ink-muted tabular-nums">
          {Math.round(percent)}%
        </span>
      )}
    </div>
  );
}
