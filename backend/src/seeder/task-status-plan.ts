import type { TaskStatus } from '@site/shared';
import type { SeededMilestone, SeededPhase } from './seed-context';

/** Share of the work that should be finished by now that actually is. */
const RUNNING_LATE = 0.75;

/**
 * Which status each task of a phase should end up in, before dependencies are considered:
 *  - a finished phase has only DONE tasks, an upcoming one only TODO tasks;
 *  - in the current phase the earliest tasks are DONE (a bit fewer than the elapsed time suggests, because
 *    real sites run late, which is what makes some open tasks overdue), then one task in REVIEW, two
 *    IN_PROGRESS, and the rest TODO;
 *  - tasks of a milestone that was already sent for sign-off must be DONE, whatever the schedule says.
 */
export function planPhaseStatuses(
  phase: SeededPhase,
  milestoneOfTask: Array<SeededMilestone | null>,
): TaskStatus[] {
  const count = milestoneOfTask.length;
  if (phase.state === 'DONE') return milestoneOfTask.map(() => 'DONE');
  if (phase.state === 'UPCOMING') return milestoneOfTask.map(() => 'TODO');

  const mustBeDone = milestoneOfTask.map(
    (milestone) => milestone !== null && milestone.outcome !== 'PENDING',
  );
  const lastRequired = mustBeDone.lastIndexOf(true);
  const elapsed = Math.min(1, Math.max(0, -phase.startDay / (phase.endDay - phase.startDay)));
  const doneCount = Math.max(
    Math.min(Math.round(count * elapsed * RUNNING_LATE), count - 1),
    lastRequired + 1,
  );

  return milestoneOfTask.map((_milestone, index) => {
    if (mustBeDone[index] || index < doneCount) return 'DONE';
    if (index === doneCount) return 'REVIEW';
    if (index <= doneCount + 2) return 'IN_PROGRESS';
    return 'TODO';
  });
}
