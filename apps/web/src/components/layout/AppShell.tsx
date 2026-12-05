import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { DialogShell } from '@/components/ui/DialogShell';
import { useMediaQuery } from '@/lib/hooks';
import { PageSkeleton } from './PageSkeleton';
import { PageTitleProvider } from './page-title';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

/**
 * Layout for every signed-in page: skip link, sidebar, topbar and the page content (<Outlet />).
 * - md and up: a fixed sidebar (icon rail on md, full width on lg and up).
 * - below md: the sidebar lives in an off-canvas drawer opened by the hamburger in the Topbar.
 */
export function AppShell() {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  // Close the drawer after navigating, and when the viewport grows past the mobile breakpoint.
  useEffect(() => setDrawerOpen(false), [location.pathname, isDesktop]);

  return (
    <PageTitleProvider>
      <a
        href="#main-content"
        className="sr-only rounded-control bg-brand px-4 py-2 font-semibold text-brand-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70]"
      >
        Skip to content
      </a>

      <div className="flex min-h-dvh">
        {isDesktop && (
          <aside className="sticky top-0 h-dvh w-16 shrink-0 border-r bg-surface-raised lg:w-64">
            <Sidebar />
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onOpenNavigation={() => setDrawerOpen(true)} navigationOpen={drawerOpen} />
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
          >
            <div className="mx-auto w-full max-w-7xl">
              <Suspense fallback={<PageSkeleton />}>
                <Outlet />
              </Suspense>
            </div>
          </main>
        </div>
      </div>

      {!isDesktop && (
        <DialogShell
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          labelledBy="mobile-nav-title"
          placement="left"
          panelClassName="w-72 max-w-[85vw] border-y-0 border-l-0"
        >
          <h2 id="mobile-nav-title" className="sr-only">
            Navigation
          </h2>
          <Sidebar expanded onClose={() => setDrawerOpen(false)} />
        </DialogShell>
      )}
    </PageTitleProvider>
  );
}
