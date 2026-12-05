import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './Card';

export interface KpiDelta {
  /** Display text, e.g. "+12%". */
  value: string;
  trend: 'up' | 'down' | 'flat';
  /** Whether this movement is good news. Defaults to up = good, down = bad. */
  sentiment?: 'good' | 'bad' | 'neutral';
}

interface KpiCardProps {
  label: string;
  value: ReactNode;
  delta?: KpiDelta;
  hint?: string;
  icon?: ReactNode;
}

const TREND_ICON = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;
const SENTIMENT_STYLE = {
  good: 'bg-success-soft text-success-ink',
  bad: 'bg-danger-soft text-danger-ink',
  neutral: 'bg-surface-sunken text-ink-muted',
} as const;

export function KpiCard({ label, value, delta, hint, icon }: KpiCardProps) {
  const sentiment =
    delta?.sentiment ??
    (delta?.trend === 'up' ? 'good' : delta?.trend === 'down' ? 'bad' : 'neutral');
  const TrendIcon = delta ? TREND_ICON[delta.trend] : null;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        {icon && (
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-strong"
          >
            {icon}
          </span>
        )}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      {(delta || hint) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {delta && TrendIcon && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                SENTIMENT_STYLE[sentiment],
              )}
            >
              <TrendIcon className="size-3.5" aria-hidden="true" />
              {delta.value}
            </span>
          )}
          {hint && <span className="text-ink-muted">{hint}</span>}
        </div>
      )}
    </Card>
  );
}
