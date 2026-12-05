import { MODULES, type AccessLevel, type ModuleName, type PermissionMap } from '@site/shared';

/** Friendly names for the permission matrix. The keys come from the shared MODULES list. */
export const MODULE_INFO: Record<ModuleName, { label: string; description: string }> = {
  organizations: {
    label: 'Organizations',
    description: 'Platform only. Managed by the Super Admin, never by an organization.',
  },
  users: { label: 'Users', description: 'People in the organization and their sign-ins' },
  roles: { label: 'Roles', description: 'What each role is allowed to do' },
  projects: { label: 'Projects', description: 'Sites, teams, milestones and plans' },
  tasks: { label: 'Tasks', description: 'The task board and its comments' },
  inventory: { label: 'Inventory', description: 'Materials, stock levels and material requests' },
  approvals: { label: 'Approvals', description: 'Sign-off requests waiting on a decision' },
  contractors: {
    label: 'Contractors',
    description: 'Contractor companies, assignments and progress',
  },
  invoices: { label: 'Invoices', description: 'Invoices and their payment status' },
  budget: { label: 'Budget', description: 'Project budgets and cost tracking' },
  documents: { label: 'Documents', description: 'Drawings, permits and site files' },
  audit: { label: 'Audit log', description: 'The trail of who changed what, and when' },
  dashboard: { label: 'Dashboard', description: 'The overview shown after signing in' },
};

export const LEVEL_INFO: Record<AccessLevel, { label: string; meaning: string }> = {
  NONE: { label: 'None', meaning: 'The area is hidden. Nothing can be seen or changed.' },
  VIEW: { label: 'View', meaning: 'Can look at records but cannot change anything.' },
  EDIT: { label: 'Edit', meaning: 'Can add and change records as part of day-to-day work.' },
  FULL: { label: 'Full', meaning: 'Everything in Edit, plus deleting and managing settings.' },
};

/** Rows in display order: the platform-only module goes last because it can never be changed. */
export const MATRIX_MODULES: readonly ModuleName[] = [
  ...MODULES.filter((module) => module !== 'organizations'),
  'organizations',
];

/** "Full on 8 · Edit on 2 · View on 1" for the role list, or "No access". */
export function summarizePermissions(permissions: PermissionMap): string {
  const counts: Record<AccessLevel, number> = { NONE: 0, VIEW: 0, EDIT: 0, FULL: 0 };
  for (const module of MODULES) {
    if (module === 'organizations') continue; // platform only, so it says nothing about the role
    counts[permissions[module] ?? 'NONE'] += 1;
  }
  const parts = (['FULL', 'EDIT', 'VIEW'] as const)
    .filter((level) => counts[level] > 0)
    .map((level) => `${LEVEL_INFO[level].label} on ${counts[level]}`);
  return parts.length > 0 ? parts.join(' · ') : 'No access';
}
