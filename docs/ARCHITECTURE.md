# Architecture

## Layers

Each feature folder under `backend/src/modules/<feature>` has the same shape, so a new person always knows where to look:

| File              | Responsibility                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `*.schema.ts`     | Mongoose schema, TypeScript document type and the indexes of the collection              |
| `*.repository.ts` | Database access only. Extends `TenantRepository`, so every query is organization-scoped  |
| `*.mapper.ts`     | Document → API shape (DTO). Hides internal fields and fields the viewer may not see      |
| `*.service.ts`    | Business rules. Receives collaborators through its constructor; knows nothing about HTTP |
| `*.controller.ts` | Thin: reads the request, calls one service method, writes the response                   |
| `*.routes.ts`     | URL → permission check → validation → controller                                         |

`container.ts` is the only file that creates concrete classes and connects them (composition root). Services depend on
small interfaces (ports in `common/ports.ts`, `ProjectAccess`, `ExpenseRecorder`, `ApprovalSubjectHandler`,
`ContractorAssignmentLookup`), which is what makes them testable and replaceable.

SOLID in practice: single responsibility per file; open for extension through registries (approval handlers, audit
descriptors, notification rules) instead of `if` chains; services depend on abstractions; no module reaches into another
module's collection.

## Multi-tenancy and access

- Every tenant document has `organizationId`. `TenantRepository` methods all take a `TenantScope` and add the organization
  to the filter; there is no method that queries without one.
- `ProjectAccess` answers "which projects may this caller see?" (organization admin: all; contractor: assigned projects;
  everyone else: projects whose team contains them). Tasks, documents, budgets, approvals, invoices and the dashboard all
  use it, so they cannot disagree. A failed check is a `404`.
- The Super Admin belongs to no organization. Its only cross-organization read is `PlatformStatsRepository`, which
  returns counts per organization for the platform overview, never records.
- Roles live in a `roles` collection per organization with an access level (`NONE`, `VIEW`, `EDIT`, `FULL`) per module.
  The matrix of the five system roles is in `shared/src/rbac.ts`. The access token carries the resolved permissions;
  `requirePermission(module, level)` guards each route.
- Authentication: bcrypt password hashes (with a dummy hash compared for unknown emails so timing does not reveal them),
  15-minute JWT access tokens, rotating refresh tokens stored hashed with family revocation when an old one is reused,
  and a suspended organization cannot sign in.

## Collections

`organizations`, `users`, `roles`, `refreshtokens`, `projects` (with an embedded `team`), `phases`, `milestones`,
`tasks` (with `dependsOn` and a float `position`), `comments`, `materials`, `stockmovements` (append-only ledger),
`materialrequests`, `approvals` (stages and history embedded), `approvalworkflows`, `contractors`, `assignments`,
`progresses`, `invoices`, `expenses`, `documents`, `notifications`, `auditlogs`, `counters`.

Indexes are declared next to each schema. Every index starts with `organizationId`, followed by the filter fields and the
default sort of the list it serves (for example tasks: `{organizationId, projectId, status, position}`). Search boxes match
each typed word anywhere in the listed fields, ignoring case (`containsFilter` in `common/search.ts`), so "der" finds
"Hyderabad"; the query still starts with `organizationId`, so it stays an index scan inside one organization. Unique indexes protect business keys (project code per organization, SKU, invoice number, one expense
per cause). `backend/test/pagination-indexes.test.ts` runs the real list endpoints with the MongoDB profiler on and fails
on a collection scan.

## Events

Services publish typed events (`task.moved`, `approval.updated`, `invoice.updated` …; names in `shared/src/events.ts`) on an
`EventBus`. Subscribers: realtime publisher (to Socket.IO rooms), audit trail (one descriptor per event type),
notification rules (who should hear about it), and cleanup (comments and files of a deleted task).
`InMemoryEventBus` is the implementation used here; the interface is what a broker would implement.

## Concurrency patterns

| Problem                                 | Pattern                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| Two people reserve the last stock       | One `findOneAndUpdate` with an `$expr` guard on available quantity, plus a ledger row |
| Same request sent twice (retry)         | `Idempotency-Key` stored with the request; replay returns the original                |
| Two approvers decide at once            | Update filtered on `status: PENDING` and `currentStage`; the loser gets `409`         |
| Two edits of the same task              | `version` compare-and-set; loser gets `409` with the current copy                     |
| Invoices above the agreed cost          | Guarded `$inc` on the assignment that cannot pass `agreedCost`                        |
| Release cost or stock twice             | A boolean flag flipped by a guarded update; only the call that flips it releases      |
| Crash between a decision and its effect | `outcomeApplied` flag plus a periodic job that applies pending outcomes               |
| Task completed before its prerequisites | Checked before the move, verified again after the write, reverted on violation        |

## Realtime

Socket.IO with the access token in the handshake. Rooms: `user:<id>`, `org:<id>`, `project:<id>`, `contractor:<id>`.
Contractors never join project rooms. Events carry `clientMutationId` so the sender can skip its own echo. The socket is
closed when the token expires and the client reconnects with a fresh one. After any reconnect the web app refetches active
queries, so nothing missed during a gap stays stale.

## Frontend

React with TanStack Query for server state (query keys in `lib/query-keys.ts`), React Router with lazy routes per feature,
a small design system in `components/ui`, URL query strings for list state (refresh and back keep filters), optimistic
updates with rollback for board moves, and `can(module, level)` from the auth context to hide actions the role cannot use.

Shared code has one home so features stay independent:

| Where                               | What                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `lib/url-state.ts`                  | list filters, sort and page in the URL (or in component state for embedded lists)          |
| `lib/api-errors.ts`, `lib/forms.ts` | API error → readable message, server field errors, form validation with the shared schemas |
| `lib/project-lookups.ts`            | the one cached "projects I can see" list every picker and table uses                       |
| `components/ui`                     | `Alert`, `SearchInput`, `SortHeader` and the rest of the design system                     |
| `features/realtime/hooks.ts`        | multi-event subscribe, refetch on events, joining project rooms (reference-counted)        |

A feature never imports another feature's internal files; when one feature reuses another's piece (task attachments use the
documents upload dialog) it goes through that feature's `index.ts`.
