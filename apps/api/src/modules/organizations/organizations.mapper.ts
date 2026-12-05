import type { OrganizationDto } from '@site/contracts';
import type { Organization } from './organizations.repository';

export const toOrganizationDto = (o: Organization): OrganizationDto => ({
  id: o.id,
  name: o.name,
  slug: o.slug,
  status: o.status,
  createdAt: o.createdAt.toISOString(),
});
