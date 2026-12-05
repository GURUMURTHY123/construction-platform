import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, MapPin, Pencil } from 'lucide-react';
import {
  Breadcrumbs,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  Tabs,
  type TabItem,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { ApiError } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectRoom, useSocketEvent } from '@/features/realtime/SocketProvider';
import { ActivityFeed } from '@/features/audit/ActivityFeed';
import { ProjectBudgetPanel } from '@/features/budget/ProjectBudgetPanel';
import { ProjectDocuments } from '@/features/documents/ProjectDocuments';
import { ProjectMaterialRequests } from '@/features/inventory/ProjectMaterialRequests';
import { ProjectBoard } from '@/features/tasks/ProjectBoard';
import { EditProjectModal } from './components/EditProjectModal';
import { OverviewTab } from './components/OverviewTab';
import { PlanTab } from './components/PlanTab';
import { ProjectStatusBadge } from './components/StatusBadges';
import { StatusControl } from './components/StatusControl';
import { formatDayRange } from './dates';
import { useProject } from './queries';
import { isClosedStatus } from './status';

const DEFAULT_TAB = 'overview';

export default function ProjectDetailPage() {
  const { projectId = '' } = useParams();
  const projectQuery = useProject(projectId);
  const project = projectQuery.data;
  usePageTitle(project?.name ?? 'Project');

  const queryClient = useQueryClient();
  // Join the project's socket room so edits by teammates show up without a refresh.
  useProjectRoom(projectId);
  const refreshProject = (event: { projectId?: string }) => {
    if (event.projectId !== projectId) return;
    // The detail key is a prefix of the members, phases and milestones keys, so one call
    // refreshes the project and everything shown under it.
    void queryClient.invalidateQueries({ queryKey: qk.projects.detail(projectId) });
  };
  useSocketEvent('project.updated', refreshProject);
  useSocketEvent('milestone.updated', refreshProject);

  if (projectQuery.isPending) return <DetailSkeleton />;

  if (projectQuery.isError || !project) {
    const notFound = projectQuery.error instanceof ApiError && projectQuery.error.status === 404;
    return (
      <Card>
        {notFound ? (
          <EmptyState
            title="Project not found"
            description="It may have been removed, or you may not have access to it."
            action={
              <Link
                to="/projects"
                className="inline-flex min-h-10 items-center gap-2 rounded-control border border-border-strong bg-surface-raised px-4 text-sm font-semibold text-ink shadow-xs hover:bg-surface-sunken"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Back to projects
              </Link>
            }
          />
        ) : (
          <ErrorState
            message="We could not load this project. Check your connection and try again."
            onRetry={() => void projectQuery.refetch()}
          />
        )}
      </Card>
    );
  }

  return <ProjectDetail projectId={projectId} />;
}

/** Split out so everything below can rely on the project having loaded. */
function ProjectDetail({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const projectQuery = useProject(projectId);
  const project = projectQuery.data!;
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState(false);

  const canManage = can('projects', 'FULL');
  const closed = isClosedStatus(project.status);

  // Only offer tabs the user may open. The API still enforces access.
  const tabs = useMemo<TabItem[]>(() => {
    const items: TabItem[] = [
      { id: 'overview', label: 'Overview', content: <OverviewTab project={project} /> },
      { id: 'plan', label: 'Plan', content: <PlanTab project={project} /> },
    ];
    if (can('tasks', 'VIEW')) {
      items.push({ id: 'board', label: 'Board', content: <ProjectBoard projectId={projectId} /> });
    }
    if (can('inventory', 'VIEW')) {
      items.push({
        id: 'materials',
        label: 'Materials',
        content: <ProjectMaterialRequests projectId={projectId} />,
      });
    }
    if (can('documents', 'VIEW')) {
      items.push({
        id: 'documents',
        label: 'Documents',
        content: <ProjectDocuments projectId={projectId} />,
      });
    }
    if (can('budget', 'VIEW')) {
      items.push({
        id: 'budget',
        label: 'Budget',
        content: <ProjectBudgetPanel projectId={projectId} />,
      });
    }
    if (can('audit', 'VIEW')) {
      items.push({
        id: 'activity',
        label: 'Activity',
        content: <ActivityFeed projectId={projectId} />,
      });
    }
    return items;
  }, [can, project, projectId]);

  // A notification link carries ?task=<id> without a tab: open the board so the task is found.
  const requested = searchParams.get('tab') ?? (searchParams.has('task') ? 'board' : DEFAULT_TAB);
  const activeTab = tabs.some((tab) => tab.id === requested) ? requested : DEFAULT_TAB;

  const selectTab = (id: string) =>
    setSearchParams(
      (previous) => {
        // Copy the existing params so ?task=<id> survives a switch to the Board tab.
        const next = new URLSearchParams(previous);
        if (id === DEFAULT_TAB) next.delete('tab');
        else next.set('tab', id);
        return next;
      },
      { replace: true },
    );

  return (
    <>
      <Breadcrumbs items={[{ label: 'Projects', to: '/projects' }, { label: project.name }]} />
      <header className="mt-3 mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs text-ink-muted">{project.code}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{project.name}</h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="size-4 shrink-0" />
              {project.location.address}, {project.location.city}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
              {formatDayRange(project.startDate, project.expectedEndDate)}
            </span>
          </p>
        </div>
        {canManage && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <StatusControl project={project} />
            <Button
              variant="secondary"
              leadingIcon={<Pencil className="size-4" />}
              disabled={closed}
              title={closed ? 'Closed projects cannot be edited' : undefined}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          </div>
        )}
      </header>

      <Tabs label="Project sections" items={tabs} value={activeTab} onChange={selectTab} />

      {editing && (
        <EditProjectModal
          project={project}
          canEditBudget={project.budget !== undefined}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Loading project" className="flex flex-col gap-4">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-8 w-80 max-w-full" />
      <Skeleton className="h-4 w-64 max-w-full" />
      <Skeleton className="mt-4 h-10 w-full" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 lg:col-span-2" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
