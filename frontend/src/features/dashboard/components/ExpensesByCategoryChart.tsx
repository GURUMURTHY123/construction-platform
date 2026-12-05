import { Receipt } from 'lucide-react';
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
import { categoryRows, categoryTotal, chartHeight, type CategoryRow } from '../chart-data';
import { AXIS_TICK, ChartCard, ChartTable, ChartTooltip, TooltipLine } from './ChartCard';

const ROW_HEIGHT = 44;

/**
 * One horizontal bar per expense category (horizontal so long names like "Subcontractor" fit on a
 * phone). Only rendered for roles that may see money.
 */
export function ExpensesByCategoryChart({
  rows: apiRows,
}: {
  rows: DashboardCharts['expensesByCategory'];
}) {
  const rows = categoryRows(apiRows);
  const total = categoryTotal(rows);

  return (
    <ChartCard title="Expenses by category" description="Where the money has gone.">
      {total === 0 ? (
        <EmptyState
          icon={<Receipt className="size-6" />}
          title="No expenses recorded"
          description="Spending shows up here once expenses, material requests or invoices are paid."
          className="py-8"
        />
      ) : (
        <>
          <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={chartHeight(rows.length, ROW_HEIGHT)}>
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
                barSize={22}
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
                  dataKey="label"
                  width={104}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--surface-sunken)', opacity: 0.7 }}
                  content={(props) => (
                    <ChartTooltip<CategoryRow>
                      active={props.active}
                      payload={props.payload}
                      title={(row) => row.label}
                    >
                      {(row) => (
                        <>
                          <TooltipLine
                            label="Spent"
                            value={formatCurrency(row.amount)}
                            color={row.color}
                          />
                          <p className="border-t pt-1 text-ink-muted">
                            {Math.round((row.amount / total) * 100)}% of all expenses
                          </p>
                        </>
                      )}
                    </ChartTooltip>
                  )}
                />
                <Bar dataKey="amount" name="Spent" radius={3} isAnimationActive={false}>
                  {rows.map((row) => (
                    <Cell key={row.category} fill={row.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ChartTable
            caption="Amount spent in each expense category"
            headers={['Category', 'Amount']}
            rows={rows.map((row) => [row.label, formatCurrency(row.amount)])}
          />
        </>
      )}
    </ChartCard>
  );
}
