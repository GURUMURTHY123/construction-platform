# Construction Site and Contractor Management Platform

A multi-tenant web app for construction companies: projects with phases and milestones, a realtime kanban board,
contractors and invoices, inventory with approvals, budgets, documents, notifications and an audit trail.
Several organizations share one deployment and never see each other's data.

Built with the help of an AI model. All data in the repository is fake.

**Stack:** Node 24, Express 5, TypeScript, MongoDB 7 (Mongoose), Socket.IO · React 19, Vite, Tailwind, TanStack Query,
dnd-kit, Recharts · Vitest, Testing Library · Docker for the database (and optionally the API).

## Run it locally (8 commands)

```bash
git clone <this repository> && cd construction-platform
cp .env.example .env            # 1. local settings (fake secrets, fine for development)
npm install                     # 2. installs backend, frontend and shared packages
docker compose up -d mongo      # 3. MongoDB 7
npm run seed                    # 4. demo data: 3 organizations, 22 users, 12 projects, 100+ tasks ...
npm run dev:api                 # 5. API on http://localhost:4000   (keep running)
npm run dev:web                 # 6. web app on http://localhost:5173 (second terminal)
npm test                        # 7. all tests (needs the database from step 3)
```

To start over with fresh demo data: `npm run seed -- --reset`.
To run the API in Docker instead of step 5: `docker compose --profile app up --build`.

## Demo logins

Every account uses the password `Passw0rd!` (set by `SEED_PASSWORD`).

| Role               | Email                                             |
| ------------------ | ------------------------------------------------- |
| Super Admin        | `superadmin@platform.test`                        |
| Organization Admin | `orgadmin@apex-builders.test`                     |
| Project Manager    | `pm@apex-builders.test`, `pm2@apex-builders.test` |
| Site Engineer      | `engineer@apex-builders.test`, `engineer2@…`      |
| Contractor         | `contractor@apex-builders.test`, `contractor2@…`  |

The same five roles exist in `harbor-infra` and `summit-constructions`
(for example `pm@harbor-infra.test`). Signing in as a user of one organization and then another is the quickest way
to see isolation: the data sets are completely separate.

## What each role can do

Roles are data (one `roles` collection per organization) with an access level per module: `NONE < VIEW < EDIT < FULL`.
The API enforces them on every route; the web app only hides what you cannot use.

| Role               | What they manage                                                                       | Tasks                                                                               | Sees                                                             |
| ------------------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Super Admin        | Creates organizations (company details and first admin), suspends and reactivates them | None                                                                                | Platform overview: counts per organization, never their records  |
| Organization Admin | Everything in the organization: users, custom roles, approval workflows, budget, audit | Creates, assigns, completes and deletes; can be assigned on any project             | The whole organization                                           |
| Project Manager    | Projects, team, inventory, approvals, contractors, invoices, budget and documents      | Creates, assigns, completes and deletes                                             | The projects whose team they are on                              |
| Site Engineer      | Material requests and documents; read-only on contractors; no budgets                  | Creates (snags, follow-ups), edits, moves and completes once prerequisites are done | The projects whose team they are on                              |
| Contractor         | Their progress reports and invoices                                                    | Moves only their own tasks, up to In review, and comments                           | Their own profile, assignments, tasks, invoices and shared files |

Organization admins can create extra roles in **Users → Roles** and change the permission matrix.

**People and logins.** A new user can get a password from the admin, or a one-time **setup link** to choose their own
(valid 7 days, works once; the admin copies and shares it, since email sending is simulated). A contractor is a profile
(the Contractors tab) and, optionally, a login linked to it. Creating a user with the Contractor role in the Users tab
also creates the contractor profile, and an existing contractor can be given a login later ("Give login access"), so the
two tabs always agree. Company is optional, for an organization's own in-house crew. When the Super Admin creates an
organization they record its industry, headquarters city, country and address, and whether it starts Active or
Suspended (set up now, open later).

The Super Admin is the platform operator and deliberately belongs to no organization, so tenant boundaries have no
exceptions: the platform account never inherits access to any organization's projects, people or money. A one-person
company simply uses its Organization Admin account, which can create projects and tasks, assign work to itself and
complete it.

## Where to find things

```
backend/src
  app.ts, server.ts, container.ts   Express app, process entry, and the one place where classes are wired together
  common/                           errors, pagination, tenant-scoped repository base, event bus, HTTP middleware
  config/, database/, storage/      environment, Mongo connection and indexes, file storage adapter
  realtime/                         Socket.IO gateway and the event publisher
  modules/<feature>/                schema, repository, mapper, service, controller, routes (one folder per feature)
backend/test                        integration tests against a real MongoDB (supertest)
frontend/src
  app/                              shell, providers and routes (one lazy-loaded route per feature)
  components/ui/, components/forms/ design system (Alert, SearchInput, SortHeader, Table, Modal…) and form fields
  lib/                              API client, query keys, URL list state, error and form helpers, shared lookups
  features/<feature>/               one folder per screen group; other features may only use its index.ts
  test/                             test setup, fake socket and shared fixtures
shared/src                          zod schemas, enums, DTO types and the permission matrix used by BOTH sides
docs/ARCHITECTURE.md                the longer technical write-up
```

