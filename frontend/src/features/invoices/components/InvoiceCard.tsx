import { Pencil, Send, Trash2, Undo2 } from 'lucide-react';
import type { InvoiceDto } from '@site/shared';
import { Alert, Button, Card } from '@/components/ui';
import { formatCurrency, formatDate } from '@/lib/format';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import { InvoiceStepper } from './InvoiceStepper';

interface InvoiceCardProps {
  invoice: InvoiceDto;
  projectName: string;
  /** True while a submit or withdraw for THIS invoice is running. */
  busy: boolean;
  onEdit: (invoice: InvoiceDto) => void;
  onSubmit: (invoice: InvoiceDto) => void;
  onWithdraw: (invoice: InvoiceDto) => void;
  onDelete: (invoice: InvoiceDto) => void;
}

/** A contractor's view of one invoice: where it stands, why it was rejected, what they can do next. */
export function InvoiceCard({
  invoice,
  projectName,
  busy,
  onEdit,
  onSubmit,
  onWithdraw,
  onDelete,
}: InvoiceCardProps) {
  const { status } = invoice;
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-ink">{invoice.number}</h3>
            <InvoiceStatusBadge status={status} />
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {projectName}
            {invoice.taskTitle && <> · For task: {invoice.taskTitle}</>}
          </p>
        </div>
        <p className="text-xl font-semibold text-ink tabular-nums">
          {formatCurrency(invoice.amount)}
        </p>
      </div>

      <p className="text-sm whitespace-pre-line text-ink">{invoice.description}</p>

      {status === 'REJECTED' && (
        <Alert title="This invoice was rejected">
          {invoice.rejectionReason || 'No reason was given.'}
        </Alert>
      )}

      <InvoiceStepper status={status} />

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <p className="text-xs text-ink-muted">
          Created {formatDate(invoice.createdAt)}
          {invoice.submittedAt && ` · Submitted ${formatDate(invoice.submittedAt)}`}
          {invoice.paidAt && ` · Paid ${formatDate(invoice.paidAt)}`}
        </p>

        <div className="flex flex-wrap gap-2">
          {status === 'DRAFT' && (
            <>
              <Button
                size="sm"
                variant="secondary"
                leadingIcon={<Pencil className="size-4" />}
                disabled={busy}
                aria-label={`Edit ${invoice.number}`}
                onClick={() => onEdit(invoice)}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leadingIcon={<Trash2 className="size-4" />}
                disabled={busy}
                aria-label={`Delete ${invoice.number}`}
                onClick={() => onDelete(invoice)}
              >
                Delete
              </Button>
              <Button
                size="sm"
                leadingIcon={<Send className="size-4" />}
                loading={busy}
                aria-label={`Submit ${invoice.number}`}
                onClick={() => onSubmit(invoice)}
              >
                Submit
              </Button>
            </>
          )}
          {status === 'SUBMITTED' && (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<Undo2 className="size-4" />}
              loading={busy}
              aria-label={`Withdraw ${invoice.number}`}
              onClick={() => onWithdraw(invoice)}
            >
              Withdraw
            </Button>
          )}
          {status === 'REJECTED' && (
            <Button
              size="sm"
              leadingIcon={<Pencil className="size-4" />}
              aria-label={`Revise ${invoice.number}`}
              onClick={() => onEdit(invoice)}
            >
              Revise
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
