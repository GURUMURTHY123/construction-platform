import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ListPlus, Plus } from 'lucide-react';
import type { MilestoneDto, PhaseDto, ProjectDto } from '@site/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Skeleton,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/features/auth/auth-context';
import { describeError } from '../errors';
import { projectKeys } from '../keys';
import { useMilestones, usePhases } from '../queries';
import { isClosedStatus } from '../status';
import { useProjectCache } from '../use-project-cache';
import { MilestoneFormModal } from './MilestoneFormModal';
import { PhaseCard } from './PhaseCard';
import { PhaseFormModal } from './PhaseFormModal';
import { GanttView } from './GanttView';

type PhaseDialog = { phase?: PhaseDto } | null;
type MilestoneDialog = { milestone?: MilestoneDto; phaseId?: string } | null;
type DeleteTarget =
  { kind: 'phase'; phase: PhaseDto } | { kind: 'milestone'; milestone: MilestoneDto };

export function PlanTab({ project }: { project: ProjectDto }) {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { invalidatePlan } = useProjectCache(project.id);
  const phasesQuery = usePhases(project.id);
  const milestonesQuery = useMilestones(project.id);

  const [phaseDialog, setPhaseDialog] = useState<PhaseDialog>(null);
  const [milestoneDialog, setMilestoneDialog] = useState<MilestoneDialog>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);

  // Closed projects reject plan changes on the server, so the controls are not offered at all.
  const open = !isClosedStatus(project.status);
  const canEdit = can('projects', 'FULL') && open;
  const canRequestCompletion = can('tasks', 'EDIT') && open;

  const phases = useMemo(
    () => [...(phasesQuery.data ?? [])].sort((a, b) => a.order - b.order),
    [phasesQuery.data],
  );
  const milestonesByPhase = useMemo(() => {
    const groups = new Map<string, MilestoneDto[]>();
    for (const milestone of milestonesQuery.data ?? []) {
      groups.set(milestone.phaseId, [...(groups.get(milestone.phaseId) ?? []), milestone]);
    }
    return groups;
  }, [milestonesQuery.data]);

  const requestCompletion = useMutation({
    mutationFn: (milestone: MilestoneDto) =>
      api.post<MilestoneDto>(`/milestones/${milestone.id}/request-completion`),
    onSuccess: (updated) => {
      // Show the new status straight away, then let the refetch confirm it.
      queryClient.setQueryData<MilestoneDto[]>(projectKeys.milestones(project.id), (list) =>
        list?.map((m) => (m.id === updated.id ? updated : m)),
      );
      void invalidatePlan();
      toast.success('Sent for approval', 'A manager will review this milestone.');
    },
    onError: (error) => {
      void invalidatePlan();
      toast.error(
        'Could not request completion',
        describeError(error, {
          NOT_FOUND: 'This milestone no longer exists. Refresh the page.',
        }),
      );
    },
  });

  const remove = useMutation({
    mutationFn: (target: DeleteTarget) =>
      target.kind === 'phase'
        ? api.delete<void>(`/phases/${target.phase.id}`)
        : api.delete<void>(`/milestones/${target.milestone.id}`),
    onSuccess: async (_data, target) => {
      await invalidatePlan();
      toast.success(target.kind === 'phase' ? 'Phase deleted' : 'Milestone deleted');
      setDeleting(null);
    },
    onError: (error, target) => {
      toast.error(
        target.kind === 'phase' ? 'Could not delete the phase' : 'Could not delete the milestone',
        describeError(error),
      );
      setDeleting(null);
    },
  });

  if (phasesQuery.isPending || milestonesQuery.isPending) {
    return (
      <div role="status" aria-label="Loading plan" className="flex flex-col gap-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-44 w-full" />
        ))}
      </div>
    );
  }

  if (phasesQuery.isError || milestonesQuery.isError) {
    return (
      <Card>
        <ErrorState
          title="Could not load the plan"
          message="Check your connection and try again."
          onRetry={() => {
            void phasesQuery.refetch();
            void milestonesQuery.refetch();
          }}
        />
      </Card>
    );
  }

  const totalMilestones = milestonesQuery.data.length;
  const doneMilestones = milestonesQuery.data.filter((m) => m.status === 'COMPLETED').length;

  const deleteLabel =
    deleting?.kind === 'phase'
      ? `Delete phase "${deleting.phase.name}"?`
      : deleting
        ? `Delete milestone "${deleting.milestone.name}"?`
        : '';

  return (
    <div className="flex flex-col gap-4">
      {phases.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListPlus className="size-6" />}
            title="No plan yet"
            description={
              canEdit
                ? 'Break the project into phases, then add milestones with due dates to each one.'
                : 'Phases and milestones appear here once a manager adds them.'
            }
            action={
              canEdit && (
                <Button
                  leadingIcon={<Plus className="size-4" />}
                  onClick={() => setPhaseDialog({})}
                >
                  Add the first phase
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              {phases.length} {phases.length === 1 ? 'phase' : 'phases'}
              <span aria-hidden="true"> · </span>
              {doneMilestones} of {totalMilestones} milestones completed
            </p>
            {canEdit && (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Plus className="size-4" />}
                onClick={() => setPhaseDialog({})}
              >
                Add phase
              </Button>
            )}
          </div>
          <GanttView phases={phases} milestonesByPhase={milestonesByPhase} />
          <ol className="flex flex-col gap-4">
            {phases.map((phase, index) => (
              <li key={phase.id}>
                <PhaseCard
                  phase={phase}
                  position={index + 1}
                  milestones={milestonesByPhase.get(phase.id) ?? []}
                  canEdit={canEdit}
                  canRequestCompletion={canRequestCompletion}
                  requestingId={requestCompletion.isPending ? requestCompletion.variables.id : null}
                  onEditPhase={() => setPhaseDialog({ phase })}
                  onDeletePhase={() => setDeleting({ kind: 'phase', phase })}
                  onAddMilestone={() => setMilestoneDialog({ phaseId: phase.id })}
                  onEditMilestone={(milestone) => setMilestoneDialog({ milestone })}
                  onDeleteMilestone={(milestone) => setDeleting({ kind: 'milestone', milestone })}
                  onRequestCompletion={(milestone) => requestCompletion.mutate(milestone)}
                />
              </li>
            ))}
          </ol>
        </>
      )}
      {!open && phases.length > 0 && (
        <p className="text-sm text-ink-muted">This project is closed, so its plan is read-only.</p>
      )}

      {phaseDialog && (
        <PhaseFormModal
          project={project}
          phase={phaseDialog.phase}
          onClose={() => setPhaseDialog(null)}
        />
      )}
      {milestoneDialog && (
        <MilestoneFormModal
          project={project}
          phases={phases}
          milestone={milestoneDialog.milestone}
          defaultPhaseId={milestoneDialog.phaseId}
          onClose={() => setMilestoneDialog(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={deleteLabel}
        description={
          deleting?.kind === 'phase'
            ? 'A phase can only be deleted once it has no milestones. This cannot be undone.'
            : 'This cannot be undone.'
        }
        confirmLabel="Delete"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
