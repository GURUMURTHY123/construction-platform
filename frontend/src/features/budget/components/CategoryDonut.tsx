import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { formatCurrency } from '@/lib/format';
import { CATEGORY_COLOR, type CategorySlice } from '../budget-data';
import '../chart-theme.css';

/**
 * Donut of spending by category with the total in the middle. The list next to it (rendered by the
 * caller) holds the exact figures, so the donut itself is decorative for assistive technology.
 */
export function CategoryDonut({ slices, total }: { slices: CategorySlice[]; total: number }) {
  const visible = slices.filter((slice) => slice.amount > 0);
  return (
    <div aria-hidden="true" className="relative mx-auto size-44 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={visible}
            dataKey="amount"
            nameKey="label"
            innerRadius="64%"
            outerRadius="100%"
            paddingAngle={visible.length > 1 ? 2 : 0}
            stroke="var(--surface-raised)"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {visible.map((slice) => (
              <Cell key={slice.category} fill={CATEGORY_COLOR[slice.category]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-ink-muted">Spent</span>
        <span className="text-base font-semibold text-ink tabular-nums">
          {formatCurrency(total, { compact: true })}
        </span>
      </div>
    </div>
  );
}
