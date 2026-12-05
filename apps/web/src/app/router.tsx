import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageLoader } from '@/features/auth/FullPageLoader';
import { ForbiddenPage } from '@/features/errors/ForbiddenPage';
import { RequireAuth, RequirePermission } from '@/features/auth/guards';
import { featureRoutes } from './routes';

// Each page is its own chunk, downloaded the first time it is visited.
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const NotFoundPage = lazy(() => import('@/features/errors/NotFoundPage'));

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

      {/* Everything below needs a signed-in user and renders inside the app shell. */}
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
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
