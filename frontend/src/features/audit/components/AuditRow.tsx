import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AuditLogDto } from '@site/shared';
import { Avatar, Badge, TableCell, TableRow } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { resourceLabel, resourceTone } from '../labels';
import { ChangeList } from './ChangeList';

export const AUDIT_COLUMN_COUNT = 4;

/** One audit entry. Entries that recorded field changes can be expanded to show the diff. */
export function AuditRow({ entry }: { entry: AuditLogDto }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const hasChanges = entry.meta.length > 0;

  return (
    <>
      <TableRow>
        <TableCell className="whitespace-nowrap text-ink-muted">
          {formatDateTime(entry.createdAt)}
        </TableCell>
        <TableCell>
          <div className="flex items-center gap-2">
            <Avatar name={entry.actorName} size="sm" />
            <span className="font-medium whitespace-nowrap">{entry.actorName}</span>
          </div>
        </TableCell>
        <TableCell className="min-w-72">
          <div className="flex items-start gap-1">
            {hasChanges ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={detailsId}
                aria-label={`${open ? 'Hide' : 'Show'} changes: ${entry.summary}`}
                onClick={() => setOpen((current) => !current)}
                className="-ml-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-sunken hover:text-ink"
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn('size-4 transition-transform', open && 'rotate-90')}
                />
              </button>
            ) : (
              <span aria-hidden="true" className="size-7 shrink-0" />
            )}
            <span className="pt-0.5">{entry.summary}</span>
          </div>
        </TableCell>
        <TableCell>
          <Badge tone={resourceTone(entry.resourceType)}>{resourceLabel(entry.resourceType)}</Badge>
        </TableCell>
      </TableRow>
      {hasChanges && open && (
        <tr id={detailsId} className="bg-surface-sunken/50">
          <td colSpan={AUDIT_COLUMN_COUNT} className="px-4 py-3 pl-14">
            <ChangeList changes={entry.meta} />
          </td>
        </tr>
      )}
    </>
  );
}
