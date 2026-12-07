import type { RoleKey } from '@site/shared';
import type { SeedContext, SeededOrganization } from './seed-context';
import type { OrganizationSeed } from './seed-types';

export const SUPER_ADMIN_EMAIL = 'superadmin@platform.test';

/**
 * The Super Admin belongs to the platform, not to an organization. No service creates platform users
 * (the API only creates organization members), so this uses the repository method made for it.
 */
export async function seedSuperAdmin(context: SeedContext): Promise<void> {
  const { repositories, hasher } = context.container;
  await repositories.users.insertPlatformUser({
    email: SUPER_ADMIN_EMAIL,
    name: 'Platform Super Admin',
    passwordHash: await hasher.hash(context.env.SEED_PASSWORD),
    roleId: null,
    roleKey: 'SUPER_ADMIN',
    contractorId: null,
    isActive: true,
  });
}

/**
 * One organization with its four system roles and administrator (created by the organization service),
 * then its project managers and site engineers (created by the user service), then any custom approval
 * workflows.
 */
export async function seedOrganization(
  context: SeedContext,
  seed: OrganizationSeed,
): Promise<SeededOrganization> {
  const { services, repositories } = context.container;
  const password = context.env.SEED_PASSWORD;

  const { organization } = await services.organizations.create({
    name: seed.name,
    slug: seed.slug,
    industry: seed.industry,
    headquarters: seed.headquarters,
    country: seed.country,
    address: seed.address,
    status: 'ACTIVE',
    adminName: seed.adminName,
    adminEmail: `orgadmin@${seed.slug}.test`,
    adminPassword: password,
  });
  const scope = { organizationId: organization.id };
  const admin = await context.actors.byEmail(`orgadmin@${seed.slug}.test`);

  const createMember = async (roleKey: RoleKey, name: string, email: string) => {
    const role = await repositories.roles.findOne(scope, { key: roleKey });
    if (!role) throw new Error(`Seeder: role ${roleKey} missing in ${seed.slug}`);
    await services.users.create(admin, { name, email, password, roleId: role.id });
    return context.actors.byEmail(email);
  };

  const projectManagers = [
    await createMember('PROJECT_MANAGER', seed.projectManagers[0], `pm@${seed.slug}.test`),
    await createMember('PROJECT_MANAGER', seed.projectManagers[1], `pm2@${seed.slug}.test`),
  ];
  const siteEngineers = [
    await createMember('SITE_ENGINEER', seed.siteEngineers[0], `engineer@${seed.slug}.test`),
    await createMember('SITE_ENGINEER', seed.siteEngineers[1], `engineer2@${seed.slug}.test`),
  ];

  for (const workflow of seed.workflows) {
    await services.approvals.setWorkflow(admin, workflow.type, workflow.stages);
  }

  return {
    seed,
    id: organization.id,
    admin,
    projectManagers,
    siteEngineers,
    contractors: [],
    materials: [],
    projects: [],
  };
}
