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

| Role               | Highlights                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Super Admin        | Creates and suspends organizations. Sees no organization data.                                                      |
| Organization Admin | Everything inside the organization, including users, custom roles, approval workflows and audit log.                |
| Project Manager    | Projects, tasks, inventory, approvals, contractors, budget and documents of the projects they belong to.            |
| Site Engineer      | Tasks and material requests on their projects; read-only on contractors; cannot see budgets.                        |
| Contractor         | Only their own assignments, tasks, progress, invoices and the documents shared with them. Never other contractors'. |

Organization admins can create extra roles in **Users → Roles** and change the permission matrix.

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
  app/ components/ lib/             shell and routing, design system, API client and helpers
  features/<feature>/               one folder per screen group (pages, hooks, components, tests)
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
- _Shared package for contracts._ The same zod schemas validate API input and web forms, so the two cannot drift.
- _Short-lived access tokens (15 minutes) and rotating refresh tokens_ with reuse detection.

**Skipped on purpose (with the trade-off)**

- _Redis or a job queue._ Events run in process. A multi-server deployment would swap `InMemoryEventBus` for a broker and
  Socket.IO's Redis adapter. The event bus is already an interface, so only the implementation changes.
- _Cloud file storage._ Files go to local disk behind a `StoragePort`; an S3 adapter is the only change needed.
  Uploads are checked for size, extension and real content (magic bytes) but not virus-scanned.
- _Material requests hold one material each._ Simpler stock and approval rules; a basket is a later extension.
- _Permission changes apply at the next token refresh_ (up to 15 minutes), and a deactivated user's current token stays
  valid until it expires. Refresh tokens are revoked immediately.
- _Recurring task templates, email delivery, i18n._ Not needed for the brief.

## API quick reference

All routes are under `/api/v1`, JSON in and out, `Authorization: Bearer <token>`.
Errors look like `{ "error": { "code": "VERSION_CONFLICT", "message": "…", "details": {} } }`.
Lists accept `page`, `limit` (max 100), `sort=field:asc|desc` and `q`, and return
`{ data, page, limit, total, totalPages }`.

`/auth` · `/organizations` · `/roles` · `/users` · `/projects` (+ `/phases`, `/milestones`, `/team`) · `/tasks`
(+ `/move`, `/comments`, `/dependencies`) · `/materials` · `/material-requests` · `/approvals`
· `/approval-workflows` · `/contractors` · `/assignments` · `/invoices` · `/budget` · `/expenses` · `/documents`
· `/dashboard` · `/notifications` · `/audit-logs`

## Tests

`npm test` runs the shared, backend and frontend suites. Backend tests use a real MongoDB (one private database per test
file) and cover permissions, organization isolation, task dependencies, inventory under concurrency, approvals,
documents, dashboard numbers and pagination/indexes. Frontend tests cover the screens' main flows.
Set `TEST_MONGO_URI` if your database is not on `127.0.0.1:27017`.

Other scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format:check`.
