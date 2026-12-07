import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import {
  TASK_STATUSES,
  type ProjectDto,
  type ProjectMemberDto,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
} from '@site/shared';
import { Button, ErrorState, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useInvalidateOnEvents, useJoinProjectRooms } from '@/features/realtime/hooks';
import { useDebouncedValue } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import {
  blockersOf,
  filterTasks,
  groupByStatus,
  isTaskPriority,
  isTaskStatus,
} from './board-logic';
import { BoardColumn } from './BoardColumn';
import { BoardFilters } from './BoardFilters';
import { memberName } from './hooks';
import { NewTaskModal } from './NewTaskModal';
import { ALL_PROJECTS_SCOPE, invalidateProjectLists, mergeServerTask } from './task-cache';
import { TaskCardContent } from './TaskCard';
import { TaskDrawer } from './TaskDrawer';
import { describeTaskError } from './task-errors';
import { fetchAllPages, fetchMembers, moveTaskRequest } from './tasks-api';
import { isContractorUser } from './task-utils';
import { useClockEvents } from './work-log';
import { useContractorNames } from './contractors';

/** Earliest due date first, tasks without one last; then the most urgent first. */
const PRIORITY_RANK: Record<TaskPriority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
function byDueThenPriority(a: TaskDto, b: TaskDto): number {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}

const EMPTY_SET: ReadonlySet<string> = new Set();

/**
 * The Tasks page board across every project the user can see: an Org Admin sees the whole
 * organization, everyone else the projects they are on (a contractor, their own tasks).
 *
 * Dragging a card to another column changes its status, with the same rules as a project board
 * (dependencies, contractors cannot complete). Cards cannot be reordered inside a column here:
 * card order belongs to each project, and mixing projects in one column has no single order to keep.
 * Columns are sorted by due date instead; reordering is done on a project's own board.
 */
