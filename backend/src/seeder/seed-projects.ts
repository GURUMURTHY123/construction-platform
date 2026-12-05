import { PLAN_TEMPLATES } from './data/plan-templates';
import { addDays } from './seed-dates';
import type {
  PhaseState,
  SeedContext,
  SeededMilestone,
  SeededOrganization,
  SeededPhase,
  SeededProject,
} from './seed-context';
import type { ProjectSeed } from './seed-types';

/**
 * Creates the organization's projects through the project and plan services: the team, then phases and
 * milestones laid out one after another from the project's start date, then PLANNING -> ACTIVE for every
 * project that has begun. Projects that end up ON_HOLD or COMPLETED are moved there at the very end
 * (see seed-finalize.ts), because a closed project refuses new tasks, requests and plan changes.
 */
export async function seedProjects(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  for (const seed of organization.seed.projects) {
    organization.projects.push(await seedProject(context, organization, seed));
  }
}

async function seedProject(
  context: SeedContext,
  organization: SeededOrganization,
  seed: ProjectSeed,
): Promise<SeededProject> {
  const { projects, plan } = context.container.services;
  const managers = seed.managers.map((index) => organization.projectManagers[index]!);
  const engineers = seed.engineers.map((index) => organization.siteEngineers[index]!);
  const startDate = addDays(context.today, seed.startOffsetDays);
  const totalDays = seed.phaseDays.reduce((sum, days) => sum + days, 0);

  const created = await projects.create(managers[0]!, {
    name: seed.name,
    description: seed.description,
    location: { address: seed.address, city: seed.city },
    budget: seed.budget,
    startDate,
    expectedEndDate: addDays(startDate, totalDays),
    team: [
      ...managers.map((user) => ({ userId: user.id, projectRole: 'MANAGER' as const })),
      ...engineers.map((user) => ({ userId: user.id, projectRole: 'ENGINEER' as const })),
    ],
  });

  const templates = PLAN_TEMPLATES[seed.kind];
  if (templates.length !== seed.phaseDays.length) {
    throw new Error(`Seeder: ${seed.name} needs ${templates.length} phase lengths`);
  }

  const phases: SeededPhase[] = [];
  let startDay = seed.startOffsetDays;
  for (const [phaseIndex, template] of templates.entries()) {
    const days = seed.phaseDays[phaseIndex]!;
    const endDay = startDay + days;
    const state = phaseState(seed, startDay, endDay);

    const phase = await plan.createPhase(managers[0]!, created.id, {
      name: template.name,
      startDate: addDays(context.today, startDay),
      endDate: addDays(context.today, endDay),
    });

    const milestones: SeededMilestone[] = [];
    for (const [milestoneIndex, name] of template.milestones.entries()) {
      // Milestones are spread evenly through the phase; the last one is due on its final day.
      const dueDay =
        startDay + Math.round(((milestoneIndex + 1) / template.milestones.length) * days);
      const milestone = await plan.createMilestone(managers[0]!, created.id, {
        phaseId: phase.id,
        name,
        dueDate: addDays(context.today, dueDay),
      });
      milestones.push({
        id: milestone.id,
        name,
        dueDay,
        outcome: milestoneOutcome(seed, state, milestoneIndex),
        taskIds: [],
      });
    }
    phases.push({ id: phase.id, template, startDay, endDay, state, milestones });
    startDay = endDay;
  }

  let version = created.version;
  if (seed.status !== 'PLANNING') {
    version = (await projects.update(managers[0]!, created.id, { version, status: 'ACTIVE' }))
      .version;
  }

  return {
    seed,
    id: created.id,
    code: created.code,
    version,
    phases,
    managers,
    engineers,
    assignments: [],
  };
}

/** A phase is done once its window has passed, active while today is inside it, upcoming otherwise. */
function phaseState(seed: ProjectSeed, startDay: number, endDay: number): PhaseState {
  if (seed.status === 'COMPLETED' || endDay < 0) return 'DONE';
  if (startDay <= 0) return 'ACTIVE';
  return 'UPCOMING';
}

function milestoneOutcome(seed: ProjectSeed, state: PhaseState, milestoneIndex: number) {
  if (state === 'DONE') return 'COMPLETED' as const;
  if (state === 'ACTIVE' && milestoneIndex === 0) return seed.firstMilestoneOutcome;
  return 'PENDING' as const;
}
