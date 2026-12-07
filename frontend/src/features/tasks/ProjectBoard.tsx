import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { TASK_STATUSES, type TaskPriority, type TaskStatus } from '@site/shared';
import { Button, ErrorState, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectRoom } from '@/features/realtime/SocketProvider';
import { BoardColumn } from './BoardColumn';
import { BoardFilters } from './BoardFilters';
import {
  blockersOf,
  filterTasks,
  groupByStatus,
  isBelowMidpoint,
  isTaskPriority,
  isTaskStatus,
  planMove,
} from './board-logic';
import {
  memberName,
  useMoveTask,
  useProjectMembers,
  useProjectTasks,
  useTaskRealtime,
} from './hooks';
import { NewTaskModal } from './NewTaskModal';
import { QuickAddTask } from './QuickAddTask';
import { CARD_CLASSES, TaskCardContent } from './TaskCard';
import { TaskDrawer } from './TaskDrawer';
import { isContractorUser } from './task-utils';
import { useDebouncedValue } from '@/lib/hooks';
import { TASK_STATUS_LABELS } from '@/lib/task-labels';
import { Plus } from 'lucide-react';
import { useClockEvents } from './work-log';
import { useContractorNames } from './contractors';

/** How long a card keeps its highlight after someone else changed it. */
const FLASH_MS = 1600;
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The Kanban board of one project: four columns, drag and drop, filters kept in the URL, quick add,
 * the task drawer (`?task=<id>`), and live updates from other people.
 *
 * Props: `projectId` - the project whose tasks are shown. The Projects page embeds it in a tab.
 */