export function AllProjectsBoard({ projects }: { projects: ProjectDto[] }) {
  const { user, can } = useAuth();
  useClockEvents();
  const contractorNames = useContractorNames();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const contractor = isContractorUser(user);
  const canEdit = can('tasks', 'EDIT');
  const canCreate = canEdit && !contractor;
  const [creating, setCreating] = useState(false);

  // ---- filters (in the URL, like the project board)
  const q = params.get('q') ?? '';
  const assignee = params.get('assignee') ?? '';
  const priorityParam = params.get('priority') ?? '';
  const priority: TaskPriority | '' = isTaskPriority(priorityParam) ? priorityParam : '';
  const mine = params.get('mine') === 'true';
  const openTaskId = params.get('task');
  const updateParams = (patch: Record<string, string | null>, replace = true) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace },
    );
  const [searchInput, setSearchInput] = useState(q);
  const search = useDebouncedValue(searchInput.trim(), 300);
  useEffect(() => {
    if (search !== q) updateParams({ q: search || null });
    // Only a new debounced search should write the URL; `q` changing (back button) must not.
  }, [search]);

  // ---- data
  const listKey = qk.tasks.list({ scope: ALL_PROJECTS_SCOPE, q });
  const tasksQuery = useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => fetchAllPages<TaskDto>('/tasks', { sort: 'dueDate:asc', q }, signal),
    placeholderData: (previous) => previous,
  });
  // Assignee names come from each project's team (cached, and shared with the project boards).
  const memberQueries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [...qk.projects.detail(project.id), 'members'] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchMembers(project.id, signal),
      staleTime: 60_000,
    })),
  });
  const members = useMemo(() => {
    const byId = new Map<string, ProjectMemberDto>();
    for (const query of memberQueries) for (const m of query.data ?? []) byId.set(m.userId, m);
    return [...byId.values()];
  }, [memberQueries]);
  const codeById = useMemo(() => new Map(projects.map((p) => [p.id, p.code])), [projects]);

  // Live updates from every visible project; a short delay turns a burst into one refetch.
  useJoinProjectRooms(projects.map((project) => project.id));
  useInvalidateOnEvents(['task.created', 'task.updated', 'task.moved', 'task.deleted'], [listKey], {
    delayMs: 400,
  });

  const allTasks = tasksQuery.data ?? [];
  const visibleTasks = filterTasks(allTasks, { assignee, priority, mine }, user?.id ?? null);
  const tasksById = new Map(allTasks.map((task) => [task.id, task]));
  const grouped = groupByStatus(visibleTasks);
  for (const status of TASK_STATUSES)
    grouped[status] = [...grouped[status]].sort(byDueThenPriority);

  // ---- moving a card to another column
  const [movingIds, setMovingIds] = useState<ReadonlySet<string>>(EMPTY_SET);
  const move = useMutation({
    mutationFn: (args: { task: TaskDto; status: TaskStatus }) =>
      // No neighbours: the server puts the card at the end of that column of its own project.
      moveTaskRequest({
        taskId: args.task.id,
        version: args.task.version,
        fromStatus: args.task.status,
        status: args.status,
        position: args.task.position,
      }),
    onMutate: async ({ task, status }) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const snapshot = queryClient.getQueryData<TaskDto[]>(listKey);
      queryClient.setQueryData<TaskDto[]>(listKey, (tasks) =>
        tasks?.map((item) => (item.id === task.id ? { ...item, status } : item)),
      );
      setMovingIds((current) => new Set(current).add(task.id));
      return { snapshot };
    },
    onSuccess: (task) => {
      mergeServerTask(queryClient, task);
      // The project's own board keeps card order; let it reload its positions.
      invalidateProjectLists(queryClient, task.projectId);
    },
    onError: (error, _args, context) => {
      if (context?.snapshot) queryClient.setQueryData(listKey, context.snapshot);
      const message = describeTaskError(error, 'move');
      toast.error(message.title, message.description);
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onSettled: (_task, _error, { task }) =>
      setMovingIds((current) => {
        const next = new Set(current);
        next.delete(task.id);
        return next;
      }),
  });

  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] },
    }),
  );
  const statusOf = (id: string): TaskStatus | null =>
    isTaskStatus(id) ? id : (tasksById.get(id)?.status ?? null);

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    setOverStatus(null);
    const task = tasksById.get(String(event.active.id));
    const status = event.over ? statusOf(String(event.over.id)) : null;
    // Same column: nothing to do (order inside a column is per project, see above).
    if (!task || !status || status === task.status || movingIds.has(task.id)) return;
    if (status === 'DONE' && contractor) {
      toast.info('Only the project team can mark a task as done', 'Move it to In review instead.');
      return;
    }
    if (status === 'DONE' && task.blockedBy.length > 0) {
      const titles = blockersOf(allTasks, task).map((blocker) => blocker.title);
      toast.error('This task is blocked', `Finish these first: ${titles.join(', ')}`);
      return;
    }
    move.mutate({ task, status });
  };

  const activeTask = activeId ? tasksById.get(activeId) : undefined;
  const filtering = Boolean(q || assignee || priority || mine);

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
        onClear={() => {
          setSearchInput('');
          updateParams({ q: null, assignee: null, priority: null, mine: null });
        }}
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
      <p className="mb-3 text-xs text-ink-muted">
        All projects, sorted by due date. Drag a card to another column to change its status; to
        reorder cards, open a single project&apos;s board.
      </p>

      {tasksQuery.isPending ? (
        <div className="flex gap-4 overflow-x-auto pb-4 lg:grid lg:grid-cols-4">
          {TASK_STATUSES.map((status) => (
            <Skeleton key={status} className="h-72 w-[17.5rem] shrink-0 lg:w-auto" />
          ))}
        </div>
      ) : tasksQuery.isError && !tasksQuery.data ? (
        <ErrorState
          title="Could not load the tasks"
          message="Check your connection and try again."
          onRetry={() => void tasksQuery.refetch()}
        />
      ) : (
        <>
          {filtering && visibleTasks.length === 0 && (
            <p role="status" className="mb-4 text-sm text-ink-muted">
              No tasks match your filters.
            </p>
          )}
          <DndContext
            id="board-all-projects"
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={(event: DragStartEvent) => setActiveId(String(event.active.id))}
            onDragOver={(event: DragOverEvent) =>
              setOverStatus(event.over ? statusOf(String(event.over.id)) : null)
            }
            onDragEnd={handleDragEnd}
            onDragCancel={() => {
              setActiveId(null);
              setOverStatus(null);
            }}
          >
            <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {TASK_STATUSES.map((status) => (
                <BoardColumn
                  key={status}
                  status={status}
                  tasks={grouped[status]}
                  members={members}
                  canDrag={canEdit}
                  movingIds={movingIds}
                  flashingIds={EMPTY_SET}
                  dropDisabled={contractor && status === 'DONE'}
                  dragging={activeId !== null}
                  highlighted={overStatus === status}
                  contractorNameOf={(id) => contractorNames.get(id)}
                  onOpenTask={(taskId) => updateParams({ task: taskId }, false)}
                  projectCodeOf={(projectId) => codeById.get(projectId)}
                />
              ))}
            </div>
            <DragOverlay>
              {activeTask && (
                <div className="rotate-1 cursor-grabbing rounded-card border bg-surface-raised p-3 shadow-overlay ring-2 ring-brand">
                  <TaskCardContent
                    task={activeTask}
                    assigneeName={memberName(members, activeTask.assigneeId)}
                    projectCode={codeById.get(activeTask.projectId)}
                  />
                </div>
              )}
            </DragOverlay>
          </DndContext>
        </>
      )}

      {creating && (
        <NewTaskModal
          onClose={() => setCreating(false)}
          onCreated={(task) => updateParams({ task: task.id }, false)}
        />
      )}
      <TaskDrawer
        taskId={openTaskId}
        projectId={openTaskId ? tasksById.get(openTaskId)?.projectId : undefined}
        onClose={() => updateParams({ task: null })}
      />
    </div>
  );
}
