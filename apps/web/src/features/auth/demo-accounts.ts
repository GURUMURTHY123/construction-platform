import { ROLE_LABELS, type RoleKey } from '@site/contracts';

/** Seeded logins for local development and review. All share one password. */
export const DEMO_PASSWORD = 'Passw0rd!';

export interface DemoAccount {
  roleLabel: string;
  email: string;
}

export interface DemoOrganization {
  slug: string;
  name: string;
  accounts: DemoAccount[];
}

export const SUPER_ADMIN_ACCOUNT: DemoAccount = {
  roleLabel: ROLE_LABELS.SUPER_ADMIN,
  email: 'superadmin@platform.test',
};

const ORG_ROLES: Array<{ key: RoleKey; emailPrefix: string }> = [
  { key: 'ORG_ADMIN', emailPrefix: 'orgadmin' },
  { key: 'PROJECT_MANAGER', emailPrefix: 'pm' },
  { key: 'SITE_ENGINEER', emailPrefix: 'engineer' },
  { key: 'CONTRACTOR', emailPrefix: 'contractor' },
];

const ORGANIZATIONS = [
  { slug: 'apex-builders', name: 'Apex Builders' },
  { slug: 'harbor-infra', name: 'Harbor Infra' },
  { slug: 'summit-constructions', name: 'Summit Constructions' },
];

export const DEMO_ORGANIZATIONS: DemoOrganization[] = ORGANIZATIONS.map(({ slug, name }) => ({
  slug,
  name,
  accounts: ORG_ROLES.map(({ key, emailPrefix }) => ({
    roleLabel: ROLE_LABELS[key],
    email: `${emailPrefix}@${slug}.test`,
  })),
}));
