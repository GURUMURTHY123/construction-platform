import { Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardCharts } from '@site/shared';
import { EmptyState } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import {
  ACTUAL_COLOR,
  BUDGET_COLOR,
  OVER_BUDGET_COLOR,
  budgetRows,
  chartHeight,
  isBudgetEmpty,
  type BudgetRow,
} from '../chart-data';
import {
  AXIS_TICK,
  ChartCard,
  ChartTable,
  ChartTooltip,
  LegendItem,
  TooltipLine,
} from './ChartCard';

// Two bars per project (budget and actual), so each project gets a taller slice than a single bar.
const ROW_HEIGHT = 64;

/**
 * Grouped horizontal bars: for each project, its budget (grey) above what has been spent (blue, or
 * red when the spend is over the budget). Only rendered for roles that may see money.
 */
export function BudgetVsActualChart({
  rows: apiRows,
}: {
  rows: DashboardCharts['budgetByProject'];
}) {
  const rows = budgetRows(apiRows);

  return (
    <ChartCard title="Budget vs actual" description="Planned budget against spend, per project.">
      {isBudgetEmpty(rows) ? (
        <EmptyState
          icon={<Wallet className="size-6" />}
          title="No budget data yet"
          description="Set a project budget and record expenses to compare them here."
          className="py-8"
        />
      ) : (
        <div className="space-y-3">
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-muted">
            <LegendItem color={BUDGET_COLOR} label="Budget" />
            <LegendItem color={ACTUAL_COLOR} label="Actual" />
            <LegendItem color={OVER_BUDGET_COLOR} label="Actual (over budget)" />
          </ul>

          <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={chartHeight(rows.length, ROW_HEIGHT)}>
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
                barSize={14}
                barGap={4}
              >
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis
                  type="number"
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => formatCurrency(value, { compact: true })}
                />
                <YAxis
                  type="category"
                  dataKey="code"
                  width={84}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--surface-sunken)', opacity: 0.7 }}
                  content={(props) => (
                    <ChartTooltip<BudgetRow>
                      active={props.active}
                      payload={props.payload}
                      title={(row) => `${row.code} · ${row.name}`}
                    >
                      {(row) => (
                        <>
                          <TooltipLine
                            label="Budget"
                            value={formatCurrency(row.budget)}
                            color={BUDGET_COLOR}
                          />
                          <TooltipLine
                            label="Actual"
                            value={formatCurrency(row.actual)}
                            color={row.overBudget ? OVER_BUDGET_COLOR : ACTUAL_COLOR}
                          />
                          {row.usedPercent !== null && (
                            <p className="border-t pt-1 text-ink-muted">
                              {row.usedPercent}% of budget used
                            </p>
                          )}
                        </>
                      )}
                    </ChartTooltip>
                  )}
                />
                <Bar
                  dataKey="budget"
                  name="Budget"
                  fill={BUDGET_COLOR}
                  radius={3}
                  isAnimationActive={false}
                />
                <Bar dataKey="actual" name="Actual" radius={3} isAnimationActive={false}>
                  {rows.map((row) => (
                    <Cell
                      key={row.projectId}
                      fill={row.overBudget ? OVER_BUDGET_COLOR : ACTUAL_COLOR}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ChartTable
            caption="Budget against actual spend for each project"
            headers={['Project', 'Budget', 'Actual', 'Budget used']}
            rows={rows.map((row) => [
              `${row.code} ${row.name}`,
              formatCurrency(row.budget),
              formatCurrency(row.actual),
              row.usedPercent === null ? 'No budget' : `${row.usedPercent}%`,
            ])}
          />
        </div>
      )}
    </ChartCard>
  );
}
