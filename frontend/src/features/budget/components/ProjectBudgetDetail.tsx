import { useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Pagination,
  ProgressBar,
  Skeleton,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import { useExpenses, useProjectBudget } from '../api';
import {
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  SOURCE_LABEL,
  categoryBreakdown,
  utilizationPercent,
  utilizationTone,
} from '../budget-data';
import { CategoryDonut } from './CategoryDonut';
import { ExpenseForm } from './ExpenseForm';

interface ProjectBudgetDetailProps {
  projectId: string;
  /** "panel" lays the first two cards side by side on wide screens; "drawer" stacks everything. */
  layout: 'panel' | 'drawer';
}

/** Budget against actual, spending by category and the expense list for one project. */
export function ProjectBudgetDetail({ projectId, layout }: ProjectBudgetDetailProps) {
  const { can } = useAuth();
  const budget = useProjectBudget(projectId);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const expenses = useExpenses(projectId, page);

  if (budget.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <p role="status" className="sr-only">
          Loading budget
        </p>
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-52 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (budget.isError || !budget.data) {
    return (
      <Card>
        <ErrorState
          title="Could not load this budget"
          message="Check your connection and try again."
          onRetry={() => void budget.refetch()}
        />
      </Card>
    );
  }

  const row = budget.data;
  const percent = utilizationPercent(row);
  const tone = utilizationTone(row);
  const slices = categoryBreakdown(row.byCategory);

  return (
    <div className="space-y-4">
      <div className={cn('gap-4', layout === 'panel' ? 'grid lg:grid-cols-2' : 'space-y-4')}>
        <Card>
          <CardHeader
            title="Budget vs actual"
            actions={row.overBudget ? <Badge tone="danger">Over budget</Badge> : undefined}
          />
          <CardBody className="space-y-4">
            <dl className="grid grid-cols-3 gap-3">
              <Figure label="Budget" value={formatCurrency(row.budget)} />
              <Figure label="Spent" value={formatCurrency(row.actual)} />
              <Figure
                label={row.remaining < 0 ? 'Over by' : 'Remaining'}
                value={formatCurrency(Math.abs(row.remaining))}
                danger={row.remaining < 0}
              />
            </dl>
            <div className="flex items-center gap-3">
              <ProgressBar
                className="flex-1"
                label={`Budget used for ${row.projectName}`}
                value={Math.min(percent, 100)}
                tone={tone}
              />
              <span
                className={cn(
                  'text-sm font-semibold tabular-nums',
                  row.overBudget ? 'text-danger-ink' : 'text-ink',
                )}
              >
                {percent}%
              </span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Where the money went" />
          <CardBody>
            {row.actual === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">Nothing has been spent yet.</p>
            ) : (
              <div className="flex flex-col items-center gap-5 sm:flex-row">
                <CategoryDonut slices={slices} total={row.actual} />
                <ul className="w-full space-y-2 text-sm" aria-label="Spending by category">
                  {slices.map((slice) => (
                    <li key={slice.category} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-ink-muted">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-sm"
                          style={{ backgroundColor: CATEGORY_COLOR[slice.category] }}
                        />
                        {slice.label}
                      </span>
                      <span className="text-ink tabular-nums">
                        {formatCurrency(slice.amount)}{' '}
                        <span className="text-ink-muted">({Math.round(slice.share * 100)}%)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Expenses"
          description="Every cost booked to this project."
          actions={
            can('budget', 'EDIT') && !adding ? (
              <Button
                size="sm"
                leadingIcon={<Plus className="size-4" />}
                onClick={() => setAdding(true)}
              >
                Add expense
              </Button>
            ) : undefined
          }
        />
        <CardBody className="space-y-4">
          {adding && (
            <ExpenseForm
              projectId={projectId}
              onDone={() => {
                setAdding(false);
                setPage(1);
              }}
            />
          )}

          {expenses.isLoading ? (
            <div className="space-y-3" aria-busy="true">
              <p role="status" className="sr-only">
                Loading expenses
              </p>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : expenses.isError || !expenses.data ? (
            <ErrorState
              title="Could not load expenses"
              message="Check your connection and try again."
              onRetry={() => void expenses.refetch()}
            />
          ) : expenses.data.data.length === 0 ? (
            <EmptyState
              icon={<Receipt className="size-6" />}
              title="No expenses yet"
              description="Material issues, paid contractor invoices and manual entries will appear here."
            />
          ) : (
            <>
              <ul className="divide-y divide-border">
                {expenses.data.data.map((expense) => (
                  <li key={expense.id} className="flex items-start justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{expense.description}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                        <Badge tone="neutral">
                          <span
                            aria-hidden="true"
                            className="size-2 rounded-sm"
                            style={{ backgroundColor: CATEGORY_COLOR[expense.category] }}
                          />
                          {CATEGORY_LABEL[expense.category]}
                        </Badge>
                        <span>{SOURCE_LABEL[expense.sourceType]}</span>
                        <span aria-hidden="true">&middot;</span>
                        <time dateTime={expense.incurredAt}>{formatDate(expense.incurredAt)}</time>
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-ink tabular-nums">
                      {formatCurrency(expense.amount)}
                    </p>
                  </li>
                ))}
              </ul>
              {expenses.data.totalPages > 1 && (
                <Pagination
                  page={expenses.data.page}
                  totalPages={expenses.data.totalPages}
                  total={expenses.data.total}
                  itemLabel="expenses"
                  onPageChange={setPage}
                  disabled={expenses.isFetching}
                />
              )}
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Figure({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd
        className={cn(
          'text-base font-semibold tabular-nums',
          danger ? 'text-danger-ink' : 'text-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
