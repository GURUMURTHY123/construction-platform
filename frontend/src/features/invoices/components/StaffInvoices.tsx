import { FileText, X } from 'lucide-react';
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
import { projectLabel, useProjectLookup } from '@/features/contractors/api';
import { useInvalidateOnEvents } from '@/features/contractors/lib/realtime';
import { readPage, useUrlState } from '@/features/contractors/lib/url-state';
import { qk } from '@/lib/query-keys';
import { useContractorOptions, useInvoiceList } from '../api';
import { InvoiceTable } from './InvoiceTable';
import { StatusChips } from './StatusChips';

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

  const list = useInvoiceList({
    status,
    projectId: projectId || undefined,
    contractorId: contractorId || undefined,
    sort,
    page,
    limit: PAGE_SIZE,
  });
  useInvalidateOnEvents(['invoice.updated'], [qk.invoices.all, qk.contractors.all, qk.budgets.all]);

  const filtersActive = Boolean(status || projectId || contractorId);
  const clear = () => update({ status: undefined, projectId: undefined, contractorId: undefined });

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Contractor invoices across your projects, from draft to paid."
      />

      <div className="mb-4 space-y-3">
        <StatusChips value={status} onChange={(next) => update({ status: next })} />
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
                  {contractor.name} ({contractor.company})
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

      {list.isError && !list.data ? (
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
