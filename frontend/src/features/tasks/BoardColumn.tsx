import type { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Lock } from 'lucide-react';
import type { ProjectMemberDto, TaskDto, TaskStatus } from '@site/shared';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { memberName } from './hooks';
import { TaskCard } from './TaskCard';
import { TASK_STATUS_LABELS } from '@/lib/task-labels';

/** The small coloured dot in front of the column name. */
const DOT_CLASSES: Record<TaskStatus, string> = {
  TODO: 'bg-ink-muted',
  IN_PROGRESS: 'bg-info',
  REVIEW: 'bg-warning',
  DONE: 'bg-success',
};

interface BoardColumnProps {
  status: TaskStatus;
  tasks: TaskDto[];
  members: ProjectMemberDto[] | undefined;
  canDrag: boolean;
  /** Cards with a move request in flight (not draggable until it settles). */
  movingIds: ReadonlySet<string>;
  /** Cards that someone else just changed. */
  flashingIds: ReadonlySet<string>;
  /** Contractors cannot drop into Done. */
  dropDisabled: boolean;
  /** A card is being dragged right now. */
  dragging: boolean;
  /** The dragged card is currently over this column. */
  highlighted: boolean;
  onOpenTask: (taskId: string) => void;
  /** Rendered at the bottom of the column (the quick-add control). */
  footer?: ReactNode;
  /** On the all-projects board: the project code to show on each card. */
  projectCodeOf?: (projectId: string) => string | undefined;
  /** The contractor company name for a task's contractor id. */
  contractorNameOf?: (contractorId: string) => string | undefined;
}

export function BoardColumn({
  status,
  tasks,
  members,
  canDrag,
  movingIds,
  flashingIds,
  dropDisabled,
  dragging,
  highlighted,
  onOpenTask,
  footer,
  projectCodeOf,
  contractorNameOf,
}: BoardColumnProps) {
  // The column itself is a drop target so a card can be dropped on empty space or below the last card.
  const { setNodeRef } = useDroppable({ id: status, disabled: dropDisabled });
  const headingId = `column-${status}`;

  return (
    <section
      aria-labelledby={headingId}
      data-status={status}
      className={cn(
        'flex w-[17.5rem] shrink-0 snap-start flex-col rounded-card border bg-surface-sunken p-3 transition-colors lg:w-auto',
        highlighted && !dropDisabled && 'border-brand bg-brand-soft/40',
        dragging && dropDisabled && 'border-dashed opacity-60',
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-2 px-1">
        <h3 id={headingId} className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span aria-hidden="true" className={cn('size-2.5 rounded-full', DOT_CLASSES[status])} />
          {TASK_STATUS_LABELS[status]}
        </h3>
        <Badge title={`${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`}>
          {tasks.length}
        </Badge>
      </header>

      {dropDisabled && (
        <p className="mb-3 flex items-start gap-1.5 px-1 text-xs text-ink-muted">
          <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Only the project team can mark tasks as done. Move yours to In review.
        </p>
      )}

      <div ref={setNodeRef} className="flex min-h-24 flex-1 flex-col gap-2.5">
        <SortableContext
          items={tasks.map((task) => task.id)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              assigneeName={memberName(members, task.assigneeId)}
              projectCode={projectCodeOf?.(task.projectId)}
              contractorName={task.contractorId ? contractorNameOf?.(task.contractorId) : undefined}
              canDrag={canDrag && !movingIds.has(task.id)}
              flashing={flashingIds.has(task.id)}
              onOpen={onOpenTask}
            />
          ))}
        </SortableContext>
        {tasks.length === 0 && (
          <p className="rounded-control border border-dashed border-border-strong px-3 py-6 text-center text-xs text-ink-muted">
            {dropDisabled ? 'Nothing here yet' : 'No tasks. Drop a card here.'}
          </p>
        )}
      </div>

      {footer && <div className="mt-3">{footer}</div>}
    </section>
  );
}
