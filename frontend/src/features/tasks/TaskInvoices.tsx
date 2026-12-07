import { useQuery } from '@tanstack/react-query';
import { Receipt } from 'lucide-react';
import type { InvoiceDto, Page, TaskDto } from '@site/shared';
import { Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { InvoiceStatusBadge } from '@/features/invoices';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { isContractorUser } from './task-utils';

/**
 * Invoices section of the task drawer: the contractor invoices billed to this task. An invoice
 * belongs to a contractor's assignment (scope and agreed cost) and can name the task it is for.
 */
export function TaskInvoices({ task }: { task: TaskDto }) {
  const { user } = useAuth();
  const query = useQuery({
    // Under `invoices`, so paying or approving an invoice anywhere refreshes this list.
    queryKey: qk.invoices.list({ taskId: task.id, limit: 20 }),
    queryFn: ({ signal }) =>
      api.get<Page<InvoiceDto>>('/invoices', { query: { taskId: task.id, limit: 20 }, signal }),
  });
  const invoices = query.data?.data ?? [];

  if (query.isPending) return <Skeleton className="h-12 w-full" />;
  return (
    <div className="space-y-2">
      {invoices.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Receipt className="size-4" aria-hidden="true" /> No invoices for this task.
        </p>
      ) : (
        <ul className="divide-y rounded-control border">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  <span className="font-mono text-xs text-ink-muted">{invoice.number}</span>{' '}
                  {formatCurrency(invoice.amount)}
                </p>
                <p className="truncate text-xs text-ink-muted">
                  {invoice.contractorName} · {formatDate(invoice.createdAt)}
                </p>
              </div>
              <InvoiceStatusBadge status={invoice.status} />
            </li>
          ))}
        </ul>
      )}
      {isContractorUser(user) && (
        <p className="text-xs text-ink-muted">
          To bill for this task, raise an invoice under Invoices and choose this task.
        </p>
      )}
    </div>
  );
}
