import { Ban, Check, X } from 'lucide-react';
import type { ApprovalStage, ApprovalStatus } from '@site/shared';
import { cn } from '@/lib/cn';
import { useRoleLabeler } from '../queries';

type StepState = 'done' | 'current' | 'rejected' | 'cancelled' | 'upcoming';

/** Where each stage stands, derived from the approval's status and the stage it is waiting on. */
function stateOf(index: number, currentStage: number, status: ApprovalStatus): StepState {
  if (status === 'APPROVED') return 'done';
  if (index < currentStage) return 'done';
  if (index > currentStage) return 'upcoming';
  if (status === 'REJECTED') return 'rejected';
  if (status === 'CANCELLED') return 'cancelled';
  return 'current';
}

const STATE_TEXT: Record<StepState, string> = {
  done: 'Completed',
  current: 'Waiting for a decision',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  upcoming: 'Not reached yet',
};

const MARKER: Record<StepState, string> = {
  done: 'bg-success text-on-solid',
  current: 'bg-brand text-brand-ink ring-4 ring-brand-soft',
  rejected: 'bg-danger text-on-solid ring-4 ring-danger-soft',
  cancelled: 'bg-surface-sunken text-ink-muted ring-1 ring-border-strong',
  upcoming: 'bg-surface-raised text-ink-muted ring-1 ring-border-strong',
};

interface StageStepperProps {
  stages: ApprovalStage[];
  currentStage: number;
  status: ApprovalStatus;
}

/**
 * The route an approval takes: one step per stage with the roles that may decide it. Vertical on
 * phones, horizontal from the `sm` breakpoint up.
 */
export function StageStepper({ stages, currentStage, status }: StageStepperProps) {
  const roleLabel = useRoleLabeler();
  return (
    <ol aria-label="Approval stages" className="flex flex-col sm:flex-row">
      {stages.map((stage, index) => {
        const state = stateOf(index, currentStage, status);
        const isLast = index === stages.length - 1;
        return (
          <li
            key={`${index}-${stage.label}`}
            aria-current={state === 'current' ? 'step' : undefined}
            className={cn(
              'relative flex gap-3 sm:flex-1 sm:flex-col sm:gap-2',
              !isLast && 'pb-5 sm:pb-0',
            )}
          >
            {/* Connector to the next step: vertical line on phones, horizontal line from sm up. */}
            {!isLast && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-8 bottom-1 left-3.5 w-0.5 -translate-x-1/2 rounded-full sm:top-3.5 sm:right-2 sm:bottom-auto sm:left-10 sm:h-0.5 sm:w-auto sm:translate-x-0',
                  state === 'done' ? 'bg-success' : 'bg-border',
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                MARKER[state],
              )}
            >
              {state === 'done' ? (
                <Check className="size-4" />
              ) : state === 'rejected' ? (
                <X className="size-4" />
              ) : state === 'cancelled' ? (
                <Ban className="size-3.5" />
              ) : (
                index + 1
              )}
            </span>
            <div className="min-w-0 sm:pr-3">
              <p
                className={cn(
                  'text-sm font-medium',
                  state === 'upcoming' || state === 'cancelled' ? 'text-ink-muted' : 'text-ink',
                  state === 'rejected' && 'text-danger-ink',
                )}
              >
                {stage.label}
              </p>
              <p className="text-xs text-ink-muted">
                {stage.approverRoles.map((role) => roleLabel(role)).join(', ')}
              </p>
              <span className="sr-only">{STATE_TEXT[state]}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
