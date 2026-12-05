import type { SeedContext, SeededOrganization } from './seed-context';

/**
 * The last step for each organization's projects: completed projects close their contractor work and
 * move to COMPLETED (the service checks every milestone is done), and projects on hold are paused.
 * This runs last because closed projects refuse tasks, requests, plan changes and new work.
 */
export async function finalizeProjects(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const { assignments, projects } = context.container.services;

  for (const project of organization.projects) {
    const manager = project.managers[0]!;
    if (project.seed.status === 'COMPLETED') {
      for (const assignment of project.assignments) {
        await assignments.update(manager, assignment.id, { status: 'COMPLETED' });
      }
      await projects.update(manager, project.id, { version: project.version, status: 'COMPLETED' });
    } else if (project.seed.status === 'ON_HOLD') {
      await projects.update(manager, project.id, { version: project.version, status: 'ON_HOLD' });
    }
  }
}