Feature modules: auth, organizations, roles, users, projects (phases, milestones), tasks (comments, dependencies),
materials (inventory), material-requests, approvals, contractors (assignments, progress), invoices, budget (expenses),
documents, dashboard, notifications, audit.

## How it works

```
Browser ── REST ──▶ Express ─▶ controller ─▶ service ─▶ repository ─▶ MongoDB
   ▲                                   │          │
   │                                   │          └─ publishes domain events ─▶ EventBus
   └──── Socket.IO rooms ◀── realtime publisher ◀──────────────┤              ├─ audit trail
                                                                              ├─ notifications
                                                                              └─ cleanup (comments, files)
```

- **Isolation:** every repository extends `TenantRepository`, which requires an organization scope and adds
  `organizationId` to every query. Project access (team membership, contractor assignment) is decided in one place;
  anything you may not see answers `404`, never `403`, so ids cannot be probed.
- **Realtime:** the socket handshake carries the access token. Users join rooms for their organization, their projects
  and (contractors) their own work. A browser ignores events caused by its own change (`clientMutationId`), reconnects
  automatically and refetches everything after a reconnect.
- **Conflicts:** tasks, projects, materials and invoices carry a `version`. A stale write gets `409 VERSION_CONFLICT`
  with the current copy, and the screen offers to load it. Board moves are applied optimistically and rolled back on
  rejection.
- **Concurrency:** stock changes, approvals decisions, status transitions and invoice totals are single guarded
  database updates, never read-then-write (details below).

### Work on a task: time, materials and invoices

- **Giving a task to a contractor.** A task has an assignee (a staff member) and, separately, a contractor. The
  Contractor field in New task and in the task drawer lists only contractors with an active assignment on that
  project; the card then shows "Name (Company)", and the task appears on that contractor's board.
- **Clock-in / clock-out.** Whoever works on a task clocks in and out from the task drawer; each session records who,
  from when to when and a note, and the task shows its total time. A person can be clocked in on only one task at a
  time (a database rule, so a double tap cannot open two sessions). The first clock-in starts a To do task, the board
  shows "On site" on cards someone is working on, the Tasks page reminds you while you are on the clock, and a manager
  can clock out someone who forgot.
- **Material for a task.** A material request can be made from a task (and shows in its drawer). Engineers request as
  before; a contractor can request for their own tasks only, picking from names and available stock without seeing
  costs or the inventory module. Approval, reservation and issue work exactly as for any other request. If a material is
  not in the catalog, the contractor comments on the task: a contractor's comment notifies the project's managers
  (as well as the assignee), and only managers can add materials.
- **Invoices and tasks.** An invoice belongs to a contractor's assignment (scope and agreed cost) and can name the task
  it bills for, limited to that contractor's own tasks in that project. The task drawer lists its invoices.
- **Who submits and who is told.** Only the contractor who owns an invoice submits it (or withdraws it). Submitting
  notifies whoever can decide the first approval stage: the Project Managers on that project's team and the Org
  Admins. Invoices above 50,000 then need an Org Admin sign-off, and the admins are told again when it reaches them.
  The contractor is told when it is approved, rejected (with the reason) or paid.

### The headline scenario: two engineers, one limited stock

Two engineers ask for the same material at the same moment while only part of it is available. Reserving stock is one
atomic update guarded by `onHand - reserved >= quantity`, so exactly one request is accepted and the other gets
`422 INSUFFICIENT_STOCK`. A stock ledger records every movement, a database validator keeps `0 <= reserved <= onHand`
true even if application code had a bug, and retries with the same `Idempotency-Key` create only one request.
This is demonstrated at service level and over HTTP in `backend/test/inventory-concurrency.test.ts` and
`backend/test/material-requests.test.ts`.

## Decisions

**Chosen, and why**

- _Modular monolith, one folder per feature._ Easy to read, easy to test, and modules talk through small interfaces
  (`ProjectAccess`, `ExpenseRecorder`, `ApprovalSubjectHandler`), so any of them could be split out later.
- _Event bus for side effects._ Services announce what happened; audit, notifications, realtime and cleanup subscribe.
  Adding a new reaction never touches the service that caused the event.
- _One generic approval engine._ Material requests, contractor invoices and milestone completion are approvals with
  stages. Each type registers a handler that says what approving or rejecting does; the engine cannot skip stages.
- _Data-driven roles._ Permissions are stored per organization, so custom roles need no code change.
- _Guarded atomic updates instead of transactions._ Single-document updates with a condition are enough for every
  invariant here and work on a standalone MongoDB (no replica set needed to run the project).
- _Search reuses the list endpoints._ Every list searches by part of a word, case-insensitive ("der" finds Hyderabad). The
  top-bar search opens `/search`, which asks the projects, tasks, contractors and materials lists for their first five
  matches, so the same permissions apply and no separate search index has to be kept in sync.
