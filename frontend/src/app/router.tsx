import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageLoader } from '@/features/auth/FullPageLoader';
import { ForbiddenPage } from '@/features/errors/ForbiddenPage';
import { RequireAuth, RequirePermission } from '@/features/auth/guards';
import { NAVIGATION, visibleNavigation } from '@/components/layout/navigation';
import { useAuth } from '@/features/auth/auth-context';
import { featureRoutes } from './routes';

// Each page is its own chunk, downloaded the first time it is visited.
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const SetupPasswordPage = lazy(() => import('@/features/auth/SetupPasswordPage'));
const NotFoundPage = lazy(() => import('@/features/errors/NotFoundPage'));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));

/**
 * "/" is the dashboard for organization staff. Contractors start on their own tasks, and everyone else
 * (the Super Admin, or a custom role without dashboard access) on the first page their role can open.
 */
function RoleHome() {
  const { user, can } = useAuth();
  if (user?.organizationId && can('dashboard', 'VIEW')) return <DashboardPage />;
  if (user?.contractorId || user?.roleKey === 'CONTRACTOR') return <Navigate to="/tasks" replace />;
  const firstPage = visibleNavigation(NAVIGATION, can, user?.organizationId === null)[0]?.items[0];
  return <Navigate to={firstPage?.to ?? '/forbidden'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Suspense fallback={<FullPageLoader label="Loading" />}>
            <LoginPage />
          </Suspense>
        }
      />

      {/* Public: the one-time token in the link is the proof of identity. */}
      <Route
        path="/setup-password"
        element={
          <Suspense fallback={<FullPageLoader label="Loading" />}>
            <SetupPasswordPage />
          </Suspense>
        }
      />

      {/* Everything below needs a signed-in user and renders inside the app shell. */}
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<RoleHome />} />
        <Route path="forbidden" element={<ForbiddenPage />} />
        {featureRoutes.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={
              route.module ? (
                <RequirePermission module={route.module} level={route.level ?? 'VIEW'}>
                  {route.element}
                </RequirePermission>
              ) : (
                route.element
              )
            }
          />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
