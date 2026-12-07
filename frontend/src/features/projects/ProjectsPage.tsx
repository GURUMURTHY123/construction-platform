import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FolderPlus, MapPin, Plus, Search, X } from 'lucide-react';
import { PROJECT_STATUSES } from '@site/shared';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { useMediaQuery } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { CreateProjectModal } from './components/CreateProjectModal';
import { ProjectsList } from './components/ProjectsList';
import { useProjectList } from './queries';
import { PROJECT_STATUS_LABELS } from './status';
import {
  PAGE_SIZE,
  SORT_OPTIONS,
  sortParam,
  useProjectListParams,
  type SortDirection,
  type SortField,
} from './use-project-list-params';

export default function ProjectsPage() {
  usePageTitle('Projects');
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { params, update } = useProjectListParams();
  const [creating, setCreating] = useState(false);
  const wide = useMediaQuery('(min-width: 768px)');
  const canCreate = can('projects', 'FULL');

  const query = useProjectList({
    page: params.page,
    limit: PAGE_SIZE,
    q: params.q,
    status: params.status,
    city: params.city,
    sort: sortParam(params),
  });

  // New and changed projects (including ones other people create) refresh the list.
  const refreshList = () => void queryClient.invalidateQueries({ queryKey: qk.projects.all });
  useSocketEvent('project.created', refreshList);
  useSocketEvent('project.updated', refreshList);

  // If the last project on the final page was removed, step back instead of showing an empty page.
  const totalPages = query.data?.totalPages ?? 0;
  useEffect(() => {
    if (totalPages > 0 && params.page > totalPages) update({ page: totalPages }, { replace: true });
  }, [totalPages, params.page, update]);

  const hasFilters = Boolean(params.q || params.status || params.city);
  const clearFilters = () => update({ q: '', status: '', city: '' });

  return (
    <>
      <PageHeader
        title="Projects"
        description="Every site your organization is building, with status, schedule and team."
        actions={
          canCreate && (
            <Button leadingIcon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
              New project
            </Button>
          )
        }
      />

      <Card className="mb-4">
        {/* Every control is a 40px field with a label above it, so they line up on one row on wide
            screens, two by two on tablets and one per row on phones. */}
        <CardBody className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
          <Field label="Search">
            <SearchInput
              placeholder="Name, description or city"
              value={params.q}
              onCommit={(q) => update({ q }, { replace: true })}
            />
          </Field>
          <Field label="Status">
            <Select
              value={params.status}
              onChange={(event) => update({ status: event.target.value as typeof params.status })}
            >
              <option value="">All statuses</option>
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PROJECT_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="City">
            <SearchInput
              type="text"
              leading={<MapPin className="size-4" aria-hidden="true" />}
              placeholder="e.g. Pune"
              value={params.city}
              onCommit={(city) => update({ city }, { replace: true })}
            />
          </Field>
          <Field label="Sort by">
            <Select
              value={sortParam(params)}
              onChange={(event) => {
                const [sortField, sortDirection] = event.target.value.split(':') as [
                  SortField,
                  SortDirection,
                ];
                update({ sortField, sortDirection });
              }}
            >
              {SORT_OPTIONS.map((option) => (
                <option
                  key={`${option.field}:${option.direction}`}
                  value={`${option.field}:${option.direction}`}
                >
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          {hasFilters && (
            <div className="sm:col-span-2 xl:col-span-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                leadingIcon={<X className="size-4" />}
              >
                Clear filters
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {query.isPending ? (
        <ListSkeleton wide={wide} />
      ) : query.isError ? (
        <Card>
          <ErrorState
            message="We could not load your projects. Check your connection and try again."
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : query.data.data.length === 0 ? (
        <Card>
          {hasFilters ? (
            <EmptyState
              icon={<Search className="size-6" />}
              title="No projects match these filters"
              description="Try a different search, or clear the filters to see everything."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<FolderPlus className="size-6" />}
              title="No projects yet"
              description={
                canCreate
                  ? 'Create your first project to start planning phases, tasks and budgets.'
                  : 'Projects you are added to will show up here.'
              }
              action={
                canCreate && (
                  <Button
                    leadingIcon={<Plus className="size-4" />}
                    onClick={() => setCreating(true)}
                  >
                    New project
                  </Button>
                )
              }
            />
          )}
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <ProjectsList projects={query.data.data} wide={wide} stale={query.isPlaceholderData} />
          <Pagination
            page={query.data.page}
            totalPages={query.data.totalPages}
            total={query.data.total}
            itemLabel="projects"
            disabled={query.isPlaceholderData}
            onPageChange={(page) => update({ page })}
          />
        </div>
      )}

      {canCreate && creating && <CreateProjectModal onClose={() => setCreating(false)} />}
    </>
  );
}

function ListSkeleton({ wide }: { wide: boolean }) {
  return (
    <div role="status" aria-label="Loading projects" className="flex flex-col gap-3">
      {Array.from({ length: wide ? 6 : 3 }, (_, index) => (
        <Skeleton key={index} className={wide ? 'h-12 w-full' : 'h-32 w-full'} />
      ))}
    </div>
  );
}
