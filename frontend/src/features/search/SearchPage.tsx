import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, FolderKanban, Handshake, ListChecks, Search } from 'lucide-react';
import type { ContractorDto, MaterialDto, Page, ProjectDto, TaskDto } from '@site/shared';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  SearchInput,
  Skeleton,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { api } from '@/lib/api';
import { useProjectLookup } from '@/lib/project-lookups';
import { qk } from '@/lib/query-keys';
import { TASK_STATUS_LABELS, TASK_STATUS_TONES } from '@/lib/task-labels';
import { useUrlState } from '@/lib/url-state';

/** How many matches each group shows; "View all" opens the full list with the same search. */
const PER_GROUP = 5;

type ListKey = readonly unknown[];

/** One group's matches, fetched from the resource's normal list endpoint (which does the partial match). */
function useMatches<T>(key: ListKey, path: string, q: string, enabled: boolean) {
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.get<Page<T>>(path, { query: { q, limit: PER_GROUP }, signal }),
    enabled: enabled && q.length > 0,
  });
}

interface ResultGroupProps<T> {
  title: string;
  icon: ReactNode;
  /** The full list page, opened with the same search text (omitted when there is no such list). */
  viewAllTo?: string;
  query: { data?: Page<T>; isPending: boolean; isError: boolean };
  render: (item: T) => ReactNode;
  keyOf: (item: T) => string;
}

function ResultGroup<T>({ title, icon, viewAllTo, query, render, keyOf }: ResultGroupProps<T>) {
  const total = query.data?.total ?? 0;
  return (
    <Card>
      <CardHeader
        title={title}
        description={query.data ? `${total} ${total === 1 ? 'match' : 'matches'}` : undefined}
        actions={
          viewAllTo && total > PER_GROUP ? (
            <Link to={viewAllTo} className="text-sm font-medium text-brand-strong hover:underline">
              View all
            </Link>
          ) : null
        }
      />
      {query.isPending ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
        </div>
      ) : query.isError ? (
        <p className="p-4 text-sm text-danger-ink">Could not search {title.toLowerCase()}.</p>
      ) : total === 0 ? (
        <p className="flex items-center gap-2 p-4 text-sm text-ink-muted">
          {icon} No {title.toLowerCase()} match.
        </p>
      ) : (
        <ul className="divide-y">
          {query.data!.data.map((item) => (
            <li key={keyOf(item)}>{render(item)}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const rowClass =
  'flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-sunken';

/**
 * Search across the main records at once. Each group reuses its resource's list endpoint, so the same
 * permissions and the same partial match apply as on that page; groups the role cannot open are left out.
 */
export default function SearchPage() {
  usePageTitle('Search');
  const { user, can } = useAuth();
  const url = useUrlState();
  const q = url.get('q').trim();
  const encoded = encodeURIComponent(q);

  const isContractor = Boolean(user?.contractorId) || user?.roleKey === 'CONTRACTOR';
  const show = {
    projects: can('projects', 'VIEW'),
    tasks: can('tasks', 'VIEW'),
    // A contractor's "contractors" list is only their own profile, so it is not worth a group.
    contractors: can('contractors', 'VIEW') && !isContractor,
    materials: can('inventory', 'VIEW'),
  };

  const projects = useMatches<ProjectDto>(
    qk.projects.list({ q, limit: PER_GROUP, purpose: 'search' }),
    '/projects',
    q,
    show.projects,
  );
  const tasks = useMatches<TaskDto>(
    qk.tasks.list({ q, limit: PER_GROUP, purpose: 'search' }),
    '/tasks',
    q,
    show.tasks,
  );
  const contractors = useMatches<ContractorDto>(
    qk.contractors.list({ q, limit: PER_GROUP, purpose: 'search' }),
    '/contractors',
    q,
    show.contractors,
  );
  const materials = useMatches<MaterialDto>(
    qk.materials.list({ q, limit: PER_GROUP, purpose: 'search' }),
    '/materials',
    q,
    show.materials,
  );
  const { byId: projectById } = useProjectLookup(show.projects);

  return (
    <>
      <PageHeader
        title="Search"
        description="Projects, tasks, contractors and materials. Part of a word is enough."
      />
      <div className="mb-6 max-w-xl">
        <SearchInput
          aria-label="Search everything"
          placeholder="Try a city, a task, a contractor or a SKU"
          value={q}
          onCommit={(value) => url.update({ q: value })}
          autoFocus
        />
      </div>

      {!Object.values(show).some(Boolean) ? (
        <EmptyState
          icon={<Search className="size-6" />}
          title="Nothing to search here"
          description="Search covers an organization's projects, tasks, contractors and materials."
        />
      ) : !q ? (
        <EmptyState
          icon={<Search className="size-6" />}
          title="Type something to search"
          description="Results appear here grouped by type. Each group links to its full list."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {show.projects && (
            <ResultGroup
              title="Projects"
              icon={<FolderKanban className="size-4" />}
              viewAllTo={`/projects?q=${encoded}`}
              query={projects}
              keyOf={(project) => project.id}
              render={(project) => (
                <Link to={`/projects/${project.id}`} className={rowClass}>
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-xs text-ink-muted">{project.code}</span>{' '}
                    {project.name}
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{project.location.city}</span>
                </Link>
              )}
            />
          )}
          {show.tasks && (
            <ResultGroup
              title="Tasks"
              icon={<ListChecks className="size-4" />}
              query={tasks}
              keyOf={(task) => task.id}
              render={(task) => (
                <Link
                  to={`/projects/${task.projectId}?tab=board&task=${task.id}`}
                  className={rowClass}
                >
                  <span className="min-w-0 truncate">
                    {task.title}
                    <span className="ml-2 text-xs text-ink-muted">
                      {projectById.get(task.projectId)?.code ?? ''}
                    </span>
                  </span>
                  <Badge tone={TASK_STATUS_TONES[task.status]}>
                    {TASK_STATUS_LABELS[task.status]}
                  </Badge>
                </Link>
              )}
            />
          )}
          {show.contractors && (
            <ResultGroup
              title="Contractors"
              icon={<Handshake className="size-4" />}
              viewAllTo={`/contractors?q=${encoded}`}
              query={contractors}
              keyOf={(contractor) => contractor.id}
              render={(contractor) => (
                <Link to={`/contractors/${contractor.id}`} className={rowClass}>
                  <span className="min-w-0 truncate">
                    {contractor.name}
                    <span className="ml-2 text-xs text-ink-muted">{contractor.company}</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{contractor.trade}</span>
                </Link>
              )}
            />
          )}
          {show.materials && (
            <ResultGroup
              title="Materials"
              icon={<Boxes className="size-4" />}
              viewAllTo={`/inventory?q=${encoded}`}
              query={materials}
              keyOf={(material) => material.id}
              render={(material) => (
                <Link to={`/inventory?q=${encodeURIComponent(material.sku)}`} className={rowClass}>
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-xs text-ink-muted">{material.sku}</span>{' '}
                    {material.name}
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">
                    {material.onHand - material.reserved} {material.unit.toLowerCase()} available
                  </span>
                </Link>
              )}
            />
          )}
        </div>
      )}
    </>
  );
}
