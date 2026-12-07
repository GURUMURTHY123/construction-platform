import { useState } from 'react';
import { Building2, CirclePause, CirclePlay, Plus } from 'lucide-react';
import { ORGANIZATION_STATUSES, type OrganizationDto, type OrganizationStatus } from '@site/shared';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  KpiCard,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { useUrlState } from '@/lib/url-state';
import { formatDate, formatNumber } from '@/lib/format';
import { useOrganizationCount, useOrganizations, useSetOrganizationStatus } from './api';
import { CreateOrganizationModal } from './components/CreateOrganizationModal';
import { apiErrorMessage } from '@/lib/api-errors';

const PAGE_SIZE = 10;
const COLUMN_COUNT = 6;

const STATUS_LABELS: Record<OrganizationStatus, string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
};

export default function OrganizationsPage() {
  usePageTitle('Organizations');
  const { can } = useAuth();
  const toast = useToast();
  const url = useUrlState();
  const canManage = can('organizations', 'FULL');

  const status = ORGANIZATION_STATUSES.find((item) => item === url.get('status')) ?? '';
  const organizations = useOrganizations({ page: url.page, limit: PAGE_SIZE, status });
  const activeCount = useOrganizationCount('ACTIVE');
  const suspendedCount = useOrganizationCount('SUSPENDED');
  const setStatus = useSetOrganizationStatus();

  const [creating, setCreating] = useState(false);
  // The organization waiting for a Suspend / Activate confirmation.
  const [pending, setPending] = useState<OrganizationDto | null>(null);

  const rows = organizations.data?.data ?? [];
  const nextStatus: OrganizationStatus = pending?.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  const suspending = nextStatus === 'SUSPENDED';
  const totalCount =
    activeCount.data !== undefined && suspendedCount.data !== undefined
      ? activeCount.data + suspendedCount.data
      : undefined;

  const confirmChange = () => {
    if (!pending) return;
    setStatus.mutate(
      { id: pending.id, status: nextStatus },
      {
        onSuccess: () => {
          toast.success(
            suspending ? `Suspended ${pending.name}` : `Activated ${pending.name}`,
            suspending ? 'Its users can no longer sign in.' : 'Its users can sign in again.',
          );
          setPending(null);
        },
        onError: (error) => {
          toast.error('Could not change the status', apiErrorMessage(error));
          setPending(null);
        },
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Organizations"
        description="Every company on the platform. Create an organization, or pause one without losing its data."
        actions={
          canManage && (
            <Button leadingIcon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
              New organization
            </Button>
          )
        }
      />

      <section aria-label="Summary" className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Organizations"
          icon={<Building2 className="size-5" />}
          value={totalCount === undefined ? '—' : formatNumber(totalCount)}
          hint="On the platform"
        />
        <KpiCard
          label="Active"
          icon={<CirclePlay className="size-5" />}
          value={activeCount.data === undefined ? '—' : formatNumber(activeCount.data)}
          hint="Users can sign in"
        />
        <KpiCard
          label="Suspended"
          icon={<CirclePause className="size-5" />}
          value={suspendedCount.data === undefined ? '—' : formatNumber(suspendedCount.data)}
          hint="Sign-in is blocked"
        />
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-48">
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => url.update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {ORGANIZATION_STATUSES.map((item) => (
              <option key={item} value={item}>
                {STATUS_LABELS[item]}
              </option>
            ))}
          </Select>
        </div>
        {status && (
          <Button variant="ghost" onClick={() => url.update({ status: null })}>
            Clear filter
          </Button>
        )}
      </div>

      {organizations.isError && !organizations.data ? (
        <ErrorState
          title="Could not load organizations"
          message="Check your connection and try again."
          onRetry={() => void organizations.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div
            aria-busy={organizations.isFetching}
            className={organizations.isPlaceholderData ? 'opacity-60' : ''}
          >
            <Table label="Organizations">
              <TableHead>
                <TableRow className="hover:bg-transparent">
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Slug</TableHeaderCell>
                  <TableHeaderCell>Headquarters</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {organizations.isPending ? (
                  <>
                    {Array.from({ length: 4 }, (_, index) => (
                      <TableRow key={index}>
                        {Array.from({ length: COLUMN_COUNT }, (_, cell) => (
                          <TableCell key={cell}>
                            <Skeleton className="h-5 w-full max-w-40" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                    <tr>
                      <td className="sr-only" colSpan={COLUMN_COUNT}>
                        <span role="status">Loading organizations</span>
                      </td>
                    </tr>
                  </>
                ) : rows.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMN_COUNT}>
                    <EmptyState
                      icon={<Building2 className="size-6" />}
                      title={status ? 'No organizations with this status' : 'No organizations yet'}
                      description={
                        status
                          ? 'Try another status or clear the filter.'
                          : 'Create the first organization to onboard a company.'
                      }
                      action={
                        !status && canManage ? (
                          <Button
                            leadingIcon={<Plus className="size-4" />}
                            onClick={() => setCreating(true)}
                          >
                            New organization
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableEmptyRow>
                ) : (
                  rows.map((organization) => (
                    <TableRow key={organization.id}>
                      <TableCell>
                        <p className="font-medium">{organization.name}</p>
                        {organization.industry && (
                          <p className="text-xs text-ink-muted">{organization.industry}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <code className="rounded-control bg-surface-sunken px-1.5 py-0.5 text-xs text-ink-muted">
                          {organization.slug}
                        </code>
                      </TableCell>
                      <TableCell>
                        {organization.headquarters ? (
                          <>
                            <p>
                              {[organization.headquarters, organization.country]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                            {organization.address && (
                              <p
                                className="max-w-64 truncate text-xs text-ink-muted"
                                title={organization.address}
                              >
                                {organization.address}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge tone={organization.status === 'ACTIVE' ? 'success' : 'warning'}>
                          {STATUS_LABELS[organization.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-ink-muted">
                        {formatDate(organization.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canManage && (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`${organization.status === 'ACTIVE' ? 'Suspend' : 'Activate'} ${organization.name}`}
                            onClick={() => setPending(organization)}
                          >
                            {organization.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {organizations.data && organizations.data.total > 0 && (
            <Pagination
              page={organizations.data.page}
              totalPages={organizations.data.totalPages}
              total={organizations.data.total}
              itemLabel="organizations"
              disabled={organizations.isPlaceholderData}
              onPageChange={(page) => url.update({ page: String(page) }, { push: true })}
            />
          )}
        </div>
      )}

      <CreateOrganizationModal open={creating} onClose={() => setCreating(false)} />

      <ConfirmDialog
        open={pending !== null}
        title={suspending ? `Suspend ${pending?.name ?? ''}?` : `Activate ${pending?.name ?? ''}?`}
        tone={suspending ? 'danger' : 'primary'}
        confirmLabel={suspending ? 'Suspend organization' : 'Activate organization'}
        loading={setStatus.isPending}
        onCancel={() => setPending(null)}
        onConfirm={confirmChange}
        description={
          suspending
            ? 'Users of a suspended organization cannot sign in, and anyone signed in loses access when their session refreshes. Nothing is deleted, and you can activate it again at any time.'
            : 'Users of this organization will be able to sign in again.'
        }
      />
    </>
  );
}
