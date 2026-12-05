import { ListChecks } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardCharts } from '@site/shared';
import { EmptyState } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import {
  PROGRESS_COLOR,
  chartHeight,
  isProgressEmpty,
  progressRows,
  type ProgressRow,
} from '../chart-data';
import { AXIS_TICK, ChartCard, ChartTable, ChartTooltip, TooltipLine } from './ChartCard';

const ROW_HEIGHT = 44;

/** One horizontal bar per project showing the share of its tasks that are done, labelled in %. */
export function ProgressByProjectChart({
  rows: apiRows,
}: {
  rows: DashboardCharts['progressByProject'];
}) {
  const rows = progressRows(apiRows);

  return (
    <ChartCard title="Progress by project" description="Done tasks as a share of all tasks.">
      {isProgressEmpty(rows) ? (
        <EmptyState
          icon={<ListChecks className="size-6" />}
          title="No progress to show"
          description="Once projects have tasks, their completion shows up here."
          className="py-8"
        />
      ) : (
        <>
          <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={chartHeight(rows.length, ROW_HEIGHT)}>
              <BarChart
                data={rows}
                layout="vertical"
                // Extra right margin leaves room for the percent label at the end of a full bar.
                margin={{ top: 4, right: 44, bottom: 4, left: 4 }}
                barSize={20}
              >
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => `${value}%`}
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
                    <ChartTooltip<ProgressRow>
                      active={props.active}
                      payload={props.payload}
                      title={(row) => `${row.code} · ${row.name}`}
                    >
                      {(row) => (
                        <>
                          <TooltipLine
                            label="Progress"
                            value={`${row.progress}%`}
                            color={PROGRESS_COLOR}
                          />
                          <TooltipLine
                            label="Done tasks"
                            value={`${formatNumber(row.doneTasks)} of ${formatNumber(row.totalTasks)}`}
                          />
                        </>
                      )}
                    </ChartTooltip>
                  )}
                />
                <Bar
                  dataKey="progress"
                  name="Progress"
                  fill={PROGRESS_COLOR}
                  radius={3}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="progress"
                    position="right"
                    formatter={(value: unknown) => `${String(value)}%`}
                    fill="var(--ink)"
                    fontSize={12}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ChartTable
            caption="Share of tasks done for each project"
            headers={['Project', 'Progress', 'Done tasks', 'All tasks']}
            rows={rows.map((row) => [
              `${row.code} ${row.name}`,
              `${row.progress}%`,
              formatNumber(row.doneTasks),
              formatNumber(row.totalTasks),
            ])}
          />
        </>
      )}
    </ChartCard>
  );
}
