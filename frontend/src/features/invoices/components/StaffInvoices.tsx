import type { ReactNode } from 'react';
import { Columns3, FileText, Table2, X } from 'lucide-react';
import { INVOICE_STATUSES } from '@site/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Select,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { projectLabel, useProjectLookup } from '@/lib/project-lookups';
import { useInvalidateOnEvents } from '@/features/realtime/hooks';
import { readPage, useUrlState } from '@/lib/url-state';
import { qk } from '@/lib/query-keys';
import { useContractorOptions, useInvoiceList } from '../api';
import { InvoiceBoard } from './InvoiceBoard';
import { InvoiceTable } from './InvoiceTable';
import { StatusChips } from './StatusChips';
import { cn } from '@/lib/cn';

const PAGE_SIZE = 10;
const DEFAULT_SORT = 'createdAt:desc';

/** Staff view: every invoice in the organisation, filterable, with pay and approval shortcuts. */
export function StaffInvoices() {
  const { can } = useAuth();
  const { params, update } = useUrlState();
  const { projects } = useProjectLookup();
  const contractors = useContractorOptions(can('contractors', 'VIEW'));

  const statusParam = params.get('status');
  const status = INVOICE_STATUSES.find((value) => value === statusParam);
  const projectId = params.get('projectId') ?? '';
  const contractorId = params.get('contractorId') ?? '';
  const sort = params.get('sort') ?? DEFAULT_SORT;
  const page = readPage(params);
  const view = params.get('view') === 'board' ? 'board' : 'table';

  const list = useInvoiceList(
    {
      status,
      projectId: projectId || undefined,
      contractorId: contractorId || undefined,
      sort,
      page,
      limit: PAGE_SIZE,
      // The board loads its own columns; the table's request is only needed in table view.
    },
    view === 'table',
  );
  useInvalidateOnEvents(['invoice.updated'], [qk.invoices.all, qk.contractors.all, qk.budgets.all]);

  const filtersActive = Boolean(status || projectId || contractorId);
  const clear = () => update({ status: undefined, projectId: undefined, contractorId: undefined });

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Contractor invoices across your projects, from draft to paid."
        actions={<ViewSwitch view={view} onChange={(next) => update({ view: next })} />}
      />

      <div className="mb-4 space-y-3">
        {/* On the board each status is its own column, so the status chips only apply to the table. */}
        {view === 'table' && (
          <StatusChips value={status} onChange={(next) => update({ status: next })} />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-56">
            <Select
              aria-label="Filter by project"
              value={projectId}
              onChange={(event) => update({ projectId: event.target.value })}
            >
              <option value="">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {projectLabel(project)}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-56">
            <Select
              aria-label="Filter by contractor"
              value={contractorId}
              onChange={(event) => update({ contractorId: event.target.value })}
            >
              <option value="">All contractors</option>
              {(contractors.data?.data ?? []).map((contractor) => (
                <option key={contractor.id} value={contractor.id}>
                  {contractor.company
                    ? `${contractor.name} (${contractor.company})`
                    : contractor.name}
                </option>
              ))}
            </Select>
          </div>
          {filtersActive && (
            <Button variant="ghost" onClick={clear} leadingIcon={<X className="size-4" />}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {view === 'board' ? (
        <InvoiceBoard
          projectId={projectId || undefined}
          contractorId={contractorId || undefined}
          onShowAll={(next) => update({ view: undefined, status: next })}
        />
      ) : list.isError && !list.data ? (
        <Card>
          <ErrorState
            title="Could not load invoices"
            message="Check your connection and try again."
            onRetry={() => void list.refetch()}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {list.isLoading && (
            <p role="status" className="sr-only">
              Loading invoices
            </p>
          )}
          <InvoiceTable
            invoices={list.data?.data ?? []}
            loading={list.isLoading}
            sort={sort}
            onSort={(next) => update({ sort: next })}
            empty={
              <EmptyState
                icon={<FileText className="size-6" />}
                title={filtersActive ? 'No invoices match' : 'No invoices yet'}
                description={
                  filtersActive
                    ? 'Try different filters.'
                    : 'Invoices appear here once contractors raise them against their assignments.'
                }
                action={
                  filtersActive ? (
                    <Button variant="secondary" onClick={clear}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {list.data && list.data.total > 0 && (
            <Pagination
              page={list.data.page}
              totalPages={list.data.totalPages}
              total={list.data.total}
              itemLabel="invoices"
              onPageChange={(next) => update({ page: String(next) })}
              disabled={list.isFetching}
            />
          )}
        </div>
      )}
    </>
  );
}

/** Table (sortable, paged) or Board (one column per status, with counts and totals). */
function ViewSwitch({
  view,
  onChange,
}: {
  view: 'table' | 'board';
  onChange: (next: 'board' | undefined) => void;
}) {
  const option = (value: 'table' | 'board', label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-pressed={view === value}
      onClick={() => onChange(value === 'board' ? 'board' : undefined)}
      className={cn(
        'inline-flex min-h-9 items-center gap-1.5 px-3 text-sm font-medium transition-colors',
        view === value ? 'bg-brand-soft text-brand-strong' : 'text-ink hover:bg-surface-sunken',
      )}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="Invoice view"
      className="inline-flex divide-x overflow-hidden rounded-control border border-border-strong bg-surface-raised"
    >
      {option('table', 'Table', <Table2 aria-hidden="true" className="size-4" />)}
      {option('board', 'Board', <Columns3 aria-hidden="true" className="size-4" />)}
    </div>
  );
}
