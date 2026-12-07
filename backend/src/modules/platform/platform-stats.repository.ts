import type { OrganizationStatus } from '@site/shared';
import { AuditLogModel } from '../audit/audit.schema';
import { OrganizationModel } from '../organizations/organizations.schema';
import { ProjectModel } from '../projects/projects.schema';
import { UserModel } from '../users/users.schema';

export interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
}

export interface OrganizationCounts {
  users: Map<string, number>;
  projects: Map<string, { total: number; active: number }>;
  lastActivity: Map<string, Date>;
}

/**
 * The only cross-organization reads in the application, for the platform operator's overview. It
 * returns counts and dates grouped by organization, never records, so the Super Admin learns how big
 * each tenant is without seeing any tenant's projects, people or money. Each figure is one grouped
 * aggregation, so the cost does not grow with the number of organizations.
 */
export class PlatformStatsRepository {
  async organizations(): Promise<OrganizationRow[]> {
    const rows = await OrganizationModel.find({})
      .sort({ name: 1 })
      .select('name slug status')
      .lean<Array<{ _id: unknown; name: string; slug: string; status: OrganizationStatus }>>();
    return rows.map((row) => ({
      id: String(row._id),
      name: row.name,
      slug: row.slug,
      status: row.status,
    }));
  }

  async countsByOrganization(): Promise<OrganizationCounts> {
    const [users, projects, activity] = await Promise.all([
      UserModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: { $ne: null } } },
        { $group: { _id: '$organizationId', count: { $sum: 1 } } },
      ]),
      ProjectModel.aggregate<{ _id: string; total: number; active: number }>([
        {
          $group: {
            _id: '$organizationId',
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
          },
        },
      ]),
      AuditLogModel.aggregate<{ _id: string; last: Date }>([
        { $group: { _id: '$organizationId', last: { $max: '$createdAt' } } },
      ]),
    ]);
    return {
      users: new Map(users.map((row) => [row._id, row.count])),
      projects: new Map(projects.map((row) => [row._id, { total: row.total, active: row.active }])),
      lastActivity: new Map(activity.map((row) => [row._id, row.last])),
    };
  }
}
