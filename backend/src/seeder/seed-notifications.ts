import type { AuthUser } from '../common/context';
import type { SeedContext, SeededOrganization } from './seed-context';

/**
 * Notifications were created by the real event rules while the data was seeded. To make the inbox look
 * lived-in, each person has read their older notifications and keeps the newest ones unread.
 */
export async function markOlderNotificationsRead(
  context: SeedContext,
  organizations: SeededOrganization[],
): Promise<void> {
  const { notifications } = context.container.services;
  const { notifications: repository } = context.container.repositories;

  for (const organization of organizations) {
    const recipients: AuthUser[] = [
      organization.admin,
      ...organization.projectManagers,
      ...organization.siteEngineers,
      ...(await contractorLogins(context, organization)),
    ];
    for (const user of recipients) {
      const newestFirst = await repository.pageForUser(
        { organizationId: organization.id },
        user.id,
        {},
        { page: 1, limit: 200, sort: { createdAt: -1 } },
      );
      const olderRows = newestFirst.data.slice(Math.ceil(newestFirst.data.length * 0.6));
      for (const row of olderRows) await notifications.markRead(user, row.id);
    }
  }
}

async function contractorLogins(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<AuthUser[]> {
  const logins = organization.contractors.filter((contractor) => contractor.seed.hasLogin);
  return Promise.all(logins.map((contractor) => context.actors.byEmail(contractor.email)));
}
