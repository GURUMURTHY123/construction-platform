type Filters = Record<string, unknown>;

/**
 * Builds the standard key set for one resource, so every feature invalidates the same way:
 *   qk.projects.all            -> everything about projects
 *   qk.projects.list(filters)  -> one list view
 *   qk.projects.detail(id)     -> one record
 * Because list and detail keys start with `all`, invalidating `all` refreshes both.
 */
function resource<Name extends string>(name: Name) {
  return {
    all: [name] as const,
    list: (filters: Filters = {}) => [name, 'list', filters] as const,
    detail: (id: string) => [name, 'detail', id] as const,
  };
}

export const qk = {
  auth: { me: ['auth', 'me'] as const },
  organizations: resource('organizations'),
  users: resource('users'),
  roles: resource('roles'),
  projects: resource('projects'),
  tasks: resource('tasks'),
  materials: resource('materials'),
  materialRequests: resource('materialRequests'),
  approvals: resource('approvals'),
  contractors: resource('contractors'),
  invoices: resource('invoices'),
  budgets: resource('budgets'),
  documents: resource('documents'),
  audit: resource('audit'),
  dashboard: resource('dashboard'),
  platform: { overview: ['platform', 'overview'] as const },
};