- _Shared package for contracts._ The same zod schemas validate API input and web forms, so the two cannot drift.
- _Short-lived access tokens (15 minutes) and rotating refresh tokens_ with reuse detection.
- _Bonus items where they were cheap and useful:_ custom roles, configurable approval workflows, a read-only Gantt
  timeline of phases and milestones in the Plan tab, version-based conflict handling with "load their version", and CI
  (GitHub Actions: lint, typecheck, tests against a MongoDB service, build).

**Skipped on purpose (with the trade-off)**

- _Redis or a job queue._ Events run in process. A multi-server deployment would swap `InMemoryEventBus` for a broker and
  Socket.IO's Redis adapter. The event bus is already an interface, so only the implementation changes. Dashboard and
  budget totals are computed per request with aggregations; a Redis cache cleared by the same events is the next step.
- _Cloud file storage._ Files go to local disk behind a `StoragePort`; an S3 adapter is the only change needed.
  Uploads are checked for size, extension and real content (magic bytes) but not virus-scanned.
- _Suppliers are a name on each material._ The brief mentions suppliers only in its introduction; the must-haves cover
  materials, stock and requests. The supplier name is shown, searchable and filterable. Supplier profiles, purchase
  orders and receiving against an order would be the next inventory step.
- _Material requests hold one material each._ Simpler stock and approval rules; a basket is a later extension.
- _Budget changes through approval (planned, not built yet)._ Today a Project Manager edits a project's budget directly.
  The planned flow: a Project Manager changes the budget of a project they are on, always with a reason; an increase
  goes to the Organization Admin for approval (a new `BUDGET_CHANGE` approval type, configurable under Approvals →
  Workflows like the others); a decrease also needs approval when the project already has expenses or commitments
  (approved but not yet issued material requests, the remaining agreed cost of active contractor assignments, approved
  but unpaid invoices), otherwise it applies at once. Every change is kept as a budget revision (old and new amount,
  reason, who asked, who decided, when), at most one change waits for approval per project, the budget field leaves the
  normal project edit so the approval cannot be bypassed, and recorded expenses are never modified. Estimated at about
  a day; open points are whether an admin's own changes skip approval (suggested: yes, still with a reason and
  history) and whether a decrease below what is already spent is refused (suggested: yes).
- _Next steps for task work (not built yet)._ Turning logged hours into labour cost needs a pay rate per person or
  crew, which the brief does not cover; crew roles on a session (lead and helpers), the location at clock-in, an
  automatic clock-out at the end of a shift, letting a contractor cancel their own pending request, and one invoice
  covering several tasks are the natural follow-ups.
- _Permission changes apply at the next token refresh_ (up to 15 minutes), and a deactivated user's current token stays
  valid until it expires. Refresh tokens are revoked immediately.
- _Email delivery._ Setup links are shown to the admin to share instead of being emailed; a mail adapter behind the same
  service is the only change needed.
- _Recurring task templates, offline sync, i18n._ Not needed for the brief; the socket client already
  refetches everything after a reconnect, which covers short connection drops.

## API quick reference

All routes are under `/api/v1`, JSON in and out, `Authorization: Bearer <token>`.
Errors look like `{ "error": { "code": "VERSION_CONFLICT", "message": "…", "details": {} } }`.
Lists accept `page`, `limit` (max 100), `sort=field:asc|desc` and `q`, and return
`{ data, page, limit, total, totalPages }`.

`/auth` (+ `/setup-password`) · `/tasks/:id` (+ `/clock-in`, `/clock-out`, `/work-log`, `/material-requests`) ·
`/work-sessions` · `/organizations` · `/roles` · `/users` · `/projects` (+ `/phases`, `/milestones`, `/team`) · `/tasks`
(+ `/move`, `/comments`, `/dependencies`) · `/materials` · `/material-requests` · `/approvals`
· `/approval-workflows` · `/contractors` · `/assignments` · `/invoices` · `/budget` · `/expenses` · `/documents`
· `/dashboard` · `/notifications` · `/audit-logs`

## Tests

`npm test` runs the shared, backend and frontend suites. Backend tests use a real MongoDB (one private database per test
file) and cover permissions, organization isolation, task dependencies, inventory under concurrency, approvals,
documents, dashboard numbers and pagination/indexes. Frontend tests cover the screens' main flows.
Set `TEST_MONGO_URI` if your database is not on `127.0.0.1:27017`.

To see realtime by hand, open a normal and a private window as two users on the same project (for example `pm@` and
`engineer@`) and move a card or add a comment in one: the other updates without a refresh. The dot in the top bar shows
the connection (green connected, red offline); browser DevTools → Network → WS shows the socket messages.

While the API runs it prints one line per request (time, method, path, status, duration, user and request id), so you
can follow what the web app calls; health checks and test runs are not logged.

Other scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format:check`.
The same checks run in CI on every push (`.github/workflows/ci.yml`).
