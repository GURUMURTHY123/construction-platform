import type { MilestoneDto, PhaseDto } from '@site/shared';
import { formatDate } from '@/lib/format';
import { MILESTONE_STATUS_LABELS } from '../status';

interface GanttViewProps {
  phases: PhaseDto[];
  milestonesByPhase: Map<string, MilestoneDto[]>;
}

export interface TimelineRow {
  phase: PhaseDto;
  /** Where the phase bar starts and how wide it is, as percentages of the whole plan. */
  left: number;
  width: number;
  milestones: Array<{ milestone: MilestoneDto; left: number }>;
}

/**
 * Turns phases and milestones into positions on one shared time axis: the earliest phase start is 0%
 * and the latest phase end or milestone due date is 100%. Kept pure so it can be tested on its own.
 */
export function timelineLayout(
  phases: PhaseDto[],
  milestonesByPhase: Map<string, MilestoneDto[]>,
): TimelineRow[] {
  const dated = phases.filter((phase) => phase.startDate && phase.endDate);
  if (dated.length === 0) return [];

  const starts = dated.map((phase) => Date.parse(phase.startDate));
  const ends = dated.flatMap((phase) => [
    Date.parse(phase.endDate),
    ...(milestonesByPhase.get(phase.id) ?? []).map((milestone) => Date.parse(milestone.dueDate)),
  ]);
  const min = Math.min(...starts);
  const max = Math.max(...ends.filter((value) => Number.isFinite(value)));
  // A plan that starts and ends on the same instant still needs a non-zero span to divide by.
  const span = Math.max(1, max - min);
  const percentOf = (time: number) => ((time - min) / span) * 100;

  return dated.map((phase) => {
    const start = Date.parse(phase.startDate);
    const end = Date.parse(phase.endDate);
    return {
      phase,
      left: percentOf(start),
      width: (Math.max(1, end - start) / span) * 100,
      milestones: (milestonesByPhase.get(phase.id) ?? [])
        .filter((milestone) => Number.isFinite(Date.parse(milestone.dueDate)))
        .map((milestone) => ({ milestone, left: percentOf(Date.parse(milestone.dueDate)) })),
    };
  });
}

const milestoneText = (milestone: MilestoneDto) =>
  `${milestone.name}, due ${formatDate(milestone.dueDate)}, ${MILESTONE_STATUS_LABELS[milestone.status]}`;

/** Read-only phase and milestone timeline for the project plan tab. */
export function GanttView({ phases, milestonesByPhase }: GanttViewProps) {
  const rows = timelineLayout(phases, milestonesByPhase);
  if (rows.length === 0) return null;

  return (
    <section
      aria-label="Project timeline"
      className="overflow-x-auto rounded-lg border border-border"
    >
      <ol className="min-w-[560px]">
        {rows.map(({ phase, left, width, milestones }) => (
          <li
            key={phase.id}
            className="grid grid-cols-[160px_1fr] border-b border-border last:border-b-0"
          >
            <div className="border-r border-border px-3 py-3">
              <p className="truncate text-sm font-medium text-ink">{phase.name}</p>
              <p className="text-xs text-ink-muted">
                {formatDate(phase.startDate)}–{formatDate(phase.endDate)}
              </p>
              {/* The bars below are visual only; screen readers get the same facts as text. */}
              {milestones.length > 0 && (
                <ul className="sr-only">
                  {milestones.map(({ milestone }) => (
                    <li key={milestone.id}>{milestoneText(milestone)}</li>
                  ))}
                </ul>
              )}
            </div>
            <div aria-hidden="true" className="relative h-16 bg-surface-sunken">
              <div
                className="absolute top-3 h-3 rounded bg-brand"
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`${phase.name}: ${formatDate(phase.startDate)}–${formatDate(phase.endDate)}`}
              />
              {milestones.map(({ milestone, left: milestoneLeft }) => (
                <span
                  key={milestone.id}
                  className="absolute top-9 size-2.5 -translate-x-1/2 rotate-45 rounded-sm border border-surface bg-warning"
                  style={{ left: `${milestoneLeft}%` }}
                  title={milestoneText(milestone)}
                />
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
