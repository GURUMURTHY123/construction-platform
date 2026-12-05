import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import type { InvoiceStatus } from '@site/shared';
import { Card, EmptyState, ErrorState, Pagination } from '@/components/ui';
import { useInvalidateOnEvents } from '@/features/contractors/lib/realtime';
import { qk } from '@/lib/query-keys';
import { useInvoiceList } from '../api';
import { InvoiceTable } from './InvoiceTable';
import { StatusChips } from './StatusChips';

interface ContractorInvoicesPanelProps {
  contractorId: string;
  /** True when the signed-in user is this contractor: adds a link to the page where they edit invoices. */
  isSelf?: boolean;
}

/**
 * One contractor's invoices, for the "Invoices" tab on their page. State is local (not in the URL)
 * because the URL already carries the page's tab and the main list lives on /invoices.
 */
export function ContractorInvoicesPanel({
  contractorId,
  isSelf = false,
}: ContractorInvoicesPanelProps) {
  const [status, setStatus] = useState<InvoiceStatus | undefined>();
  const [page, setPage] = useState(1);
  const list = useInvoiceList({ contractorId, status, sort: 'createdAt:desc', page, limit: 10 });
  useInvalidateOnEvents(['invoice.updated'], [qk.invoices.all]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusChips
          value={status}
          onChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
        />
        {isSelf && (
          <Link to="/invoices" className="text-sm font-semibold text-brand-strong hover:underline">
            Create or edit invoices
          </Link>
        )}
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
        <>
          <InvoiceTable
            invoices={list.data?.data ?? []}
            loading={list.isLoading}
            showContractor={false}
            empty={
              <EmptyState
                icon={<FileText className="size-6" />}
                title={status ? 'No invoices with this status' : 'No invoices yet'}
                description={
                  status
                    ? 'Choose a different status.'
                    : 'Invoices raised by this contractor will appear here.'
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
              onPageChange={setPage}
              disabled={list.isFetching}
            />
          )}
        </>
      )}
    </div>
  );
}
