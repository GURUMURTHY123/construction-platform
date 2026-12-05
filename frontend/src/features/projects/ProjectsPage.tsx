import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FolderPlus, Plus, Search, X } from 'lucide-react';
import { PROJECT_STATUSES } from '@site/shared';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { useMediaQuery } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { CreateProjectModal } from './components/CreateProjectModal';
import { DebouncedInput } from './components/DebouncedInput';
import { ProjectsList } from './components/ProjectsList';
import { useProjectList } from './queries';
import { PROJECT_STATUS_LABELS } from './status';
import {
  PAGE_SIZE,
  SORT_FIELDS,
  sortParam,
  useProjectListParams,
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
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field label="Search">
            <DebouncedInput
              type="search"
              placeholder="Name, description or city"
              value={params.q}
              onCommit={(q) => update({ q }, { replace: true })}
              leading={<Search className="size-4" />}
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
          <Field label="City" hint="Exact match">
            <DebouncedInput
              placeholder="e.g. Pune"
              value={params.city}
              onCommit={(city) => update({ city }, { replace: true })}
            />
          </Field>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
            <Field label="Sort by" className="min-w-0 flex-1">
              <Select
                value={params.sortField}
                onChange={(event) => update({ sortField: event.target.value as SortField })}
              >
                {SORT_FIELDS.map((field) => (
                  <option key={field.value} value={field.value}>
                    {field.label}
                  </option>
                ))}
              </Select>
            </Field>
            <IconButton
              variant="secondary"
              className="mb-px size-10"
              aria-label={`Sorted ${params.sortDirection === 'asc' ? 'ascending' : 'descending'}. Switch to ${params.sortDirection === 'asc' ? 'descending' : 'ascending'}`}
              icon={
                params.sortDirection === 'asc' ? (
                  <ArrowUp className="size-4" />
                ) : (
                  <ArrowDown className="size-4" />
                )
              }
              onClick={() =>
                update({ sortDirection: params.sortDirection === 'asc' ? 'desc' : 'asc' })
              }
            />
          </div>
          {hasFilters && (
            <div className="sm:col-span-2 lg:col-span-4">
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
