import { Ban, Check, Send, X } from 'lucide-react';
import type { ApprovalAction, ApprovalHistoryEntryDto } from '@site/shared';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { HISTORY_VERBS } from '../labels';

const ICONS: Record<ApprovalAction, { icon: typeof Check; style: string }> = {
  REQUESTED: { icon: Send, style: 'bg-info-soft text-info-ink' },
  APPROVED: { icon: Check, style: 'bg-success-soft text-success-ink' },
  REJECTED: { icon: X, style: 'bg-danger-soft text-danger-ink' },
  CANCELLED: { icon: Ban, style: 'bg-surface-sunken text-ink-muted' },
};

/** Everything that happened to an approval, oldest first, like a short audit trail. */
export function HistoryTimeline({ history }: { history: ApprovalHistoryEntryDto[] }) {
  return (
    <ol aria-label="Approval history" className="space-y-4">
      {history.map((entry, index) => {
        const { icon: Icon, style } = ICONS[entry.action];
        return (
          <li key={`${entry.at}-${index}`} className="relative flex gap-3">
            {index < history.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-8 -bottom-4 left-3.5 w-px -translate-x-1/2 bg-border"
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative flex size-7 shrink-0 items-center justify-center rounded-full',
                style,
              )}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pb-0.5">
              <p className="text-sm text-ink">
                <span className="font-medium">{entry.actorName}</span> {HISTORY_VERBS[entry.action]}
                <span className="text-ink-muted"> · {entry.stageLabel}</span>
              </p>
              {entry.comment && (
                <p className="mt-1 rounded-control bg-surface-sunken px-3 py-2 text-sm text-ink">
                  {entry.comment}
                </p>
              )}
              <p className="mt-1 text-xs text-ink-muted">{formatDateTime(entry.at)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
