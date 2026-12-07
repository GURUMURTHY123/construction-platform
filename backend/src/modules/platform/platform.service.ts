import type { OrganizationPlatformSummary, PlatformOverviewDto } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { forbidden } from '../../common/errors';
import type { PlatformStatsRepository } from './platform-stats.repository';

const sum = (
  rows: OrganizationPlatformSummary[],
  pick: (row: OrganizationPlatformSummary) => number,
) => rows.reduce((total, row) => total + pick(row), 0);

/** The Super Admin's home page: how many tenants there are and how big each one is, as counts only. */
export class PlatformService {
  constructor(private readonly stats: PlatformStatsRepository) {}

  async overview(user: AuthUser): Promise<PlatformOverviewDto> {
    // The route already requires `organizations` access; this also rules out any organization user.
    if (user.roleKey !== 'SUPER_ADMIN' || user.organizationId !== null) {
      throw forbidden('Only the platform operator can view platform data');
    }

    const [organizations, counts] = await Promise.all([
      this.stats.organizations(),
      this.stats.countsByOrganization(),
    ]);
    const rows: OrganizationPlatformSummary[] = organizations.map((organization) => {
      const projects = counts.projects.get(organization.id) ?? { total: 0, active: 0 };
      const lastActivity = counts.lastActivity.get(organization.id);
      return {
        ...organization,
        userCount: counts.users.get(organization.id) ?? 0,
        projectCount: projects.total,
        activeProjectCount: projects.active,
        lastActivityAt: lastActivity ? lastActivity.toISOString() : null,
      };
    });

    const activeOrganizationCount = rows.filter((row) => row.status === 'ACTIVE').length;
    return {
      organizationCount: rows.length,
      activeOrganizationCount,
      suspendedOrganizationCount: rows.length - activeOrganizationCount,
      userCount: sum(rows, (row) => row.userCount),
      projectCount: sum(rows, (row) => row.projectCount),
      activeProjectCount: sum(rows, (row) => row.activeProjectCount),
      organizations: rows,
    };
  }
}
