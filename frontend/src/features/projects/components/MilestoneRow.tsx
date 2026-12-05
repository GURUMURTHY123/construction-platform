import { CalendarClock, CircleCheck, Pencil, Send, Trash2 } from 'lucide-react';
import type { MilestoneDto } from '@site/shared';
import { Badge, Button, IconButton } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { formatDay, isOverdue } from '../dates';
import { MilestoneStatusBadge } from './StatusBadges';

interface MilestoneRowProps {
  milestone: MilestoneDto;
  /** Edit and delete (projects:FULL on an open project). Only pending milestones can change. */
  canEdit: boolean;
  /** "Request completion" (anyone who works on tasks) on an open project. */
  canRequestCompletion: boolean;
  requesting: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRequestCompletion: () => void;
}

export function MilestoneRow({
  milestone,
  canEdit,
  canRequestCompletion,
  requesting,
  onEdit,
  onDelete,
  onRequestCompletion,
}: MilestoneRowProps) {
  const overdue = isOverdue(milestone.dueDate, milestone.status);
  const pending = milestone.status === 'PENDING';

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-ink">{milestone.name}</p>
          <MilestoneStatusBadge status={milestone.status} />
          {overdue && <Badge tone="danger">Overdue</Badge>}
        </div>
        <p
          className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs ${
            overdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <CalendarClock aria-hidden="true" className="size-3.5" />
            Due {formatDay(milestone.dueDate)}
          </span>
          {milestone.completedAt && (
            <span className="inline-flex items-center gap-1 text-success-ink">
              <CircleCheck aria-hidden="true" className="size-3.5" />
              Completed {formatDate(milestone.completedAt)}
            </span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {pending && canRequestCompletion && (
          <Button
            variant="secondary"
            size="sm"
            loading={requesting}
            leadingIcon={<Send className="size-4" />}
            aria-label={`Request completion of ${milestone.name}`}
            onClick={onRequestCompletion}
          >
            Request completion
          </Button>
        )}
        {pending && canEdit && (
          <>
            <IconButton
              aria-label={`Edit milestone ${milestone.name}`}
              icon={<Pencil className="size-4" />}
              onClick={onEdit}
            />
            <IconButton
              aria-label={`Delete milestone ${milestone.name}`}
              icon={<Trash2 className="size-4" />}
              onClick={onDelete}
            />
          </>
        )}
      </div>
    </li>
  );
}
