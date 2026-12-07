import { phoneNumber } from './seed-phone';
import type { SeedContext, SeededOrganization } from './seed-context';

/**
 * Creates the organization's contractors through the contractor service. The first two get logins
 * (`contractor@<slug>.test`, `contractor2@<slug>.test`); the others exist only as profiles.
 */
export async function seedContractors(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const { contractors } = context.container.services;
  const loginEmails = [
    `contractor@${organization.seed.slug}.test`,
    `contractor2@${organization.seed.slug}.test`,
  ];

  for (const [index, seed] of organization.seed.contractors.entries()) {
    const email = seed.hasLogin ? loginEmails[index]! : seed.email!;
    const { contractor: created } = await contractors.create(organization.admin, {
      name: seed.name,
      company: seed.company,
      trade: seed.trade,
      email,
      phone: phoneNumber(index),
      ...(seed.hasLogin ? { loginPassword: context.env.SEED_PASSWORD } : {}),
    });
    organization.contractors.push({ id: created.id, seed, email, version: created.version });
  }
}

/**
 * Switches off the contractors marked inactive. This happens after assignments exist because the
 * service refuses to give an inactive contractor new work.
 */
export async function deactivateRetiredContractors(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const retired = organization.contractors.filter((contractor) => contractor.seed.inactive);
  for (const contractor of retired) {
    await context.container.services.contractors.update(organization.admin, contractor.id, {
      version: contractor.version,
      status: 'INACTIVE',
    });
  }
}
