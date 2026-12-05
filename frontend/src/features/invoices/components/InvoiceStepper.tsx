import { Check, X } from 'lucide-react';
import type { InvoiceStatus } from '@site/shared';
import { cn } from '@/lib/cn';
import { INVOICE_STATUS_LABEL } from './InvoiceStatusBadge';

const HAPPY_PATH: InvoiceStatus[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID'];
const REJECTED_PATH: InvoiceStatus[] = ['DRAFT', 'SUBMITTED', 'REJECTED'];

/** The steps shown for a status: a rejected invoice ends at "Rejected" instead of Approved > Paid. */
export function stepsFor(status: InvoiceStatus): InvoiceStatus[] {
  return status === 'REJECTED' ? REJECTED_PATH : HAPPY_PATH;
}

/**
 * A compact "where is this invoice" tracker: finished steps get a tick, the current one is
 * highlighted, later ones are empty. Paid is the end of the road, so it shows as finished.
 */
export function InvoiceStepper({ status }: { status: InvoiceStatus }) {
  const steps = stepsFor(status);
  const current = steps.indexOf(status);

  return (
    <ol
      aria-label={`Invoice progress: ${INVOICE_STATUS_LABEL[status]}`}
      className="flex items-center"
    >
      {steps.map((step, index) => {
        const rejected = step === 'REJECTED';
        const done = index < current || (status === 'PAID' && index === current);
        const isCurrent = index === current && !done;
        return (
          <li
            key={step}
            aria-current={index === current ? 'step' : undefined}
            className={cn('flex items-center', index < steps.length - 1 && 'flex-1')}
          >
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px]',
                  done && 'border-success bg-success text-on-solid',
                  isCurrent && !rejected && 'border-brand bg-brand-soft text-brand-strong',
                  isCurrent && rejected && 'border-danger bg-danger text-on-solid',
                  !done && !isCurrent && 'border-border-strong bg-surface-raised text-ink-muted',
                )}
              >
                {done ? (
                  <Check className="size-3" />
                ) : rejected ? (
                  <X className="size-3" />
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={cn(
                  'text-xs',
                  // On a phone only the current step keeps its label, so the tracker fits the card.
                  index === current ? 'font-semibold text-ink' : 'hidden text-ink-muted sm:inline',
                )}
              >
                {INVOICE_STATUS_LABEL[step]}
              </span>
            </span>
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  'mx-2 h-px min-w-3 flex-1',
                  index < current ? 'bg-success' : 'bg-border',
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