export function ProjectBoard({ projectId }: { projectId: string }) {
  const { user, can } = useAuth();
  useClockEvents();
  const contractorNames = useContractorNames();
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const contractor = isContractorUser(user);
  const canEdit = can('tasks', 'EDIT');
  // The API refuses task creation to contractors, so the control is not even offered.
  const canCreate = canEdit && !contractor;
  const [creating, setCreating] = useState(false);

  // ---- filters, all kept in the URL (other params such as `tab` are left alone)
  const q = params.get('q') ?? '';
  const assignee = params.get('assignee') ?? '';
  const priorityParam = params.get('priority') ?? '';
  const priority: TaskPriority | '' = isTaskPriority(priorityParam) ? priorityParam : '';
  const mine = params.get('mine') === 'true';
  const openTaskId = params.get('task');

  const updateParams = useCallback(
    (patch: Record<string, string | null>, options: { replace: boolean } = { replace: true }) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: options.replace },
      );
    },
    [setParams],
  );

  // The box updates instantly; the URL (and so the server request) follows 300 ms after typing stops.
  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  useEffect(() => {
    if (debouncedSearch !== q) updateParams({ q: debouncedSearch || null });
  }, [debouncedSearch]);

  const tasksQuery = useProjectTasks(projectId, q);
  const membersQuery = useProjectMembers(projectId);
  const members = membersQuery.data;

  const allTasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const visibleTasks = useMemo(
    () => filterTasks(allTasks, { assignee, priority, mine }, user?.id ?? null),
    [allTasks, assignee, priority, mine, user?.id],
  );
  const columns = useMemo(() => groupByStatus(visibleTasks), [visibleTasks]);
  const tasksById = useMemo(() => new Map(allTasks.map((task) => [task.id, task])), [allTasks]);
  const filtering = Boolean(q || assignee || priority || mine);

  // ---- realtime: join the project room, merge other people's changes, flash the cards they touched
  useProjectRoom(projectId);
  const [flashingIds, setFlashingIds] = useState<ReadonlySet<string>>(new Set());
  const flashTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const flash = useCallback((taskId: string) => {
    setFlashingIds((current) => new Set(current).add(taskId));
    clearTimeout(flashTimers.current.get(taskId));
    flashTimers.current.set(
      taskId,
      setTimeout(() => {
        flashTimers.current.delete(taskId);
        setFlashingIds((current) => {
          const next = new Set(current);
          next.delete(taskId);
          return next;
        });
      }, FLASH_MS),
    );
  }, []);
  useEffect(() => {
    const timers = flashTimers.current;
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, []);
  useTaskRealtime(projectId, flash);

  // ---- drag and drop
  const { move, movingIds } = useMoveTask(projectId);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);

  // Mouse needs a small drag distance so a plain click still opens the drawer. Touch needs a short
  // press, otherwise a swipe could never scroll the board sideways. Space picks a card up from the
  // keyboard; Enter is left free for "open".
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] },
    }),
  );

  const statusOfTarget = (id: string): TaskStatus | null =>
    isTaskStatus(id) ? id : (tasksById.get(id)?.status ?? null);

  /** What happens when a card is released: decide, guard, then start the optimistic move. */
  const dropCard = (activeCardId: string, overId: string, placeAfterOver: boolean) => {
    if (movingIds.has(activeCardId)) return;
    const plan = planMove(visibleTasks, activeCardId, overId, placeAfterOver);
    const task = tasksById.get(activeCardId);
    if (!plan || !task) return;

    if (plan.status === 'DONE' && contractor) {
      toast.info('Only the project team can mark a task as done', 'Move it to In review instead.');
      return;
    }
    // Same rule the API enforces, checked first so the card never jumps and snaps back.
    if (plan.status === 'DONE' && plan.fromStatus !== 'DONE' && task.blockedBy.length > 0) {
      const titles = blockersOf(allTasks, task).map((blocker) => blocker.title);
      toast.error('This task is blocked', `Finish these first: ${titles.join(', ')}`);
      return;
    }
    move(plan);
  };

  const handleDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const handleDragOver = (event: DragOverEvent) =>
    setOverStatus(event.over ? statusOfTarget(String(event.over.id)) : null);
  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    setOverStatus(null);
    if (!event.over) return;
    dropCard(
      String(event.active.id),
      String(event.over.id),
      isBelowMidpoint(event.active.rect.current.translated, event.over.rect),
    );
  };
  const handleDragCancel = () => {
    setActiveId(null);
    setOverStatus(null);
  };

  // Spoken by screen readers while a card is moved with the keyboard.
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const task = tasksById.get(String(active.id));
      if (!task) return undefined;
      const column = columns[task.status];
      const place = column.findIndex((candidate) => candidate.id === task.id) + 1;
      return `Picked up task ${task.title}. It is in ${TASK_STATUS_LABELS[task.status]}, position ${place} of ${column.length}.`;
    },
    onDragOver: ({ active, over }) => {
      const task = tasksById.get(String(active.id));
      if (!task || !over) return task ? `Task ${task.title} is not over a column.` : undefined;
      const status = statusOfTarget(String(over.id));
      return status ? `Task ${task.title} is over ${TASK_STATUS_LABELS[status]}.` : undefined;
    },
    onDragEnd: ({ active, over }) => {
      const task = tasksById.get(String(active.id));
      if (!task) return undefined;
      const status = over ? statusOfTarget(String(over.id)) : null;
      return status
        ? `Dropped task ${task.title} in ${TASK_STATUS_LABELS[status]}.`
        : `Task ${task.title} was dropped outside a column and did not move.`;
    },
    onDragCancel: ({ active }) => {
      const task = tasksById.get(String(active.id));
      return task ? `Moving task ${task.title} was cancelled. It did not move.` : undefined;
    },
  };

  // ---- drawer
  const openTask = (taskId: string) => updateParams({ task: taskId }, { replace: false });
  const closeTask = () => updateParams({ task: null });

  const clearFilters = () => {
    setSearchInput('');
    updateParams({ q: null, assignee: null, priority: null, mine: null });
  };

  const activeTask = activeId ? tasksById.get(activeId) : undefined;

  return (
    <div>
      <BoardFilters
        search={searchInput}
        onSearchChange={setSearchInput}
        assignee={assignee}
        priority={priority}
        mine={mine}
        members={members}
        showPeopleFilters={!contractor}
        searching={tasksQuery.isFetching && !tasksQuery.isPending}
        onChange={(patch) =>
          updateParams({
            ...(patch.assignee !== undefined && { assignee: patch.assignee || null }),
            ...(patch.priority !== undefined && { priority: patch.priority || null }),
            ...(patch.mine !== undefined && { mine: patch.mine ? 'true' : null }),
          })
        }
        onClear={clearFilters}
        actions={
          canCreate && (
            <Button
              leadingIcon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setCreating(true)}
            >
              New task
            </Button>
          )
        }
      />
      {creating && (
        <NewTaskModal
          projectId={projectId}
          members={membersQuery.data}
          onClose={() => setCreating(false)}
          onCreated={(task) => openTask(task.id)}
        />
      )}

      {tasksQuery.isPending ? (
        <BoardSkeleton />
      ) : tasksQuery.isError && !tasksQuery.data ? (
        <ErrorState
          title="Could not load the board"
          message="The tasks of this project could not be loaded. Check your connection and try again."
          onRetry={() => void tasksQuery.refetch()}
        />
      ) : (
        <>
          {filtering && visibleTasks.length === 0 && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed bg-surface-raised px-4 py-3 text-sm text-ink-muted"
            >
              No tasks match your filters.
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          )}

          <DndContext
            id={`board-${projectId}`}
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
            accessibility={{
              announcements,
              screenReaderInstructions: {
                draggable:
                  'To pick up a task, press Space. Use the arrow keys to move it between columns and positions, press Space again to drop it, or Escape to cancel. Press Enter to open the task.',
              },
            }}
          >
            <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {TASK_STATUSES.map((status) => (
                <BoardColumn
                  key={status}
                  status={status}
                  tasks={columns[status]}
                  members={members}
                  canDrag={canEdit}
                  movingIds={movingIds}
                  flashingIds={flashingIds}
                  dropDisabled={contractor && status === 'DONE'}
                  dragging={activeId !== null}
                  highlighted={overStatus === status}
                  contractorNameOf={(id) => contractorNames.get(id)}
                  onOpenTask={openTask}
                  footer={canCreate && <QuickAddTask projectId={projectId} status={status} />}
                />
              ))}
            </div>

            <DragOverlay>
              {activeTask && (
                <div
                  role="group"
                  aria-label={`Moving ${activeTask.title}`}
                  className={`${CARD_CLASSES} rotate-1 cursor-grabbing shadow-overlay ring-brand`}
                >
                  <TaskCardContent
                    task={activeTask}
                    assigneeName={memberName(members, activeTask.assigneeId)}
                  />
                </div>
              )}
            </DragOverlay>
          </DndContext>
        </>
      )}

      <TaskDrawer taskId={openTaskId} projectId={projectId} onClose={closeTask} />
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading board"
      className="flex gap-4 overflow-x-auto pb-4 lg:grid lg:grid-cols-4"
    >
      {TASK_STATUSES.map((status) => (
        <div
          key={status}
          className="w-[17.5rem] shrink-0 rounded-card border bg-surface-sunken p-3 lg:w-auto"
        >
          <Skeleton className="mb-3 h-5 w-28" />
          <div className="flex flex-col gap-2.5">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-24 w-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
