import type { OrganizationDto } from '@site/shared';
import type { Organization } from './organizations.repository';

export const toOrganizationDto = (o: Organization): OrganizationDto => ({
  id: o.id,
  name: o.name,
  slug: o.slug,
  industry: o.industry ?? '',
  headquarters: o.headquarters ?? '',
  country: o.country ?? '',
  address: o.address ?? '',
  status: o.status,
  createdAt: o.createdAt.toISOString(),
});
