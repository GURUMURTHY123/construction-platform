import type { KeyboardEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, HardHat, Link2, Lock, UserRound } from 'lucide-react';
import type { TaskDto } from '@site/shared';
import { Avatar, Badge, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { formatDueDate, isOverdue } from './task-utils';
import { TASK_PRIORITY_LABELS, TASK_PRIORITY_TONES } from '@/lib/task-labels';

/** The spoken summary of a card. A role="button" hides its children from screen readers, so it all goes here. */
export function describeCard(task: TaskDto, assigneeName?: string): string {
  const parts = [`${task.title}.`, `${TASK_PRIORITY_LABELS[task.priority]} priority.`];
  if (task.dueDate) {
    parts.push(`${isOverdue(task) ? 'Overdue, due' : 'Due'} ${formatDueDate(task.dueDate)}.`);
  }
  parts.push(assigneeName ? `Assigned to ${assigneeName}.` : 'Unassigned.');
  if (task.blockedBy.length > 0) {
    parts.push(`Blocked by ${plural(task.blockedBy.length, 'unfinished task')}.`);
  }
  return parts.join(' ');
}

interface CardContentProps {
  task: TaskDto;
  assigneeName?: string;
  /** Shown on the all-projects board, where cards from different projects share a column. */
  projectCode?: string;
  /** The contractor company doing the work, when the task has one. */
  contractorName?: string;
}

/** The visual part of a card. Shared by the card on the board and the one that follows the pointer. */
export function TaskCardContent({
  task,
  assigneeName,
  projectCode,
  contractorName,
}: CardContentProps) {
  const overdue = isOverdue(task);
  const blockedCount = task.blockedBy.length;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <Badge tone={TASK_PRIORITY_TONES[task.priority]}>
          {TASK_PRIORITY_LABELS[task.priority]}
        </Badge>
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          {task.dependsOn.length > 0 && (
            <span
              className="inline-flex items-center gap-0.5"
              title={`Depends on ${plural(task.dependsOn.length, 'task')}`}
            >
              <Link2 aria-hidden="true" className="size-3.5" />
              {task.dependsOn.length}
            </span>
          )}
          {blockedCount > 0 && (
            <Tooltip content={`Blocked by ${plural(blockedCount, 'unfinished task')}`}>
              <span className="inline-flex text-warning-ink">
                <Lock aria-hidden="true" className="size-4" data-testid="blocked-lock" />
              </span>
            </Tooltip>
          )}
        </div>
      </div>

      <div>
        {projectCode && <p className="font-mono text-[11px] text-ink-muted">{projectCode}</p>}
        <p className="line-clamp-3 text-sm leading-snug font-medium break-words text-ink">
          {task.title}
        </p>
        {contractorName && (
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
            <HardHat aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{contractorName}</span>
          </p>
        )}
      </div>

      <div className="flex min-h-7 items-center justify-between gap-2">
        {task.dueDate ? (
          overdue ? (
            <Badge tone="danger" icon={<CalendarDays aria-hidden="true" className="size-3" />}>
              {formatDueDate(task.dueDate)}
            </Badge>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {formatDueDate(task.dueDate)}
            </span>
          )
        ) : (
          <span />
        )}
        {/* Someone is clocked in on this task right now. */}
        {task.clockedInUserIds.length > 0 && (
          <span
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-ink"
            title={`${task.clockedInUserIds.length} clocked in`}
          >
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-success" />
            On site{task.clockedInUserIds.length > 1 ? ` · ${task.clockedInUserIds.length}` : ''}
          </span>
        )}
        {assigneeName ? (
          <span title={assigneeName}>
            <Avatar name={assigneeName} size="sm" />
          </span>
        ) : (
          <span
            title="Unassigned"
            className="inline-flex size-7 items-center justify-center rounded-full border border-dashed border-border-strong text-ink-muted"
          >
            <UserRound aria-hidden="true" className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

export const CARD_CLASSES =
  'rounded-control border bg-surface-raised p-3 shadow-xs ring-2 ring-transparent transition-shadow duration-700';

interface TaskCardProps extends CardContentProps {
  /** Dragging needs the EDIT level; contractors may drag too (the API limits where they can drop). */
  canDrag: boolean;
  /** True for a moment after someone else changed this card. */
  flashing: boolean;
  onOpen: (taskId: string) => void;
}

/** A draggable card. Click or Enter opens the drawer; Space picks it up for keyboard dragging. */
export function TaskCard({
  task,
  assigneeName,
  projectCode,
  contractorName,
  canDrag,
  flashing,
  onOpen,
}: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !canDrag,
  });
  const { onKeyDown: startDragOnKey, ...pointerListeners } = listeners ?? {};

  // dnd-kit's keyboard activator and our "Enter opens" share one handler, so call both.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    startDragOnKey?.(event);
    if (event.key === 'Enter' && !isDragging && event.target === event.currentTarget) {
      onOpen(task.id);
    }
  };

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...pointerListeners}
      onKeyDown={handleKeyDown}
      onClick={() => onOpen(task.id)}
      role="button"
      tabIndex={0}
      aria-label={describeCard(task, assigneeName)}
      data-flash={flashing}
      data-task-id={task.id}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        CARD_CLASSES,
        'select-none hover:shadow-card data-[flash=true]:ring-brand data-[flash=true]:duration-150',
        canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        // The overlay shows the card while it moves; this one becomes a faint placeholder.
        isDragging && 'opacity-40',
      )}
    >
      <TaskCardContent
        task={task}
        assigneeName={assigneeName}
        projectCode={projectCode}
        contractorName={contractorName}
      />
    </div>
  );
}
