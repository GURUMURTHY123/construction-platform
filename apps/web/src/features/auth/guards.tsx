import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { AccessLevel, ModuleName } from '@site/contracts';
import { ForbiddenPage } from '@/features/errors/ForbiddenPage';
import { FullPageLoader } from './FullPageLoader';
import { useAuth } from './auth-context';

/** Route guard: wraps signed-in pages. Pass children, or use it as a layout route (<Outlet />). */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoader />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children ?? <Outlet />}</>;
}

interface PermissionProps {
  module: ModuleName;
  level: AccessLevel;
  children: ReactNode;
}

/** Route guard: shows a friendly "no access" page instead of the content. */
export function RequirePermission({ module, level, children }: PermissionProps) {
  const { can } = useAuth();
  return can(module, level) ? <>{children}</> : <ForbiddenPage />;
}

/** Inline guard: renders `children` (or `fallback`) depending on the user's access level. */
export function Can({
  module,
  level,
  fallback = null,
  children,
}: PermissionProps & { fallback?: ReactNode }) {
  const { can } = useAuth();
  return <>{can(module, level) ? children : fallback}</>;
}
