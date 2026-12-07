import type { OrganizationStatus } from './organizations';

/** One organization in the platform overview: counts and dates only, never its records. */
export interface OrganizationPlatformSummary {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  userCount: number;
  projectCount: number;
  activeProjectCount: number;
  lastActivityAt: string | null;
}

/** `GET /platform/overview`, for the Super Admin only. */
export interface PlatformOverviewDto {
  organizationCount: number;
  activeOrganizationCount: number;
  suspendedOrganizationCount: number;
  userCount: number;
  projectCount: number;
  activeProjectCount: number;
  organizations: OrganizationPlatformSummary[];
}
