import type { InvoiceDto } from '@site/shared';
import { ConfirmDialog, useToast } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import { apiErrorMessage } from '@/features/contractors/lib/errors';
import { usePayInvoice } from '../api';

interface PayInvoiceDialogProps {
  invoice: InvoiceDto | null;
  /** "APX-001 · Riverside Tower": where the cost will be booked. */
  projectName: string;
  onClose: () => void;
}

/** Confirms paying an approved invoice. Paying books the amount to the project budget. */
export function PayInvoiceDialog({ invoice, projectName, onClose }: PayInvoiceDialogProps) {
  const toast = useToast();
  const pay = usePayInvoice();

  const confirm = () => {
    if (!invoice) return;
    pay.mutate(invoice.id, {
      onSuccess: () => {
        toast.success(
          `${invoice.number} marked as paid`,
          `${formatCurrency(invoice.amount)} was booked to the project budget.`,
        );
        onClose();
      },
      onError: (error) => {
        toast.error(
          'Could not mark as paid',
          apiErrorMessage(error, {
            INVOICE_NOT_APPROVED:
              'This invoice is no longer waiting for payment (someone may have just paid it). The list has been refreshed.',
          }),
        );
        onClose();
      },
    });
  };

  return (
    <ConfirmDialog
      open={invoice !== null}
      title="Mark invoice as paid?"
      confirmLabel="Mark as paid"
      loading={pay.isPending}
      onConfirm={confirm}
      onCancel={onClose}
      description={
        invoice && (
          <>
            <p>
              Pay <strong className="text-ink">{invoice.number}</strong> (
              {formatCurrency(invoice.amount)}) to {invoice.contractorName}?
            </p>
            <p className="mt-2">
              The amount will be booked as a subcontractor expense on {projectName}&apos;s budget.
              This cannot be undone.
            </p>
          </>
        )
      }
    />
  );
}
