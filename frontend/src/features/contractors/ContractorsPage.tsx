import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { HardHat, Plus, Search, X } from 'lucide-react';
import { CONTRACTOR_STATUSES, type ContractorStatus } from '@site/shared';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { qk } from '@/lib/query-keys';
import { useContractorList } from './api';
import { ContractorFormModal } from './components/ContractorFormModal';
import { SortHeader } from './components/SortHeader';
import { ContractorStatusBadge, LoginBadge } from './components/StatusBadges';
import { useInvalidateOnEvents } from './lib/realtime';
import { readPage, useSearchBox, useUrlState } from './lib/url-state';
import { COMMON_TRADES } from './trades';

const PAGE_SIZE = 10;
const DEFAULT_SORT = 'name:asc';
const STATUS_LABEL: Record<ContractorStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Inactive' };

/**
 * A contractor user has exactly one profile, so the list makes no sense for them: send them
 * straight to it. Staff get the searchable list.
 */
export default function ContractorsPage() {
  const { user } = useAuth();
  if (user?.contractorId) return <Navigate to={`/contractors/${user.contractorId}`} replace />;
  return <ContractorList />;
}

function ContractorList() {
  usePageTitle('Contractors');
  const { can } = useAuth();
  const navigate = useNavigate();
  const { params, update } = useUrlState();
  const [creating, setCreating] = useState(false);

  const q = params.get('q') ?? '';
  const trade = params.get('trade') ?? '';
  const statusParam = params.get('status');
  const status = CONTRACTOR_STATUSES.find((value) => value === statusParam);
  const sort = params.get('sort') ?? DEFAULT_SORT;
  const page = readPage(params);

  const [searchText, setSearchText] = useSearchBox(q, (value) => update({ q: value }));

  const list = useContractorList({
    q: q || undefined,
    trade: trade || undefined,
    status,
    sort,
    page,
    limit: PAGE_SIZE,
  });
  useInvalidateOnEvents(['contractor.assigned'], [qk.contractors.all]);

  const filtersActive = Boolean(q || trade || status);
  const clearFilters = () => {
    setSearchText('');
    update({ q: undefined, trade: undefined, status: undefined });
  };

  // A trade picked from the URL may not be in the common list; keep it selectable.
  const tradeOptions =
    trade && !COMMON_TRADES.some((t) => t === trade) ? [trade, ...COMMON_TRADES] : COMMON_TRADES;
  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader
        title="Contractors"
        description="The companies and individuals who carry out work on your sites."
        actions={
          can('contractors', 'EDIT') && (
            <Button leadingIcon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
              New contractor
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 sm:max-w-sm">
          <Input
            type="search"
            aria-label="Search contractors"
            placeholder="Search by name, company or trade"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            leading={<Search className="size-4" aria-hidden="true" />}
          />
        </div>
        <div className="w-40">
          <Select
            aria-label="Filter by trade"
            value={trade}
            onChange={(event) => update({ trade: event.target.value })}
          >
            <option value="">All trades</option>
            {tradeOptions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-40">
          <Select
            aria-label="Filter by status"
            value={status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {CONTRACTOR_STATUSES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value]}
              </option>
            ))}
          </Select>
        </div>
        {filtersActive && (
          <Button variant="ghost" onClick={clearFilters} leadingIcon={<X className="size-4" />}>
            Clear filters
          </Button>
        )}
      </div>

      {list.isError && !list.data ? (
        <Card>
          <ErrorState
            title="Could not load contractors"
            message="Check your connection and try again."
            onRetry={() => void list.refetch()}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {list.isLoading && (
            <p role="status" className="sr-only">
              Loading contractors
            </p>
          )}
          <Table label="Contractors">
            <TableHead>
              <tr>
                <SortHeader
                  label="Name"
                  field="name"
                  sort={sort}
                  onSort={(value) => update({ sort: value })}
                />
                <SortHeader
                  label="Company"
                  field="company"
                  sort={sort}
                  onSort={(value) => update({ sort: value })}
                />
                <TableHeaderCell>Trade</TableHeaderCell>
                <TableHeaderCell>Email</TableHeaderCell>
                <TableHeaderCell>Phone</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Login</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {list.isLoading ? (
                <SkeletonRows />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={<HardHat className="size-6" />}
                      title={filtersActive ? 'No contractors match' : 'No contractors yet'}
                      description={
                        filtersActive
                          ? 'Try a different search or clear the filters.'
                          : 'Add your first contractor to start assigning work and tracking invoices.'
                      }
                      action={
                        filtersActive ? (
                          <Button variant="secondary" onClick={clearFilters}>
                            Clear filters
                          </Button>
                        ) : (
                          can('contractors', 'EDIT') && (
                            <Button
                              leadingIcon={<Plus className="size-4" />}
                              onClick={() => setCreating(true)}
                            >
                              New contractor
                            </Button>
                          )
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                rows.map((contractor) => (
                  <TableRow
                    key={contractor.id}
                    onClick={() => navigate(`/contractors/${contractor.id}`)}
                    className="cursor-pointer"
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar name={contractor.name} size="sm" />
                        {/* The link makes the row reachable by keyboard; the row click is a mouse shortcut. */}
                        <Link
                          to={`/contractors/${contractor.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="font-medium text-ink hover:text-brand-strong hover:underline"
                        >
                          {contractor.name}
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell>{contractor.company}</TableCell>
                    <TableCell>{contractor.trade}</TableCell>
                    <TableCell className="text-ink-muted">{contractor.email}</TableCell>
                    <TableCell className="whitespace-nowrap text-ink-muted">
                      {contractor.phone}
                    </TableCell>
                    <TableCell>
                      <ContractorStatusBadge status={contractor.status} />
                    </TableCell>
                    <TableCell>
                      <LoginBadge hasLogin={contractor.hasLogin} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {list.data && list.data.total > 0 && (
            <Pagination
              page={list.data.page}
              totalPages={list.data.totalPages}
              total={list.data.total}
              itemLabel="contractors"
              onPageChange={(next) => update({ page: String(next) })}
              disabled={list.isFetching}
            />
          )}
        </div>
      )}

      <ContractorFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => navigate(`/contractors/${id}`)}
      />
    </>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 6 }, (_, row) => (
        <TableRow key={row} aria-hidden="true">
          {Array.from({ length: 7 }, (_, cell) => (
            <TableCell key={cell}>
              <Skeleton className="h-4 w-24" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}
