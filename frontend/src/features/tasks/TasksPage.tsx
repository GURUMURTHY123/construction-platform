import { FolderKanban } from 'lucide-react';
import { EmptyState, Field, PageHeader, Select, Skeleton, Tabs } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectLookup } from '@/lib/project-lookups';
import { useUrlState } from '@/lib/url-state';
import MyTasksPage from './MyTasksPage';
import { AllProjectsBoard } from './AllProjectsBoard';
import { ClockedInBanner } from './ClockedInBanner';
import { ProjectBoard } from './ProjectBoard';
import { isContractorUser } from './task-utils';

/**
 * The Tasks page. "Board" starts with every project the user can see (the whole organization for an
 * Org Admin), and the picker narrows it to one project, whose board also allows reordering cards.
 * "Assigned to me" is the personal list across all projects.
 */
export default function TasksPage() {
  usePageTitle('Tasks');
  const { user } = useAuth();
  const url = useUrlState();
  const contractor = isContractorUser(user);
  const view = url.get('view') === 'mine' ? 'mine' : 'board';

  const { projects, isPending } = useProjectLookup();
  // "All projects" unless the URL names one the user can see. Every list is already limited by the
  // API to the user's projects (all of them for an Org Admin).
  const project = projects.find((item) => item.id === url.get('project'));

  const board = isPending ? (
    <Skeleton className="h-96" />
  ) : projects.length === 0 ? (
    <EmptyState
      icon={<FolderKanban className="size-6" />}
      title="No projects yet"
      description="Tasks belong to a project. Once you are on a project team, its board appears here."
    />
  ) : (
    <>
      <div className="mb-4 max-w-md">
        <Field label="Project">
          <Select
            value={project?.id ?? ''}
            // A different project starts with a clean board: its own filters and no open task.
            onChange={(event) => url.reset({ project: event.target.value || undefined })}
          >
            <option value="">All projects</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {project ? (
        <ProjectBoard key={project.id} projectId={project.id} />
      ) : (
        <AllProjectsBoard projects={projects} />
      )}
    </>
  );

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          contractor
            ? 'The tasks your company has been given.'
            : 'Plan and move work on the board, or see everything assigned to you.'
        }
      />
      <ClockedInBanner
        // Show that task's own project board, with the task open.
        onOpenTask={(taskId, projectId) => url.reset({ project: projectId, task: taskId })}
      />
      <Tabs
        label="Task views"
        value={view}
        // Switching views keeps the chosen project but drops the other view's filters.
        onChange={(id) =>
          url.reset({ view: id === 'mine' ? 'mine' : undefined, project: project?.id })
        }
        items={[
          { id: 'board', label: 'Board', content: board },
          {
            id: 'mine',
            label: contractor ? 'All my tasks' : 'Assigned to me',
            content: <MyTasksPage embedded />,
          },
        ]}
      />
    </>
  );
}
