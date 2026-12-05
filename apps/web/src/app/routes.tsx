import type { ReactNode } from 'react';
import type { AccessLevel, ModuleName } from '@site/contracts';

/**
 * Feature route registry
 * ----------------------
 * Every feature adds its pages here. Nothing else needs to change for the route to work:
 * router.tsx renders each entry inside the app shell, behind the sign-in guard, and wraps it in
 * <RequirePermission> when `module` is set.
 *
 * Use lazy-loaded elements so each feature is its own bundle:
 *
 *   const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage'));
 *
 *   export const featureRoutes: AppRoute[] = [
 *     { path: 'projects', element: <ProjectsPage />, module: 'projects', level: 'VIEW' },
 *     { path: 'projects/:projectId', element: <ProjectDetailPage />, module: 'projects', level: 'VIEW' },
 *   ];
 *
 * Paths are relative to "/" (no leading slash). Page modules must `export default` the component
 * so React.lazy can load them. To show the page in the sidebar, also add an entry to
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

export const featureRoutes: AppRoute[] = [
  // Feature routes are added here by later work.
];
