import { useId, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ExpenseCategory } from '@site/shared';
import { Button } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import {
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  type CategoryChartRow,
} from '../budget-data';
import '../chart-theme.css';

const ROW_HEIGHT = 44;
const TICK = { fill: 'var(--ink-muted)', fontSize: 12 };

/** Colour key shared by the chart and the donut. Text beside each swatch, so colour is never alone. */
export function CategoryLegend({
  categories = CATEGORY_ORDER,
}: {
  categories?: readonly ExpenseCategory[];
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-muted">
      {categories.map((category) => (
        <li key={category} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: CATEGORY_COLOR[category] }}
          />
          {CATEGORY_LABEL[category]}
        </li>
      ))}
    </ul>
  );
}

interface TooltipPayloadItem {
  payload?: unknown;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
}) {
  // Recharts hands the hovered row back as `payload[0].payload`; it is the row we passed as data.
  const row = payload?.[0]?.payload as CategoryChartRow | undefined;
  if (!active || !row) return null;
  return (
    <div className="rounded-control border bg-surface-raised p-3 text-sm shadow-raised">
      <p className="font-semibold text-ink">
        {row.code} · {row.name}
      </p>
      <ul className="mt-2 space-y-1">
        {CATEGORY_ORDER.filter((category) => row[category] > 0).map((category) => (
          <li key={category} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5 text-ink-muted">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-sm"
                style={{ backgroundColor: CATEGORY_COLOR[category] }}
              />
              {CATEGORY_LABEL[category]}
            </span>
            <span className="text-ink tabular-nums">{formatCurrency(row[category])}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t pt-2 font-semibold text-ink">
        <span>Total</span>
        <span className="tabular-nums">{formatCurrency(row.total)}</span>
      </p>
    </div>
  );
}

/**
 * Horizontal stacked bars: one bar per project, one segment per expense category. The chart itself
 * is hidden from screen readers; the table below carries the same numbers for them, and sighted
 * users can reveal it with the toggle (light colours alone are weak, so the figures back them up).
 */
export function SpendByCategoryChart({ rows }: { rows: CategoryChartRow[] }) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const summary = rows.map((row) => `${row.code} ${formatCurrency(row.total)}`).join(', ');

  return (
    <figure aria-label="Spend by category for the top projects" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CategoryLegend />
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((shown) => !shown)}
        >
          {showTable ? 'Hide data table' : 'Show data table'}
        </Button>
      </div>

      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={Math.max(180, rows.length * ROW_HEIGHT + 40)}>
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
            barSize={20}
          >
            <CartesianGrid horizontal={false} stroke="var(--border)" />
            <XAxis
              type="number"
              tick={TICK}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => formatCurrency(value, { compact: true })}
            />
            <YAxis
              type="category"
              dataKey="code"
              width={84}
              tick={TICK}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--surface-sunken)', opacity: 0.7 }}
              content={(props) => <ChartTooltip active={props.active} payload={props.payload} />}
            />
            {CATEGORY_ORDER.map((category) => (
              <Bar
                key={category}
                dataKey={category}
                name={CATEGORY_LABEL[category]}
                stackId="spend"
                fill={CATEGORY_COLOR[category]}
                // A surface-coloured outline leaves a thin gap between neighbouring segments.
                stroke="var(--surface-raised)"
                strokeWidth={2}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <p className="sr-only">
        Top {rows.length} projects by spend: {summary}.
      </p>
      <div id={tableId} className={showTable ? 'overflow-x-auto' : 'sr-only'}>
        <table className="w-full min-w-max text-left text-sm">
          <caption className="sr-only">Spend by category for each project</caption>
          <thead>
            <tr className="border-b text-xs text-ink-muted uppercase">
              <th scope="col" className="py-2 pr-4 font-semibold">
                Project
              </th>
              {CATEGORY_ORDER.map((category) => (
                <th key={category} scope="col" className="px-3 py-2 text-right font-semibold">
                  {CATEGORY_LABEL[category]}
                </th>
              ))}
              <th scope="col" className="py-2 pl-3 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.projectId}>
                <th scope="row" className="py-2 pr-4 font-medium text-ink">
                  {row.code}
                </th>
                {CATEGORY_ORDER.map((category) => (
                  <td key={category} className="px-3 py-2 text-right tabular-nums text-ink">
                    {formatCurrency(row[category])}
                  </td>
                ))}
                <td className="py-2 pl-3 text-right font-semibold tabular-nums text-ink">
                  {formatCurrency(row.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
