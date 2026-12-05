/**
 * Roles are data (a `roles` collection per organization), but every organization starts from the
 * same five system roles below. Permissions are an access level per module; levels are ordered.
 */
export const MODULES = [
  'organizations',
  'users',
  'roles',
  'projects',
  'tasks',
  'inventory',
  'approvals',
  'contractors',
  'invoices',
  'budget',
  'documents',
  'audit',
  'dashboard',
] as const;
export type ModuleName = (typeof MODULES)[number];

export const ACCESS_LEVELS = ['NONE', 'VIEW', 'EDIT', 'FULL'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2, FULL: 3 };

/** True when `have` is at least as strong as `need`. */
export function levelAtLeast(have: AccessLevel | undefined, need: AccessLevel): boolean {
  return RANK[have ?? 'NONE'] >= RANK[need];
}

export const ROLE_KEYS = [
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'PROJECT_MANAGER',
  'SITE_ENGINEER',
  'CONTRACTOR',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export type PermissionMap = Record<ModuleName, AccessLevel>;

const NONE_EVERYWHERE = Object.fromEntries(MODULES.map((m) => [m, 'NONE'])) as PermissionMap;

function perms(overrides: Partial<PermissionMap>): PermissionMap {
  return { ...NONE_EVERYWHERE, ...overrides };
}

export const SYSTEM_ROLE_PERMISSIONS: Record<RoleKey, PermissionMap> = {
  SUPER_ADMIN: perms({ organizations: 'FULL' }),
  ORG_ADMIN: perms({
    users: 'FULL',
    roles: 'FULL',
    projects: 'FULL',
    tasks: 'FULL',
    inventory: 'FULL',
    approvals: 'FULL',
    contractors: 'FULL',
    invoices: 'FULL',
    budget: 'FULL',
    documents: 'FULL',
    audit: 'FULL',
    dashboard: 'FULL',
  }),
  PROJECT_MANAGER: perms({
    users: 'VIEW',
    projects: 'FULL',
    tasks: 'FULL',
    inventory: 'FULL',
    approvals: 'EDIT',
    contractors: 'EDIT',
    invoices: 'EDIT',
    budget: 'EDIT',
    documents: 'FULL',
    audit: 'VIEW',
    dashboard: 'VIEW',
  }),
  SITE_ENGINEER: perms({
    projects: 'VIEW',
    tasks: 'EDIT',
    inventory: 'EDIT',
    approvals: 'VIEW',
    contractors: 'VIEW',
    documents: 'EDIT',
    dashboard: 'VIEW',
  }),
  CONTRACTOR: perms({
    projects: 'VIEW',
    tasks: 'EDIT',
    contractors: 'VIEW',
    invoices: 'EDIT',
    documents: 'EDIT',
  }),
};

export const ROLE_LABELS: Record<RoleKey, string> = {
  SUPER_ADMIN: 'Super Admin',
  ORG_ADMIN: 'Organization Admin',
  PROJECT_MANAGER: 'Project Manager',
  SITE_ENGINEER: 'Site Engineer',
  CONTRACTOR: 'Contractor',
};
