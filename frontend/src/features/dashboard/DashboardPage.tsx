import { LockKeyhole } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ROLE_LABELS, type DashboardDto, type RoleKey } from '@site/shared';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Select } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { useDashboard, useProjectOptions } from './api';
import { BudgetVsActualChart } from './components/BudgetVsActualChart';
import { ChartsSkeleton } from './components/ChartsSkeleton';
import { DashboardKpis, DashboardKpisSkeleton } from './components/DashboardKpis';
import { ExpensesByCategoryChart } from './components/ExpensesByCategoryChart';
import { ProgressByProjectChart } from './components/ProgressByProjectChart';
import { TasksByStatusChart } from './components/TasksByStatusChart';
import { useDashboardRefresh } from './realtime';
import { useJoinProjectRooms } from '@/features/realtime/hooks';

/** Greeting copy and the role badge, shared by the real dashboard and the "no access" view. */
function useGreeting() {
  const { user } = useAuth();
  const firstName = user?.name.split(' ')[0] ?? '';
  const roleLabel = user ? (ROLE_LABELS[user.roleKey as RoleKey] ?? user.roleKey) : '';
  return {
    title: `Welcome back, ${firstName}`,
    description: `${formatDate(new Date())} · Here is what is happening across your sites.`,
    roleBadge: roleLabel ? <Badge tone="brand">{roleLabel}</Badge> : null,
  };
}

export default function DashboardPage() {
  usePageTitle('Dashboard');
  const { can } = useAuth();
  // Contractors have no dashboard permission. The sidebar hides the link, but a typed URL still
  // lands here, so say so politely instead of calling an endpoint that would answer 403.
  return can('dashboard', 'VIEW') ? <DashboardView /> : <DashboardUnavailable />;
}

function DashboardUnavailable() {
  const { title, description, roleBadge } = useGreeting();
  return (
    <>
      <PageHeader title={title} description={description} actions={roleBadge} />
      <Card>
        <EmptyState
          icon={<LockKeyhole className="size-6" />}
          title="The dashboard is not available for your role"
          description="Your assigned tasks and projects are in the sidebar. Ask an administrator if you need broader access."
        />
      </Card>
    </>
  );
}

function DashboardView() {
  const { title, description, roleBadge } = useGreeting();
  const [searchParams, setSearchParams] = useSearchParams();
  // The selected project lives in the URL (?project=), so a refresh or a shared link keeps it.
  const projectId = searchParams.get('project') ?? '';

  const projects = useProjectOptions(true);
  const dashboard = useDashboard(projectId, true);

  const projectList = projects.data?.data ?? [];
  useJoinProjectRooms(projectId ? [projectId] : projectList.map((project) => project.id));
  useDashboardRefresh();

  const changeProject = (value: string) =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set('project', value);
      else next.delete('project');
      return next;
    });

  const filter = (
    <div className="w-full sm:w-64">
      <label htmlFor="dashboard-project" className="sr-only">
        Project
      </label>
      <Select
        id="dashboard-project"
        value={projectId}
        onChange={(event) => changeProject(event.target.value)}
      >
        <option value="">All projects</option>
        {/* Keeps the selection visible while the list loads or when the id is not in the list. */}
        {projectId && !projectList.some((project) => project.id === projectId) && (
          <option value={projectId}>Selected project</option>
        )}
        {projectList.map((project) => (
          <option key={project.id} value={project.id}>
            {project.code} · {project.name}
          </option>
        ))}
      </Select>
    </div>
  );

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {roleBadge}
            {filter}
          </>
        }
      />

      {dashboard.data ? (
        <DashboardContent data={dashboard.data} stale={dashboard.isPlaceholderData} />
      ) : dashboard.isError ? (
        <Card>
          <ErrorState
            title="Could not load the dashboard"
            message={
              dashboard.error instanceof ApiError
                ? dashboard.error.message
                : 'Something went wrong while loading your figures.'
            }
            onRetry={() => void dashboard.refetch()}
          />
        </Card>
      ) : (
        <div aria-busy="true" className="space-y-6">
          <p role="status" className="sr-only">
            Loading dashboard
          </p>
          <DashboardKpisSkeleton />
          <ChartsSkeleton />
        </div>
      )}
    </>
  );
}

function DashboardContent({ data, stale }: { data: DashboardDto; stale: boolean }) {
  const { totals, charts } = data;
  // The API sends null totals (and empty money charts) to roles without budget access.
  const showMoney = totals.estimatedBudget !== null;

  return (
    // While a new filter loads, the previous numbers stay visible but dimmed.
    <div aria-busy={stale} className={cn('space-y-6 transition-opacity', stale && 'opacity-60')}>
      <DashboardKpis totals={totals} />
      <div className="grid gap-4 xl:grid-cols-2">
        <TasksByStatusChart rows={charts.tasksByStatus} />
        <ProgressByProjectChart rows={charts.progressByProject} />
        {showMoney && (
          <>
            <BudgetVsActualChart rows={charts.budgetByProject} />
            <ExpensesByCategoryChart rows={charts.expensesByCategory} />
          </>
        )}
      </div>
    </div>
  );
}
