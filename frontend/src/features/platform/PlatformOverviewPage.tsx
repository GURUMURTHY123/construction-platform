import { Building2, CirclePause, Users } from 'lucide-react';
import type { OrganizationPlatformSummary } from '@site/shared';
import { Card, ErrorState, KpiCard, PageHeader, Skeleton } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { formatDate } from '@/lib/format';
import { usePlatformOverview } from './api';

export default function PlatformOverviewPage() {
  usePageTitle('Platform overview');
  const overview = usePlatformOverview();

  if (overview.isError) {
    return (
      <ErrorState
        title="Could not load platform overview"
        message="Check your connection and try again."
        onRetry={() => void overview.refetch()}
      />
    );
  }

  const data = overview.data;
  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Counts across companies. No organization data is exposed."
      />
      {overview.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-28" />
          ))}
        </div>
      ) : data ? (
        <>
          <section
            aria-label="Platform totals"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <KpiCard
              label="Organizations"
              icon={<Building2 className="size-5" />}
              value={String(data.organizationCount)}
            />
            <KpiCard
              label="Active organizations"
              icon={<Building2 className="size-5" />}
              value={String(data.activeOrganizationCount)}
            />
            <KpiCard
              label="Suspended organizations"
              icon={<CirclePause className="size-5" />}
              value={String(data.suspendedOrganizationCount)}
            />
            <KpiCard
              label="Users"
              icon={<Users className="size-5" />}
              value={String(data.userCount)}
            />
          </section>
          <section className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card>
              <div className="border-b border-border px-5 py-4">
                <h2 className="font-semibold text-ink">Projects per organization</h2>
              </div>
              <div className="space-y-4 px-5 py-5">
                {data.organizations.map((organization) => (
                  <OrganizationBar key={organization.id} organization={organization} />
                ))}
              </div>
            </Card>
            <Card>
              <div className="border-b border-border px-5 py-4">
                <h2 className="font-semibold text-ink">Project totals</h2>
              </div>
              <div className="space-y-3 px-5 py-5 text-sm">
                <p className="flex justify-between">
                  <span className="text-ink-muted">All projects</span>
                  <strong>{data.projectCount}</strong>
                </p>
                <p className="flex justify-between">
                  <span className="text-ink-muted">Active projects</span>
                  <strong>{data.activeProjectCount}</strong>
                </p>
              </div>
            </Card>
          </section>
        </>
      ) : null}
    </>
  );
}

function OrganizationBar({ organization }: { organization: OrganizationPlatformSummary }) {
  const max = Math.max(1, ...organizationCountTotals(organization));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3 text-sm">
        <span className="truncate font-medium text-ink">{organization.name}</span>
        <span className="text-ink-muted">{organization.projectCount} projects</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-surface-sunken">
        <div
          className="h-full rounded-full bg-brand"
          style={{ width: `${(organization.projectCount / max) * 100}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        {organization.activeProjectCount} active · {organization.userCount} users · Last activity{' '}
        {organization.lastActivityAt ? formatDate(organization.lastActivityAt) : 'none'}
      </p>
    </div>
  );
}

function organizationCountTotals(organization: OrganizationPlatformSummary): number[] {
  return [organization.projectCount];
}
