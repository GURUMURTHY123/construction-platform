import { ArrowRight } from 'lucide-react';
import type { AuditLogDto } from '@site/shared';
import { cn } from '@/lib/cn';
import { EMPTY_VALUE, formatAuditValue, isEmptyValue } from '../format-value';
import { humanize } from '../labels';

function Value({ value, tone }: { value: unknown; tone: 'old' | 'new' }) {
  const empty = isEmptyValue(value);
  return (
    <span
      className={cn(
        'rounded-control px-2 py-0.5 text-sm break-words',
        tone === 'old' ? 'bg-danger-soft text-danger-ink' : 'bg-success-soft text-success-ink',
        empty && 'italic opacity-80',
      )}
    >
      {empty ? EMPTY_VALUE : formatAuditValue(value)}
    </span>
  );
}

/** The field-level diff of one audit entry: what changed, from what, to what. */
export function ChangeList({ changes }: { changes: AuditLogDto['meta'] }) {
  return (
    <ul aria-label="Changes" className="flex flex-col gap-2">
      {changes.map((change, index) => (
        <li
          key={`${change.field}-${index}`}
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
        >
          <span className="w-40 shrink-0 text-sm font-medium text-ink">
            {humanize(change.field)}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <Value value={change.oldValue} tone="old" />
            <ArrowRight aria-hidden="true" className="size-4 text-ink-muted" />
            <span className="sr-only">changed to</span>
            <Value value={change.newValue} tone="new" />
          </span>
        </li>
      ))}
    </ul>
  );
}
