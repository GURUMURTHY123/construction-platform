import { INVOICE_STATUSES, type InvoiceStatus } from '@site/shared';
import { cn } from '@/lib/cn';
import { INVOICE_STATUS_LABEL } from './InvoiceStatusBadge';

interface StatusChipsProps {
  value: InvoiceStatus | undefined;
  onChange: (status: InvoiceStatus | undefined) => void;
}

/** One-click status filter. Toggle buttons (aria-pressed) keep it simple and keyboard friendly. */
export function StatusChips({ value, onChange }: StatusChipsProps) {
  const chip = (label: string, status: InvoiceStatus | undefined) => {
    const active = value === status;
    return (
      <button
        key={label}
        type="button"
        aria-pressed={active}
        onClick={() => onChange(status)}
        className={cn(
          'min-h-9 rounded-full border px-3.5 text-sm font-medium transition-colors',
          active
            ? 'border-brand bg-brand-soft text-brand-strong'
            : 'border-border-strong bg-surface-raised text-ink-muted hover:text-ink',
        )}
      >
        {label}
      </button>
    );
  };

  return (
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
      {chip('All', undefined)}
      {INVOICE_STATUSES.map((status) => chip(INVOICE_STATUS_LABEL[status], status))}
    </div>
  );
}
