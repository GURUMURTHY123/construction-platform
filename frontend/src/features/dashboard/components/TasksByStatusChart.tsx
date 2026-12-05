import { ListChecks } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import type { DashboardCharts } from '@site/shared';
import { EmptyState } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { statusSlices } from '../chart-data';
import { ChartCard } from './ChartCard';

/**
 * Donut of tasks by status, with the total in the middle. The list beside it has the exact counts
 * and percentages, so the donut is decorative for assistive technology (aria-hidden).
 */
export function TasksByStatusChart({ rows }: { rows: DashboardCharts['tasksByStatus'] }) {
  const { slices, total } = statusSlices(rows);
  const drawn = slices.filter((slice) => slice.count > 0);

  return (
    <ChartCard title="Tasks by status" description="Where work stands on the board.">
      {total === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-6" />}
          title="No tasks yet"
          description="Tasks appear here once your team adds them to a project board."
          className="py-8"
        />
      ) : (
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center">
          <div aria-hidden="true" className="relative size-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={drawn}
                  dataKey="count"
                  nameKey="label"
                  innerRadius="64%"
                  outerRadius="100%"
                  paddingAngle={drawn.length > 1 ? 2 : 0}
                  // A surface-coloured outline leaves a thin gap between neighbouring slices.
                  stroke="var(--surface-raised)"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {drawn.map((slice) => (
                    <Cell key={slice.status} fill={slice.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold text-ink tabular-nums">
                {formatNumber(total)}
              </span>
              <span className="text-xs text-ink-muted">tasks</span>
            </div>
          </div>

          <ul aria-label="Tasks by status" className="w-full max-w-xs space-y-2.5 text-sm">
            {slices.map((slice) => (
              <li key={slice.status} className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="flex-1 text-ink-muted">{slice.label}</span>
                <span className="font-medium text-ink tabular-nums">
                  {formatNumber(slice.count)}
                </span>
                <span className="w-10 text-right text-xs text-ink-muted tabular-nums">
                  {slice.percent}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
