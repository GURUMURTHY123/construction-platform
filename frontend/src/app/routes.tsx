import { lazy } from 'react';
import type { ReactNode } from 'react';
import type { AccessLevel, ModuleName } from '@site/shared';

/**
 * Feature route registry
 * ----------------------
 * Every screen is listed here once. router.tsx renders each entry inside the app shell, behind the
 * sign-in guard, and wraps it in <RequirePermission> when `module` is set. Pages are lazy-loaded, so each
 * feature is its own bundle. Page modules must `export default` their component.
 *
 * Paths are relative to "/" (no leading slash). To show a page in the sidebar, also add an entry to
 * src/components/layout/navigation.ts.
 */
export interface AppRoute {
  path: string;
  element: ReactNode;
  /** Module the user needs access to. Omit for pages every signed-in user may open. */
  module?: ModuleName;
  /** Minimum level on `module`. Defaults to VIEW. */
  level?: AccessLevel;
}

const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('@/features/projects/ProjectDetailPage'));
const TasksPage = lazy(() => import('@/features/tasks/TasksPage'));
const InventoryPage = lazy(() => import('@/features/inventory/InventoryPage'));
const ApprovalsPage = lazy(() => import('@/features/approvals/ApprovalsPage'));
const ContractorsPage = lazy(() => import('@/features/contractors/ContractorsPage'));
const ContractorDetailPage = lazy(() => import('@/features/contractors/ContractorDetailPage'));
const InvoicesPage = lazy(() => import('@/features/invoices/InvoicesPage'));
const BudgetPage = lazy(() => import('@/features/budget/BudgetPage'));
const DocumentsPage = lazy(() => import('@/features/documents/DocumentsPage'));
const UsersPage = lazy(() => import('@/features/users/UsersPage'));
const OrganizationsPage = lazy(() => import('@/features/organizations/OrganizationsPage'));
const AuditPage = lazy(() => import('@/features/audit/AuditPage'));
const PlatformOverviewPage = lazy(() => import('@/features/platform/PlatformOverviewPage'));
const SearchPage = lazy(() => import('@/features/search/SearchPage'));

export const featureRoutes: AppRoute[] = [
  { path: 'projects', element: <ProjectsPage />, module: 'projects' },
  { path: 'projects/:projectId', element: <ProjectDetailPage />, module: 'projects' },
  { path: 'tasks', element: <TasksPage />, module: 'tasks' },
  { path: 'inventory', element: <InventoryPage />, module: 'inventory' },
  { path: 'approvals', element: <ApprovalsPage />, module: 'approvals' },
  { path: 'contractors', element: <ContractorsPage />, module: 'contractors' },
  { path: 'contractors/:contractorId', element: <ContractorDetailPage />, module: 'contractors' },
  { path: 'invoices', element: <InvoicesPage />, module: 'invoices' },
  { path: 'budget', element: <BudgetPage />, module: 'budget' },
  { path: 'documents', element: <DocumentsPage />, module: 'documents' },
  { path: 'users', element: <UsersPage />, module: 'users' },
  { path: 'organizations', element: <OrganizationsPage />, module: 'organizations' },
  { path: 'audit', element: <AuditPage />, module: 'audit' },
  { path: 'platform', element: <PlatformOverviewPage />, module: 'organizations' },
  // Open to every signed-in user; each result group checks its own permission.
  { path: 'search', element: <SearchPage /> },
];
