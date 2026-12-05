import { CircleCheck, CircleX, Clock, FileEdit, Wallet } from 'lucide-react';
import type { InvoiceStatus } from '@site/shared';
import { Badge, type Tone } from '@/components/ui';

const STATUS: Record<InvoiceStatus, { tone: Tone; label: string; icon: typeof Clock }> = {
  DRAFT: { tone: 'neutral', label: 'Draft', icon: FileEdit },
  SUBMITTED: { tone: 'warning', label: 'Awaiting approval', icon: Clock },
  APPROVED: { tone: 'info', label: 'Approved', icon: CircleCheck },
  REJECTED: { tone: 'danger', label: 'Rejected', icon: CircleX },
  PAID: { tone: 'success', label: 'Paid', icon: Wallet },
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PAID: 'Paid',
};

/**
 * Coloured pill with an icon and a word, so the status never relies on colour alone.
 * @param status One of DRAFT, SUBMITTED, APPROVED, REJECTED or PAID (InvoiceDto.status).
 */
export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const { tone, label, icon: Icon } = STATUS[status];
  return (
    <Badge tone={tone} icon={<Icon className="size-3" aria-hidden="true" />}>
      {label}
    </Badge>
  );
}
