import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { InvoiceDto, InvoiceStatus } from '@site/shared';
import { Button, Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/cn';
import { formatCurrency, formatRelative } from '@/lib/format';
import { projectLabel, useProjectLookup } from '@/lib/project-lookups';
import { useInvoiceList, useInvoiceSummary } from '../api';
import { INVOICE_STATUS_LABEL } from './InvoiceStatusBadge';
import { PayInvoiceDialog } from './PayInvoiceDialog';

/** Left to right, the way an invoice travels. Rejected sits at the end as the off-ramp. */
const COLUMNS: InvoiceStatus[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'REJECTED'];
/** Newest cards per column; the header still shows the full count and total. */
const CARDS_PER_COLUMN = 20;

const DOT: Record<InvoiceStatus, string> = {
  DRAFT: 'bg-ink-muted',
  SUBMITTED: 'bg-info',
  APPROVED: 'bg-brand',
  PAID: 'bg-success',
  REJECTED: 'bg-danger',
};

interface Filters {
  projectId?: string;
  contractorId?: string;
}

interface InvoiceBoardProps extends Filters {
  /** Opens the table filtered to one status ("Show all"). */
  onShowAll: (status: InvoiceStatus) => void;
}

/**
 * A read-only pipeline of invoices by status. Cards are not draggable on purpose: an invoice only moves
 * through its own rules (the contractor submits, the approval workflow approves or rejects with the
 * right role at each stage, staff pay), and a drag could look like it skips an approval stage. Each card
 * offers the one action that is allowed instead: open the approval, or mark it as paid.
 */
export function InvoiceBoard({ projectId, contractorId, onShowAll }: InvoiceBoardProps) {
  const filters = { projectId, contractorId };
  const summary = useInvoiceSummary(filters);
  const [paying, setPaying] = useState<InvoiceDto | null>(null);
  const { byId } = useProjectLookup();

  return (
    <>
      <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-4 xl:mx-0 xl:grid xl:grid-cols-5 xl:overflow-visible xl:px-0">
        {COLUMNS.map((status) => (
          <InvoiceColumn
            key={status}
            status={status}
            filters={filters}
            count={summary.data?.[status].count}
            total={summary.data?.[status].total}
            onPay={setPaying}
            onShowAll={() => onShowAll(status)}
          />
        ))}
      </div>
      <PayInvoiceDialog
        invoice={paying}
        projectName={paying ? projectLabel(byId.get(paying.projectId)) : ''}
        onClose={() => setPaying(null)}
      />
    </>
  );
}

interface InvoiceColumnProps {
  status: InvoiceStatus;
  filters: Filters;
  count: number | undefined;
  total: number | undefined;
  onPay: (invoice: InvoiceDto) => void;
  onShowAll: () => void;
}

function InvoiceColumn({ status, filters, count, total, onPay, onShowAll }: InvoiceColumnProps) {
  const list = useInvoiceList({
    ...filters,
    status,
    sort: 'createdAt:desc',
    page: 1,
    limit: CARDS_PER_COLUMN,
  });
  const invoices = list.data?.data ?? [];
  const hidden = (count ?? 0) - invoices.length;

  return (
    <section
      aria-label={`${INVOICE_STATUS_LABEL[status]} invoices`}
      className="flex w-72 shrink-0 snap-start flex-col rounded-card bg-surface-sunken p-3 xl:w-auto"
    >
      <header className="mb-3 px-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span aria-hidden="true" className={cn('size-2 rounded-full', DOT[status])} />
            {INVOICE_STATUS_LABEL[status]}
          </h2>
          <span className="rounded-full border px-2 text-xs text-ink-muted">{count ?? '–'}</span>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          {total === undefined ? ' ' : formatCurrency(total)}
        </p>
      </header>

      {list.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : list.isError ? (
        <p className="px-1 text-sm text-danger-ink">Could not load these invoices.</p>
      ) : invoices.length === 0 ? (
        <p className="rounded-card border border-dashed px-3 py-6 text-center text-sm text-ink-muted">
          None
        </p>
      ) : (
        <ul className="space-y-2">
          {invoices.map((invoice) => (
            <li key={invoice.id}>
              <InvoiceCardMini invoice={invoice} onPay={onPay} />
            </li>
          ))}
        </ul>
      )}

      {hidden > 0 && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={onShowAll}>
          Show all {count} in the table
        </Button>
      )}
    </section>
  );
}

function InvoiceCardMini({
  invoice,
  onPay,
}: {
  invoice: InvoiceDto;
  onPay: (invoice: InvoiceDto) => void;
}) {
  const { user, can } = useAuth();
  const { byId } = useProjectLookup();
  const project = byId.get(invoice.projectId);
  const canPay = !user?.contractorId && can('invoices', 'EDIT');

  return (
    <article className="rounded-card border bg-surface-raised p-3 text-sm shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-xs text-ink-muted">{invoice.number}</span>
        <span className="font-semibold text-ink">{formatCurrency(invoice.amount)}</span>
      </div>
      <p className="mt-1 truncate font-medium text-ink">{invoice.contractorName}</p>
      <p className="truncate text-xs text-ink-muted">
        {project ? project.code : 'Project'} · {formatRelative(invoice.createdAt)}
      </p>
      {invoice.status === 'REJECTED' && invoice.rejectionReason && (
        <p className="mt-2 line-clamp-2 text-xs text-danger-ink">“{invoice.rejectionReason}”</p>
      )}
      {invoice.status === 'SUBMITTED' && invoice.approvalId && can('approvals', 'VIEW') && (
        <Link
          to={`/approvals?focus=${invoice.approvalId}`}
          className="mt-2 inline-block text-xs font-medium text-brand-strong hover:underline"
        >
          Review approval
        </Link>
      )}
      {invoice.status === 'APPROVED' && canPay && (
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => onPay(invoice)}>
          Mark as paid
        </Button>
      )}
    </article>
  );
}
