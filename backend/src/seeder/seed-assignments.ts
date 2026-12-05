import { PROGRESS_NOTES } from './data/text-pools';
import { addDays, roundTo } from './seed-dates';
import type { SeedContext, SeededOrganization, SeededProject } from './seed-context';

/**
 * Gives every contractor work on one or two projects. Contractor i works on project i mod 4, and the first
 * four contractors also on the next project, so each project has two or three contractors.
 */
export async function seedAssignments(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const { assignments } = context.container.services;
  const projectCount = organization.projects.length;

  for (const [index, contractor] of organization.contractors.entries()) {
    const projectIndexes = [index % projectCount];
    if (index < projectCount) projectIndexes.push((index + 1) % projectCount);

    for (const projectIndex of projectIndexes) {
      const project = organization.projects[projectIndex!]!;
      const totalDays = project.seed.phaseDays.reduce((sum, days) => sum + days, 0);
      const startDate = addDays(context.today, project.seed.startOffsetDays);
      const created = await assignments.create(project.managers[0]!, contractor.id, {
        projectId: project.id,
        scope: `${contractor.seed.trade} works for ${project.seed.name}`,
        agreedCost: roundTo(context.random.int(400_000, 1_500_000), 25_000),
        startDate,
        endDate: addDays(startDate, totalDays),
      });
      project.assignments.push({ id: created.id, contractor, agreedCost: created.agreedCost });
    }
  }
}

/**
 * Progress reports from contractors who have a login (only they can report). The percentages only go up,
 * and how far they get follows how far through its schedule the project is.
 */
export async function seedProgressReports(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  for (const project of organization.projects) {
    if (project.seed.status === 'PLANNING') continue;
    const finalPercent = targetPercent(context, project);

    for (const assignment of project.assignments) {
      if (!assignment.contractor.seed.hasLogin) continue;
      const contractorUser = await context.actors.byEmail(assignment.contractor.email);
      const reports = context.random.int(3, 4);
      let previous = 0;
      for (let step = 1; step <= reports; step++) {
        const percentComplete = Math.max(previous + 1, Math.round((finalPercent * step) / reports));
        await context.container.services.assignments.submitProgress(contractorUser, assignment.id, {
          percentComplete,
          notes: PROGRESS_NOTES[Math.min(step - 1, PROGRESS_NOTES.length - 1)]!,
        });
        previous = percentComplete;
      }
    }
  }
}

/** Completed projects are fully reported; others are a little behind their schedule. */
function targetPercent(context: SeedContext, project: SeededProject): number {
  if (project.seed.status === 'COMPLETED') return 100;
  const totalDays = project.seed.phaseDays.reduce((sum, days) => sum + days, 0);
  const elapsed = Math.min(1, Math.max(0, -project.seed.startOffsetDays / totalDays));
  const behindSchedule = context.random.int(5, 15);
  return Math.min(90, Math.max(10, Math.round(elapsed * 100) - behindSchedule));
}
