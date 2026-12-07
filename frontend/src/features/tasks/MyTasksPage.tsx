import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, ListChecks, Lock } from 'lucide-react';
import { TASK_STATUSES, type ProjectDto, type TaskDto, type TaskStatus } from '@site/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { groupByStatus, isTaskStatus } from './board-logic';
import { useTaskRealtime } from './hooks';
import { TaskDrawer } from './TaskDrawer';
import { fetchMyTasks, fetchProjectLookup } from './tasks-api';
import { formatDueDate, isContractorUser, isOverdue } from './task-utils';
import { TASK_PRIORITY_LABELS, TASK_PRIORITY_TONES, TASK_STATUS_LABELS } from '@/lib/task-labels';

/** Oldest due date first; tasks without one go last. */
function byDueDate(a: TaskDto, b: TaskDto): number {
  if (a.dueDate === b.dueDate) return 0;
  if (!a.dueDate) return 1;
  if (!b.dueDate) return -1;
  return a.dueDate.localeCompare(b.dueDate);
}

/**
 * Everything assigned to you across projects, grouped by status. Shown as the "Assigned to me" view of
 * the Tasks page (`embedded` hides this component's own page header there).
 */
export default function MyTasksPage({ embedded = false }: { embedded?: boolean }) {
  usePageTitle(embedded ? 'Tasks' : 'My tasks');
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const contractor = isContractorUser(user);

  const statusParam = params.get('status') ?? '';
  const status: TaskStatus | '' = isTaskStatus(statusParam) ? statusParam : '';
  const overdueOnly = params.get('overdue') === 'true';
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

  // Contractors are already limited to their own tasks by the API, so they do not send `mine`.
  const filters = { mine: !contractor, status, overdue: overdueOnly };
  const tasksQuery = useQuery({
    queryKey: qk.tasks.list({ scope: 'mine', status, overdue: overdueOnly }),
    queryFn: ({ signal }) => fetchMyTasks(filters, signal),
  });

  // Tasks only carry a project id, so the project names come from one lookup request. If it
  // fails the rows still work; they just show a generic label.
  const projectsQuery = useQuery({
    queryKey: qk.projects.list({ lookup: 'task-project-names' }),
    queryFn: ({ signal }) => fetchProjectLookup(signal),
    staleTime: 60_000,
  });
  const projectsById = useMemo(
    () => new Map<string, ProjectDto>((projectsQuery.data ?? []).map((p) => [p.id, p])),
    [projectsQuery.data],
  );

  // The drawer joins the project's room itself; here we only merge what arrives.
  useTaskRealtime(undefined);

  const groups = useMemo(() => {
    const grouped = groupByStatus(tasksQuery.data ?? []);
    for (const key of TASK_STATUSES) grouped[key] = [...grouped[key]].sort(byDueDate);
    return grouped;
  }, [tasksQuery.data]);

  // Done is long and rarely needed, so it starts collapsed.
  const [doneOpen, setDoneOpen] = useState(false);

  const total = tasksQuery.data?.length ?? 0;
  const filtering = Boolean(status || overdueOnly);

  return (
    <>
      {!embedded && (
        <PageHeader
          title="My tasks"
          description={
            contractor
              ? 'Tasks assigned to your company.'
              : 'Everything assigned to you, across all your projects.'
          }
        />
      )}

      <div role="search" aria-label="Filter tasks" className="mb-5 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-52">
          <label htmlFor="mytasks-status" className="sr-only">
            Status
          </label>
          <Select
            id="mytasks-status"
            value={status}
            onChange={(event) => updateParams({ status: event.target.value || null })}
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {TASK_STATUS_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
        <button
          type="button"
          aria-pressed={overdueOnly}
          onClick={() => updateParams({ overdue: overdueOnly ? null : 'true' })}
          className={cn(
            'inline-flex min-h-10 items-center rounded-control border px-3.5 text-sm font-medium transition-colors',
            overdueOnly
              ? 'border-danger bg-danger-soft text-danger-ink'
              : 'border-border-strong bg-surface-raised text-ink hover:bg-surface-sunken',
          )}
        >
          Overdue only
        </button>
        {filtering && (
          <Button variant="ghost" onClick={() => updateParams({ status: null, overdue: null })}>
            Clear filters
          </Button>
        )}
      </div>

      {tasksQuery.isPending ? (
        <MyTasksSkeleton />
      ) : tasksQuery.isError ? (
        <ErrorState
          title="Could not load your tasks"
          message="Check your connection and try again."
          onRetry={() => void tasksQuery.refetch()}
        />
      ) : total === 0 ? (
        <Card>
          <EmptyState
            icon={<ListChecks className="size-6" />}
            title={filtering ? 'No tasks match your filters' : 'Nothing assigned to you'}
            description={
              filtering
                ? 'Try a different status or turn off the overdue filter.'
                : 'When a task is assigned to you it will show up here.'
            }
            action={
              filtering ? (
                <Button
                  variant="secondary"
                  onClick={() => updateParams({ status: null, overdue: null })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {TASK_STATUSES.filter((key) => groups[key].length > 0).map((key) => {
            const collapsible = key === 'DONE' && !status;
            const expanded = !collapsible || doneOpen;
            const listId = `mytasks-group-${key}`;
            return (
              <section key={key} aria-labelledby={`${listId}-heading`}>
                <h2 id={`${listId}-heading`} className="mb-2 text-sm font-semibold text-ink">
                  {collapsible ? (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={listId}
                      onClick={() => setDoneOpen((open) => !open)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-control pr-2 hover:text-brand-strong sm:min-h-8"
                    >
                      {expanded ? (
                        <ChevronDown aria-hidden="true" className="size-4" />
                      ) : (
                        <ChevronRight aria-hidden="true" className="size-4" />
                      )}
                      {TASK_STATUS_LABELS[key]}
                      <Badge>{groups[key].length}</Badge>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      {TASK_STATUS_LABELS[key]}
                      <Badge>{groups[key].length}</Badge>
                    </span>
                  )}
                </h2>
                {expanded && (
                  <Card>
                    <ul id={listId} className="divide-y">
                      {groups[key].map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          project={projectsById.get(task.projectId)}
                          onOpen={() => updateParams({ task: task.id }, false)}
                        />
                      ))}
                    </ul>
                  </Card>
                )}
              </section>
            );
          })}
        </div>
      )}

      <TaskDrawer taskId={openTaskId} onClose={() => updateParams({ task: null })} joinRoom />
    </>
  );
}

interface TaskRowProps {
  task: TaskDto;
  project: ProjectDto | undefined;
  onOpen: () => void;
}

function TaskRow({ task, project, onOpen }: TaskRowProps) {
  const overdue = isOverdue(task);
  const projectLabel = project ? `${project.code} · ${project.name}` : 'Project';
  return (
    <li className="flex items-stretch gap-1 pr-2">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-surface-sunken sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {task.blockedBy.length > 0 && (
            <Lock
              className="size-4 shrink-0 text-warning-ink"
              role="img"
              aria-label={`Blocked by ${plural(task.blockedBy.length, 'unfinished task')}`}
            />
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">{task.title}</span>
            <span className="block truncate text-xs text-ink-muted">{projectLabel}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge tone={TASK_PRIORITY_TONES[task.priority]}>
            {TASK_PRIORITY_LABELS[task.priority]}
          </Badge>
          {task.dueDate ? (
            overdue ? (
              <Badge tone="danger">Overdue · {formatDueDate(task.dueDate)}</Badge>
            ) : (
              <span className="text-xs text-ink-muted">Due {formatDueDate(task.dueDate)}</span>
            )
          ) : (
            <span className="text-xs text-ink-muted">No due date</span>
          )}
        </span>
      </button>
      <Link
        to={`/projects/${task.projectId}?tab=board&task=${task.id}`}
        aria-label={`Open ${task.title} on the board`}
        title="Open on the board"
        className="my-auto inline-flex size-10 shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink sm:size-9"
      >
        <ExternalLink aria-hidden="true" className="size-4" />
      </Link>
    </li>
  );
}

function MyTasksSkeleton() {
  return (
    <div role="status" aria-label="Loading your tasks" className="flex flex-col gap-3">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  );
}
