import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { HardHat } from 'lucide-react';
import type { AssignmentDto, Page } from '@site/shared';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  ErrorState,
  ProgressBar,
  Skeleton,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useInvalidateOnEvents } from '@/features/realtime/hooks';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * The outside contractors working on this project, read-only, next to the team. Contractors are not
 * team members: they join a project through an assignment (Contractors → Assign to project), which
 * carries their scope, agreed cost, progress and invoices. Cancelled assignments are left out.
 */
export function ProjectContractorsCard({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  // Under `contractors`, so assigning or updating a contractor anywhere refreshes this card too.
  const queryKey = [...qk.contractors.all, 'assignments', 'project', projectId] as const;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      api.get<Page<AssignmentDto>>('/assignments', {
        query: { projectId, limit: 100 },
        signal,
      }),
    select: (page) => page.data.filter((assignment) => assignment.status !== 'CANCELLED'),
  });
  useInvalidateOnEvents(['contractor.assigned', 'progress.submitted'], [queryKey]);

  const assignments = query.data ?? [];
  return (
    <Card>
      <CardHeader
        title="Contractors"
        description={
          query.data ? `${assignments.length} assigned to this project` : 'Outside crews'
        }
        actions={
          can('contractors', 'EDIT') && (
            <Link
              to="/contractors"
              className="text-sm font-medium text-brand-strong hover:underline"
            >
              Assign
            </Link>
          )
        }
      />
      {query.isPending ? (
        <div className="space-y-3 p-5" role="status" aria-label="Loading contractors">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load the contractors"
          message="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      ) : assignments.length === 0 ? (
        <p className="flex items-start gap-2 px-5 py-4 text-sm text-ink-muted">
          <HardHat className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          No contractors yet. Assign one from Contractors → a contractor → Assign to project.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {assignments.map((assignment) => (
            <li key={assignment.id} className="flex items-center gap-3 px-5 py-3">
              <Avatar name={assignment.contractorName} />
              <div className="min-w-0 flex-1">
                <Link
                  to={`/contractors/${assignment.contractorId}`}
                  className="block truncate text-sm font-medium text-ink hover:underline"
                >
                  {assignment.contractorName}
                </Link>
                <p className="truncate text-xs text-ink-muted">{assignment.scope}</p>
                <ProgressBar
                  className="mt-1.5"
                  value={assignment.percentComplete}
                  label={`${assignment.contractorName} progress`}
                  showValue
                />
              </div>
              {assignment.status !== 'ACTIVE' && (
                <Badge tone={assignment.status === 'COMPLETED' ? 'success' : 'neutral'}>
                  {assignment.status === 'COMPLETED' ? 'Completed' : assignment.status}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
