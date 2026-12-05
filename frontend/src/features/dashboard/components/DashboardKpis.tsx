import {
  Flag,
  FolderKanban,
  Gauge,
  HardHat,
  MapPinned,
  PackageOpen,
  Receipt,
  ListChecks,
  Wallet,
} from 'lucide-react';
import type { DashboardTotals } from '@site/shared';
import { Card, KpiCard, ProgressBar, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrency, formatNumber } from '@/lib/format';
import { utilisationPercent } from '../chart-data';

const ICON = 'size-5';

/** Money for a card: short form ("12.5L") so it fits, with the exact amount on hover. */
function Money({ value, danger }: { value: number; danger?: boolean }) {
  return (
    <span title={formatCurrency(value)} className={cn(danger && 'text-danger-ink')}>
      {formatCurrency(value, { compact: true })}
    </span>
  );
}

/**
 * The headline numbers. Money cards are left out entirely (not shown empty) when the API sends
 * null for them, which is how it says "this role may not see budgets".
 */
export function DashboardKpis({ totals }: { totals: DashboardTotals }) {
  const { estimatedBudget, actualExpenses } = totals;
  const showMoney = estimatedBudget !== null && actualExpenses !== null;
  const used = showMoney ? utilisationPercent(actualExpenses, estimatedBudget) : null;
  const overBudget = showMoney && actualExpenses > estimatedBudget;
  const delayed = totals.delayedMilestones > 0;

  return (
    <section aria-label="Key figures" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Projects"
          icon={<FolderKanban className={ICON} />}
          value={formatNumber(totals.projects)}
          hint="Visible to you"
        />
        <KpiCard
          label="Active sites"
          icon={<MapPinned className={ICON} />}
          value={formatNumber(totals.activeSites)}
          hint="Projects currently active"
        />
        <KpiCard
          label="Contractors"
          icon={<HardHat className={ICON} />}
          value={formatNumber(totals.contractors)}
          hint="With an active assignment"
        />
        <KpiCard
          label="Pending tasks"
          icon={<ListChecks className={ICON} />}
          value={formatNumber(totals.pendingTasks)}
          hint="Not done yet"
        />
        <KpiCard
          label="Delayed milestones"
          icon={<Flag className={ICON} />}
          // Red only when something is actually late, so the colour keeps its meaning.
          value={
            <span className={cn(delayed && 'text-danger-ink')}>
              {formatNumber(totals.delayedMilestones)}
            </span>
          }
          hint={delayed ? 'Past their due date' : 'Nothing is overdue'}
        />
        <KpiCard
          label="Pending material requests"
          icon={<PackageOpen className={ICON} />}
          value={formatNumber(totals.pendingMaterialRequests)}
          hint="Waiting for a decision"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {showMoney && (
          <>
            <KpiCard
              label="Estimated budget"
              icon={<Wallet className={ICON} />}
              value={<Money value={estimatedBudget} />}
              hint="Combined project budgets"
            />
            <KpiCard
              label="Actual expenses"
              icon={<Receipt className={ICON} />}
              value={<Money value={actualExpenses} danger={overBudget} />}
              hint={used === null ? 'Recorded spend' : `${used}% of budget used`}
            />
          </>
        )}
        {/* Without the money cards this one stretches across the row instead of sitting alone. */}
        <ProgressCard
          value={totals.overallProgress}
          className={showMoney ? 'sm:col-span-2 xl:col-span-1' : 'sm:col-span-2 xl:col-span-3'}
        />
      </div>
    </section>
  );
}

/**
 * Same look as KpiCard, plus a progress bar. KpiCard cannot hold one (its value sits inside a
 * paragraph, where a bar's block elements are not allowed), so this card mirrors its layout.
 */
function ProgressCard({ value, className }: { value: number; className?: string }) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-muted">Overall progress</p>
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-strong"
        >
          <Gauge className={ICON} />
        </span>
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}%</p>
      <ProgressBar value={value} tone="success" label="Overall progress" className="mt-3" />
      <p className="mt-2 text-sm text-ink-muted">Done tasks as a share of all tasks</p>
    </Card>
  );
}

/** Placeholder with the same grid as the real cards, so the page does not jump when data arrives. */
export function DashboardKpisSkeleton() {
  const card = (key: number) => (
    <Card key={key} className="p-5">
      <div className="flex items-start justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-9" />
      </div>
      <Skeleton className="mt-3 h-8 w-24" />
      <Skeleton className="mt-4 h-4 w-36" />
    </Card>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map(card)}</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[6, 7, 8].map(card)}</div>
    </div>
  );
}
