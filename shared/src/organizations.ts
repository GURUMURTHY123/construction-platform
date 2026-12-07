import { z } from 'zod';
import { paginationQuerySchema } from './common';

export const ORGANIZATION_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

const passwordSchema = z
  .string()
  .min(8, 'At least 8 characters')
  .max(100)
  .regex(/[A-Za-z]/, 'Must contain a letter')
  .regex(/[0-9]/, 'Must contain a number');
export { passwordSchema };

/** What the Super Admin records about a company when onboarding it. */
const organizationProfile = {
  industry: z.string().trim().min(2).max(100),
  headquarters: z.string().trim().min(2).max(100),
  country: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(300),
};

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  ...organizationProfile,
  status: z.enum(ORGANIZATION_STATUSES).default('ACTIVE'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and single hyphens only')
    .min(2)
    .max(50),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().toLowerCase().email().max(254),
  adminPassword: passwordSchema,
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    industry: organizationProfile.industry.optional(),
    headquarters: organizationProfile.headquarters.optional(),
    country: organizationProfile.country.optional(),
    address: organizationProfile.address.optional(),
    status: z.enum(ORGANIZATION_STATUSES).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

export const listOrganizationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ORGANIZATION_STATUSES).optional(),
});

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  industry: string;
  /** City of the head office. */
  headquarters: string;
  country: string;
  address: string;
  status: OrganizationStatus;
  createdAt: string;
}
