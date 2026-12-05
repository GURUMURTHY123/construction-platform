# @site/frontend

React 19 + Vite + TypeScript front end for the construction platform. Styling is Tailwind CSS 4
driven by semantic design tokens; server state uses TanStack Query; routing uses React Router 7.

## Run

From the repository root:

```bash
npm run dev -w @site/frontend        # http://localhost:5173
npm test -w @site/frontend           # Vitest + Testing Library (jsdom)
npm run typecheck -w @site/frontend
npm run build -w @site/frontend      # typecheck + production build into frontend/dist
```

The dev server proxies `/api` and `/socket.io` (websocket) to the API on `http://localhost:4000`,
so the browser only ever talks to one origin. Start the API first with `npm run dev:api`.

## Folder structure

```
src/
  app/          App, providers (query client, router, auth, socket), router, routes registry
  components/
    ui/         design-system primitives (Button, Modal, Table, Toast, ...)
    layout/     app shell: Sidebar, Topbar, navigation data, user menu, theme toggle
  features/     one folder per product area (auth, dashboard, realtime, errors, ...)
  lib/          framework-free helpers: api client, socket client, format, permissions, query keys
  styles/       index.css: design tokens and Tailwind setup
  test/         test setup, fake socket, renderWithProviders and fetch mocks
```

Tests sit next to the code they cover (`*.test.ts` / `*.test.tsx`).

## Add a feature route and a nav item

1. Create the page under `src/features/<area>/` and `export default` the component.
2. Register it in `src/app/routes.tsx`:

   ```tsx
   const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage'));

   export const featureRoutes: AppRoute[] = [
     { path: 'projects', element: <ProjectsPage />, module: 'projects', level: 'VIEW' },
   ];
   ```

   The router lazy-loads it inside the app shell, behind the sign-in guard, and shows the
   "no access" page when the user lacks `module` at `level`.

3. Add a sidebar entry in `src/components/layout/navigation.ts` with the same `module` and `level`.
   The sidebar hides the item automatically for users who cannot access it.

Call the API with `api.get/post/put/patch/delete` from `src/lib/api.ts` and name cache entries with
the key factory in `src/lib/query-keys.ts`.

## Design tokens

- Colours, shadows and radii are CSS variables in `src/styles/index.css`, defined once for
  `:root` (light) and once for `[data-theme='dark']`, then exposed to Tailwind with `@theme inline`.
- Components use only semantic utilities: `bg-surface`, `bg-surface-raised`, `text-ink`,
  `text-ink-muted`, `border-border`, `bg-brand text-brand-ink`, `bg-success-soft text-success-ink`,
  and so on. Never use raw palette classes such as `bg-slate-100` or `text-amber-500`.
- Every fill has a paired text token (`brand` / `brand-ink`, `*-soft` / `*-ink`) chosen to meet
  WCAG AA contrast in both themes. Add a new token pair rather than mixing colours in a component.
- Focus rings come from one global `:focus-visible` rule; motion respects `prefers-reduced-motion`.

## Testing approach

- Vitest with jsdom and Testing Library; assertions describe behaviour a user or caller can see
  (roles, labels, text, requests made), never snapshots.
- Network: `mockFetch(handler)` in `src/test/utils.tsx` replaces `fetch`; the real api client,
  token refresh and auth provider run against it.
- Realtime: `RealtimeClient` accepts a socket factory, so tests pass `FakeSocket`
  (`src/test/fake-socket.ts`) and simulate connects, disconnects and server events.
- Components: `renderWithProviders(ui, { user, route, socket })` supplies the query client, toasts,
  router and static auth and socket contexts.
