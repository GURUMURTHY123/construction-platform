import type { Env } from '../config/env';
import { buildContainer } from '../container';
import type { Container, ContainerOverrides } from '../container';
import { ensureIndexes } from '../database/indexes';
import { ActorDirectory } from './actor-directory';
import { ORGANIZATION_SEEDS } from './data/organizations';
import { refuseInProduction, resetDatabase } from './reset-database';
import { seedAssignments, seedProgressReports } from './seed-assignments';
import { seedManualExpenses } from './seed-budget';
import { verifySeededData } from './seed-checks';
import { deactivateRetiredContractors, seedContractors } from './seed-contractors';
import type { SeedContext, SeededOrganization } from './seed-context';
import { startOfDay } from './seed-dates';
import { finalizeProjects } from './seed-finalize';
import { seedInvoices } from './seed-invoices';
import { seedMaterialRequests } from './seed-material-requests';
import { seedMaterials } from './seed-materials';
import { seedMilestoneApprovals } from './seed-milestones';
import { markOlderNotificationsRead } from './seed-notifications';
import { seedOrganization, seedSuperAdmin, SUPER_ADMIN_EMAIL } from './seed-organizations';
import { seedProjects } from './seed-projects';
import { SeededRandom } from './seed-random';
import { countDocuments, listDemoLogins } from './seed-summary';
import type { SeedSummary } from './seed-summary';
import { seedTasks } from './seed-tasks';

/** Fixed, so the demo data has the same structure and wording on every run. */
const RANDOM_SEED = 20_261_205;

export interface SeedOptions {
  /** Empty every collection first. Without it the seeder refuses to touch a database that has data. */
  reset: boolean;
}

/**
 * Fills the connected database with a consistent demo dataset: three organizations with people, projects,
 * tasks, materials, contractors, approvals and budgets. Everything is created through the real services
 * and event bus, so audit rows and notifications appear exactly as they would in use.
 */
export async function runSeeder(
  env: Env,
  options: SeedOptions,
  overrides: ContainerOverrides = {},
): Promise<SeedSummary> {
  const startedAt = Date.now();
  refuseInProduction(env);
  const container = buildContainer(env, overrides);

  if (options.reset) await resetDatabase(env);
  else await refuseWhenAlreadySeeded(container);
  await ensureIndexes();

  const baseContext: SeedContext = {
    env,
    container,
    random: new SeededRandom(RANDOM_SEED),
    actors: new ActorDirectory(container.repositories.users, container.services.permissionResolver),
    today: startOfDay(container.clock.now()),
  };
  await seedSuperAdmin(baseContext);

  const organizations: SeededOrganization[] = [];
  for (const [index, seed] of ORGANIZATION_SEEDS.entries()) {
    // Each organization has its own random stream, so changing one never reshuffles another.
    const context = { ...baseContext, random: new SeededRandom(RANDOM_SEED + index) };
    organizations.push(await seedOneOrganization(context, seed, index));
  }

  await markOlderNotificationsRead(baseContext, organizations);
  await verifySeededData(baseContext, organizations);

  return {
    logins: listDemoLogins(env, organizations),
    counts: await countDocuments(),
    elapsedMs: Date.now() - startedAt,
  };
}

/** The order matters: each step needs what the previous ones created. */
async function seedOneOrganization(
  context: SeedContext,
  seed: (typeof ORGANIZATION_SEEDS)[number],
  index: number,
): Promise<SeededOrganization> {
  const organization = await seedOrganization(context, seed);
  await seedContractors(context, organization);
  await seedMaterials(context, organization, index);
  await seedProjects(context, organization);
  await seedAssignments(context, organization);
  await seedTasks(context, organization);
  await seedMilestoneApprovals(context, organization);
  await seedProgressReports(context, organization);
  await seedMaterialRequests(context, organization);
  await seedInvoices(context, organization);
  await seedManualExpenses(context, organization);
  await finalizeProjects(context, organization);
  await deactivateRetiredContractors(context, organization);
  return organization;
}

/** Running twice must never duplicate demo data, so an existing organization (or Super Admin) stops us. */
async function refuseWhenAlreadySeeded(container: Container): Promise<void> {
  const { organizations, users } = container.repositories;
  const existing = await organizations.page({}, { page: 1, limit: 1, sort: {} });
  const superAdmin = await users.findByEmailForAuth(SUPER_ADMIN_EMAIL);
  if (existing.total > 0 || superAdmin) {
    throw new Error(
      'The database already contains data. Run the seeder with --reset to empty it and seed again.',
    );
  }
}
