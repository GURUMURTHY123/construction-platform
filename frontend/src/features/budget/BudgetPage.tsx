import { CircleAlert, PiggyBank, Receipt, TrendingUp, Wallet } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Drawer,
  EmptyState,
  ErrorState,
  KpiCard,
  PageHeader,
  Pagination,
  ProgressBar,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useInvalidateOnEvents } from '@/features/contractors/lib/realtime';
import { readPage, useUrlState } from '@/features/contractors/lib/url-state';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { useAllProjectBudgets, useBudgetOverview } from './api';
import {
  summarizeBudgets,
  topProjectsBySpend,
  utilizationPercent,
  utilizationTone,
} from './budget-data';
import { ProjectBudgetDetail } from './components/ProjectBudgetDetail';
import { SpendByCategoryChart } from './components/SpendByCategoryChart';

const PAGE_SIZE = 10;

/** Budget against actual spending: totals, a spend-by-category chart and a per-project table. */
export default function BudgetPage() {
  usePageTitle('Budget');
  const { params, update } = useUrlState();
  const overBudgetOnly = params.get('overBudget') === 'true';
  const page = readPage(params);
  // `project` in the URL opens the drawer, so one project's budget can be linked to directly.
  const selectedId = params.get('project') ?? '';

  const all = useAllProjectBudgets();
  const table = useBudgetOverview({ page, limit: PAGE_SIZE, overBudget: overBudgetOnly });
  useInvalidateOnEvents(
    ['invoice.updated', 'project.updated', 'materialRequest.updated'],
    [qk.budgets.all],
  );

  const summary = all.data ? summarizeBudgets(all.data) : null;
  const chartRows = all.data ? topProjectsBySpend(all.data, 8) : [];
  const selected = all.data?.find((row) => row.projectId === selectedId);
  const openProject = (projectId: string) => update({ project: projectId }, { keepPage: true });
  const rows = table.data?.data ?? [];

  return (
    <>
      <PageHeader
        title="Budget"
        description="What each project has spent against its budget, and where the money went."
      />

      <section aria-label="Budget totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total budget"
          icon={<Wallet className="size-5" />}
          value={summary ? formatCurrency(summary.totalBudget) : <ValueSkeleton />}
          hint={summary ? `Across ${summary.projectCount} projects` : undefined}
        />
        <KpiCard
          label="Total spent"
          icon={<Receipt className="size-5" />}
          value={summary ? formatCurrency(summary.totalSpent) : <ValueSkeleton />}
          hint={summary ? `${summary.usedPercent}% of the combined budget` : undefined}
        />
        <KpiCard
          label="Remaining"
          icon={<PiggyBank className="size-5" />}
          value={summary ? formatCurrency(summary.remaining) : <ValueSkeleton />}
          hint={
            summary && summary.remaining < 0 ? 'Spending is above the combined budget' : undefined
          }
        />
        <KpiCard
          label="Projects over budget"
          icon={<TrendingUp className="size-5" />}
          value={summary ? String(summary.overBudgetCount) : <ValueSkeleton />}
          delta={
            summary
              ? summary.overBudgetCount > 0
                ? { value: 'Needs attention', trend: 'up', sentiment: 'bad' }
                : { value: 'All within budget', trend: 'flat', sentiment: 'good' }
              : undefined
          }
        />
      </section>

      {all.isError && (
        <Card className="mt-6">
          <ErrorState
            title="Could not load the budget summary"
            message="Check your connection and try again."
            onRetry={() => void all.refetch()}
          />
        </Card>
      )}

      {!all.isError && (
        <Card className="mt-6">
          <CardHeader
            title="Spend by category"
            description="The eight projects with the highest spending."
          />
          <CardBody>
            {all.isLoading ? (
              <div aria-busy="true">
                <p role="status" className="sr-only">
                  Loading chart
                </p>
                <Skeleton className="h-64 w-full" />
              </div>
            ) : chartRows.length === 0 ? (
              <EmptyState
                icon={<Receipt className="size-6" />}
                title="No spending to chart yet"
                description="Once projects have expenses, the biggest spenders appear here."
              />
            ) : (
              <SpendByCategoryChart rows={chartRows} />
            )}
          </CardBody>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader
          title="Projects"
          description="Select a project to see its expenses."
          actions={
            <Checkbox
              label="Over budget only"
              checked={overBudgetOnly}
              onChange={(event) =>
                update({ overBudget: event.target.checked ? 'true' : undefined })
              }
            />
          }
        />
        <div className="p-5">
          {table.isError && !table.data ? (
            <ErrorState
              title="Could not load projects"
              message="Check your connection and try again."
              onRetry={() => void table.refetch()}
            />
          ) : (
            <div className="space-y-4">
              {table.isLoading && (
                <p role="status" className="sr-only">
                  Loading projects
                </p>
              )}
              <Table label="Project budgets">
                <TableHead>
                  <tr>
                    <TableHeaderCell>Project</TableHeaderCell>
                    <TableHeaderCell className="text-right">Budget</TableHeaderCell>
                    <TableHeaderCell className="text-right">Spent</TableHeaderCell>
                    <TableHeaderCell className="text-right">Remaining</TableHeaderCell>
                    <TableHeaderCell className="min-w-48">Utilization</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {table.isLoading ? (
                    Array.from({ length: 5 }, (_, i) => (
                      <TableRow key={i} aria-hidden="true">
                        {Array.from({ length: 5 }, (_, j) => (
                          <TableCell key={j}>
                            <Skeleton className="h-4 w-24" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState
                          icon={<CircleAlert className="size-6" />}
                          title={
                            overBudgetOnly
                              ? 'No projects are over budget'
                              : 'No project budgets yet'
                          }
                          description={
                            overBudgetOnly
                              ? 'Every project is within its budget.'
                              : 'Projects with a budget appear here.'
                          }
                          action={
                            overBudgetOnly ? (
                              <Button
                                variant="secondary"
                                onClick={() => update({ overBudget: undefined })}
                              >
                                Show all projects
                              </Button>
                            ) : undefined
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const percent = utilizationPercent(row);
                      return (
                        <TableRow
                          key={row.projectId}
                          onClick={() => openProject(row.projectId)}
                          className="cursor-pointer"
                        >
                          <TableCell>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                openProject(row.projectId);
                              }}
                              className="rounded-sm text-left hover:text-brand-strong"
                            >
                              <span className="block font-medium">{row.projectCode}</span>
                              <span className="block text-xs text-ink-muted">
                                {row.projectName}
                              </span>
                              <span className="sr-only">, view budget details</span>
                            </button>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatCurrency(row.budget)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatCurrency(row.actual)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-right tabular-nums',
                              row.remaining < 0 && 'text-danger-ink',
                            )}
                          >
                            {formatCurrency(row.remaining)}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <ProgressBar
                                className="min-w-24 flex-1"
                                label={`Budget used for ${row.projectName}`}
                                value={Math.min(percent, 100)}
                                tone={utilizationTone(row)}
                              />
                              <span className="w-12 text-right text-sm font-medium tabular-nums">
                                {percent}%
                              </span>
                              {row.overBudget && <Badge tone="danger">Over budget</Badge>}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
              {table.data && table.data.total > 0 && (
                <Pagination
                  page={table.data.page}
                  totalPages={table.data.totalPages}
                  total={table.data.total}
                  itemLabel="projects"
                  onPageChange={(next) => update({ page: String(next) })}
                  disabled={table.isFetching}
                />
              )}
            </div>
          )}
        </div>
      </Card>

      <Drawer
        open={selectedId !== ''}
        onClose={() => update({ project: undefined }, { keepPage: true })}
        title={selected ? `${selected.projectCode} · ${selected.projectName}` : 'Project budget'}
        description="Budget against actual spending"
      >
        {selectedId && <ProjectBudgetDetail projectId={selectedId} layout="drawer" />}
      </Drawer>
    </>
  );
}

/** A pulsing block sized like a KPI figure. A span (not the Skeleton div) because KpiCard puts it in a <p>. */
function ValueSkeleton() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-8 w-32 animate-pulse rounded-control bg-border align-middle"
    />
  );
}
