import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Wallet } from 'lucide-react';
import type { InvoiceDto } from '@site/shared';
import {
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  SortHeader,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { projectLabel, useProjectLookup } from '@/lib/project-lookups';
import { formatCurrency, formatDate } from '@/lib/format';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import { PayInvoiceDialog } from './PayInvoiceDialog';

interface InvoiceTableProps {
  invoices: InvoiceDto[];
  loading?: boolean;
  /** Shown instead of rows when there is nothing to list. */
  empty: ReactNode;
  /** The contractor column is pointless on a single contractor's page. */
  showContractor?: boolean;
  /** Pass both to make the Number, Amount and Created headers sortable. */
  sort?: string;
  onSort?: (sort: string) => void;
}

/**
 * Read-only table of invoices for staff (and for a contractor's own detail page). Staff with EDIT
 * get "Mark as paid" on approved rows; submitted rows link to the approval that decides them.
 */
export function InvoiceTable({
  invoices,
  loading = false,
  empty,
  showContractor = true,
  sort,
  onSort,
}: InvoiceTableProps) {
  const { user, can } = useAuth();
  const { byId } = useProjectLookup();
  const [paying, setPaying] = useState<InvoiceDto | null>(null);

  // A contractor holds EDIT on invoices (to manage their own), but paying is a staff action.
  const canPay = !user?.contractorId && can('invoices', 'EDIT');
  const canOpenApprovals = can('approvals', 'VIEW');
  const columns = 8 + (showContractor ? 1 : 0);

  const header = (
    label: string,
    field: string,
    firstDirection: 'asc' | 'desc' = 'asc',
    className?: string,
  ) =>
    sort !== undefined && onSort ? (
      <SortHeader
        label={label}
        field={field}
        sort={sort}
        firstDirection={firstDirection}
        onSort={onSort}
        className={className}
      />
    ) : (
      <TableHeaderCell className={className}>{label}</TableHeaderCell>
    );

  return (
    <>
      <Table label="Invoices">
        <TableHead>
          <tr>
            {header('Invoice', 'number')}
            {showContractor && <TableHeaderCell>Contractor</TableHeaderCell>}
            <TableHeaderCell>Project</TableHeaderCell>
            {header('Amount', 'amount', 'desc', 'text-right')}
            <TableHeaderCell>Status</TableHeaderCell>
            {header('Created', 'createdAt', 'desc')}
            <TableHeaderCell>Submitted</TableHeaderCell>
            <TableHeaderCell>Paid</TableHeaderCell>
            <TableHeaderCell>
              <span className="sr-only">Actions</span>
            </TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {loading ? (
            Array.from({ length: 5 }, (_, row) => (
              <TableRow key={row} aria-hidden="true">
                {Array.from({ length: columns }, (_, cell) => (
                  <TableCell key={cell}>
                    <Skeleton className="h-4 w-20" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : invoices.length === 0 ? (
            <tr>
              <td colSpan={columns}>{empty}</td>
            </tr>
          ) : (
            invoices.map((invoice) => (
              <TableRow key={invoice.id}>
                <TableCell>
                  <p className="font-medium text-ink">{invoice.number}</p>
                  <p
                    className="max-w-64 truncate text-xs text-ink-muted"
                    title={invoice.description}
                  >
                    {invoice.description}
                  </p>
                  {invoice.taskTitle && (
                    <p
                      className="max-w-64 truncate text-xs text-ink-muted"
                      title={invoice.taskTitle}
                    >
                      For task: {invoice.taskTitle}
                    </p>
                  )}
                  {invoice.status === 'REJECTED' && invoice.rejectionReason && (
                    <p
                      className="mt-0.5 max-w-64 truncate text-xs text-danger-ink"
                      title={invoice.rejectionReason}
                    >
                      Rejected: {invoice.rejectionReason}
                    </p>
                  )}
                </TableCell>
                {showContractor && (
                  <TableCell>
                    <Link
                      to={`/contractors/${invoice.contractorId}`}
                      className="hover:text-brand-strong hover:underline"
                    >
                      {invoice.contractorName}
                    </Link>
                  </TableCell>
                )}
                <TableCell className="whitespace-nowrap">
                  {projectLabel(byId.get(invoice.projectId))}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatCurrency(invoice.amount)}
                </TableCell>
                <TableCell>
                  <InvoiceStatusBadge status={invoice.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-ink-muted">
                  {formatDate(invoice.createdAt)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-ink-muted">
                  {formatDate(invoice.submittedAt)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-ink-muted">
                  {formatDate(invoice.paidAt)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {invoice.status === 'SUBMITTED' && invoice.approvalId && canOpenApprovals && (
                    <Link
                      to={`/approvals?focus=${invoice.approvalId}`}
                      aria-label={`Review approval for ${invoice.number}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-control px-2 text-sm font-semibold text-brand-strong hover:underline sm:min-h-8"
                    >
                      Review approval
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </Link>
                  )}
                  {invoice.status === 'APPROVED' && canPay && (
                    <Button
                      size="sm"
                      leadingIcon={<Wallet className="size-4" />}
                      aria-label={`Mark ${invoice.number} as paid`}
                      onClick={() => setPaying(invoice)}
                    >
                      Mark as paid
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <PayInvoiceDialog
        invoice={paying}
        projectName={paying ? projectLabel(byId.get(paying.projectId)) : ''}
        onClose={() => setPaying(null)}
      />
    </>
  );
}
