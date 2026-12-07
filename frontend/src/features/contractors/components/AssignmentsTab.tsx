import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, CircleCheck, Pencil, Plus, Ban } from 'lucide-react';
import type { AssignmentDto, AssignmentStatus, ContractorDto } from '@site/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
  useToast,
} from '@/components/ui';
import { formatCurrency, formatDate } from '@/lib/format';
import { useContractorAssignments, useUpdateAssignment } from '../api';
import { useProjectLookup } from '@/lib/project-lookups';
import { apiErrorMessage } from '@/lib/api-errors';
import { AssignmentFormModal } from './AssignmentFormModal';
import { EditCostModal } from './EditCostModal';
import { AssignmentStatusBadge } from './StatusBadges';

interface AssignmentsTabProps {
  contractor: ContractorDto;
  /** True for staff with EDIT on contractors; contractors themselves only look. */
  canManage: boolean;
}

type CloseAction = {
  assignment: AssignmentDto;
  status: Extract<AssignmentStatus, 'COMPLETED' | 'CANCELLED'>;
};

/** Work this contractor has been given: cost against what is invoiced, and how far along it is. */
export function AssignmentsTab({ contractor, canManage }: AssignmentsTabProps) {
  const toast = useToast();
  const query = useContractorAssignments(contractor.id);
  const { byId } = useProjectLookup();
  const update = useUpdateAssignment();
  const [assigning, setAssigning] = useState(false);
  const [editing, setEditing] = useState<AssignmentDto | null>(null);
  const [closing, setClosing] = useState<CloseAction | null>(null);

  const assignButton = (
    <Button leadingIcon={<Plus className="size-4" />} onClick={() => setAssigning(true)}>
      Assign to project
    </Button>
  );

  const confirmClose = () => {
    if (!closing) return;
    const { assignment, status } = closing;
    update.mutate(
      { id: assignment.id, status },
      {
        onSuccess: () => {
          toast.success(status === 'COMPLETED' ? 'Assignment completed' : 'Assignment cancelled');
          setClosing(null);
        },
        onError: (error) => {
          toast.error(
            'Could not update the assignment',
            apiErrorMessage(error, {
              ASSIGNMENT_CLOSED: 'This assignment was already closed.',
            }),
          );
          setClosing(null);
        },
      },
    );
  };

  let body;
  if (query.isLoading) {
    body = (
      <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
        <p role="status" className="sr-only">
          Loading assignments
        </p>
        {[0, 1].map((i) => (
          <Card key={i} className="space-y-4 p-5">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-2 w-full" />
          </Card>
        ))}
      </div>
    );
  } else if (query.isError || !query.data) {
    body = (
      <Card>
        <ErrorState
          title="Could not load assignments"
          message="Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </Card>
    );
  } else if (query.data.data.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={<Briefcase className="size-6" />}
          title="No assignments yet"
          description={
            canManage
              ? 'Assign this contractor to a project to start tracking cost, progress and invoices.'
              : 'Work assigned to this contractor will appear here.'
          }
          action={canManage && contractor.status === 'ACTIVE' ? assignButton : undefined}
        />
      </Card>
    );
  } else {
    body = (
      <ul className="grid gap-4 lg:grid-cols-2">
        {query.data.data.map((assignment) => {
          const project = byId.get(assignment.projectId);
          const active = assignment.status === 'ACTIVE';
          return (
            <li key={assignment.id}>
              <Card className="flex h-full flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/projects/${assignment.projectId}`}
                      className="font-semibold text-ink hover:text-brand-strong hover:underline"
                    >
                      {project ? `${project.code} · ${project.name}` : 'Project'}
                    </Link>
                    <p className="mt-1 text-sm text-ink-muted">{assignment.scope}</p>
                  </div>
                  <AssignmentStatusBadge status={assignment.status} />
                </div>

                <dl className="grid grid-cols-3 gap-3 text-sm">
                  <Stat label="Agreed cost" value={formatCurrency(assignment.agreedCost)} />
                  <Stat label="Invoiced" value={formatCurrency(assignment.invoicedAmount)} />
                  <Stat label="Remaining" value={formatCurrency(assignment.remainingCost)} strong />
                </dl>

                <div className="space-y-3">
                  <div>
                    <p className="mb-1 text-xs font-medium text-ink-muted">
                      Invoiced of agreed cost
                    </p>
                    <ProgressBar
                      label={`Invoiced of agreed cost for ${assignment.scope}`}
                      value={assignment.invoicedAmount}
                      max={assignment.agreedCost}
                      tone="info"
                      showValue
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium text-ink-muted">Work complete</p>
                    <ProgressBar
                      label={`Work complete for ${assignment.scope}`}
                      value={assignment.percentComplete}
                      tone="success"
                      showValue
                    />
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <p className="text-xs text-ink-muted">
                    {assignment.startDate || assignment.endDate
                      ? `${formatDate(assignment.startDate)} to ${formatDate(assignment.endDate)}`
                      : 'No dates set'}
                  </p>
                  {canManage && active && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        leadingIcon={<Pencil className="size-4" />}
                        onClick={() => setEditing(assignment)}
                        aria-label={`Edit agreed cost for ${assignment.scope}`}
                      >
                        Edit cost
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leadingIcon={<CircleCheck className="size-4" />}
                        onClick={() => setClosing({ assignment, status: 'COMPLETED' })}
                        aria-label={`Complete ${assignment.scope}`}
                      >
                        Complete
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        leadingIcon={<Ban className="size-4" />}
                        onClick={() => setClosing({ assignment, status: 'CANCELLED' })}
                        aria-label={`Cancel ${assignment.scope}`}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-4">
      {canManage && query.data && query.data.data.length > 0 && (
        <div className="flex justify-end">
          {contractor.status === 'ACTIVE' ? assignButton : null}
        </div>
      )}
      {body}

      {assigning && (
        <AssignmentFormModal contractor={contractor} onClose={() => setAssigning(false)} />
      )}
      {editing && <EditCostModal assignment={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={closing !== null}
        title={
          closing?.status === 'COMPLETED' ? 'Complete this assignment?' : 'Cancel this assignment?'
        }
        tone={closing?.status === 'COMPLETED' ? 'primary' : 'danger'}
        confirmLabel={closing?.status === 'COMPLETED' ? 'Mark as complete' : 'Cancel assignment'}
        cancelLabel="Keep it open"
        loading={update.isPending}
        onConfirm={confirmClose}
        onCancel={() => setClosing(null)}
        description={
          closing?.status === 'COMPLETED'
            ? 'The work is marked 100% complete and closed. No more progress or invoices can be added to it.'
            : 'The assignment is closed without being finished. No more progress or invoices can be added; invoices already raised are kept.'
        }
      />
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className={strong ? 'font-semibold text-ink tabular-nums' : 'text-ink tabular-nums'}>
        {value}
      </dd>
    </div>
  );
}
