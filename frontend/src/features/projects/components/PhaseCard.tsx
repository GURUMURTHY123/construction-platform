import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { MilestoneDto, PhaseDto } from '@site/shared';
import { Button, Card, IconButton, ProgressBar } from '@/components/ui';
import { plural } from '@/lib/format';
import { formatDayRange } from '../dates';
import { MilestoneRow } from './MilestoneRow';

interface PhaseCardProps {
  phase: PhaseDto;
  /** 1-based position on the timeline, shown in the marker. */
  position: number;
  milestones: MilestoneDto[];
  canEdit: boolean;
  canRequestCompletion: boolean;
  requestingId: string | null;
  onEditPhase: () => void;
  onDeletePhase: () => void;
  onAddMilestone: () => void;
  onEditMilestone: (milestone: MilestoneDto) => void;
  onDeleteMilestone: (milestone: MilestoneDto) => void;
  onRequestCompletion: (milestone: MilestoneDto) => void;
}

export function PhaseCard({
  phase,
  position,
  milestones,
  canEdit,
  canRequestCompletion,
  requestingId,
  onEditPhase,
  onDeletePhase,
  onAddMilestone,
  onEditMilestone,
  onDeleteMilestone,
  onRequestCompletion,
}: PhaseCardProps) {
  const done = milestones.filter((m) => m.status === 'COMPLETED').length;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b px-4 py-4 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-strong"
            >
              {position}
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-ink">{phase.name}</h3>
              <p className="text-sm text-ink-muted">
                {formatDayRange(phase.startDate, phase.endDate)}
                <span aria-hidden="true"> · </span>
                {plural(milestones.length, 'milestone')}
              </p>
            </div>
          </div>
          {canEdit && (
            <div className="flex shrink-0 items-center">
              <IconButton
                aria-label={`Edit phase ${phase.name}`}
                icon={<Pencil className="size-4" />}
                onClick={onEditPhase}
              />
              <IconButton
                aria-label={`Delete phase ${phase.name}`}
                icon={<Trash2 className="size-4" />}
                onClick={onDeletePhase}
              />
            </div>
          )}
        </div>
        {milestones.length > 0 && (
          <div>
            <ProgressBar
              label={`${phase.name} progress`}
              value={done}
              max={milestones.length}
              tone="success"
            />
            <p className="mt-1 text-xs text-ink-muted">
              {done} of {milestones.length} completed
            </p>
          </div>
        )}
      </div>

      {milestones.length === 0 ? (
        <p className="px-5 py-4 text-sm text-ink-muted">No milestones in this phase yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {milestones.map((milestone) => (
            <MilestoneRow
              key={milestone.id}
              milestone={milestone}
              canEdit={canEdit}
              canRequestCompletion={canRequestCompletion}
              requesting={requestingId === milestone.id}
              onEdit={() => onEditMilestone(milestone)}
              onDelete={() => onDeleteMilestone(milestone)}
              onRequestCompletion={() => onRequestCompletion(milestone)}
            />
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="border-t bg-surface-sunken/50 px-4 py-2 sm:px-5">
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Plus className="size-4" />}
            aria-label={`Add milestone to ${phase.name}`}
            onClick={onAddMilestone}
          >
            Add milestone
          </Button>
        </div>
      )}
    </Card>
  );
}
