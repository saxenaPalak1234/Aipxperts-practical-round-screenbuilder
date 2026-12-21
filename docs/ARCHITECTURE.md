# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    UI[Admin UI<br/>React + Vite + TanStack Query]
  end
  Apps[Kids' apps] -- "GET /public/:tenant/home?country=" --> API
  UI -- "/api/* (HttpOnly cookie)" --> API
  subgraph API[Express API]
    MW[helmet · pino · JSON-only · cookie · requireAuth/requireRole]
    AUTH[auth]
    CONTENT[content]
    SCREEN[screen: draft · publish · rollback · versions · preview]
    PUBLIC[public + in-process cache]
    VIS[(visibility.ts<br/>the only availability rules)]
  end
  API --> DB[(MongoDB)]
  SCREEN --> VIS
  PUBLIC --> VIS
  CONTENT --> VIS
```

In development Vite proxies `/api` and `/public` to the API, so the admin UI and API share one
origin: the session cookie is first-party and no CORS is needed for admin routes.

## Layers (server)

| Layer | Responsibility |
|-------|----------------|
| `routes.ts` | Parse input with zod (`parseWith`), take the tenant from the session, call a service, send the DTO. No rules here. |
| `service.ts` | Business rules, Mongo queries. **Every function takes `tenantId` first and every filter contains it.** |
| `models/*` | Mongoose schema + indexes only. |
| `lib/` | `AppError` (error contract), `clock` (injectable now), `validate`, `logger`. |
| `modules/screen/visibility.ts` | The one definition of state / visibility / max-age. |

## Data model

| Collection | Fields | Indexes (and the query each serves) |
|------------|--------|--------------------------------------|
| `tenants` | `slug`, `name` | `{slug:1}` unique - public API resolves `/public/:tenant` |
| `users` | `email`, `passwordHash` (bcrypt), `role`, `tenantId` | `{email:1}` unique - login |
| `contents` | `tenantId`, `kind`, `title`, `imageUrl`, `countries[]`, `startsAt`, `endsAt\|null`, `archived` | `{tenantId:1,_id:-1}` - list newest-first + cursor; `{tenantId:1,kind:1,_id:-1}` - list filtered by kind. Lookups by id use `_id` with `tenantId` in the filter. |
| `screens` | one per tenant: `revision`, `rows[]`, `updatedBy`, `updatedAt`, `publishedRevision`, `versionSeq`, `liveRollbackOf` | `{tenantId:1}` unique - every draft/publish/rollback op; also makes the lazy create race-safe |
| `versions` | `tenantId`, `version`, `rows[]` (snapshot), `note`, `publishedBy`, `publishedAt`, `sourceRevision`, `rollbackOf` | `{tenantId:1,version:-1}` unique - live version (top 1), history list, rollback lookup; uniqueness = a version number can never be inserted twice |

**State is never stored.** `state` is computed from `archived/startsAt/endsAt` and "now" on every
read; the `state` list filter is translated into the equivalent Mongo predicate so cursor paging
stays correct.

Not indexed on purpose: the `state` range predicates and the case-insensitive title search. A
tenant library is hundreds of items, and both run after the `tenantId` prefix of the list index.
At larger scale: a lower-cased `titleSearch` field with a prefix index, or Atlas Search.

## Concurrency (all single-document atomic operations)

### Draft save - optimistic concurrency
```
findOneAndUpdate({ tenantId, revision: expectedRevision },
                 { $set: { rows, updatedBy, updatedAt }, $inc: { revision: 1 } })
```
The check is the filter, so check-and-write is one atomic step. Two saves from the same
revision: one matches, the other finds no document → `409 { currentRevision }`. The screen
document is created by an idempotent upsert (`ensureScreen`) guarded by the unique `tenantId`
index; the save itself never upserts (an upsert with a stale filter would try to insert a second
document).

### Publish - exactly one version per double-click
```
claim = findOneAndUpdate({ tenantId, revision: R, publishedRevision: { $ne: R } },
                         { $set: { publishedRevision: R, liveRollbackOf: null }, $inc: { versionSeq: 1 } })
```
- The winner receives the new `versionSeq` as its version number and inserts the immutable
  snapshot (`rows` come from the same atomic update, so they are exactly revision R's rows).
- Every other click fails the filter, re-reads: `revision ≠ R` → 409; `publishedRevision = R` →
  `200 { version: versionSeq, created: false }`.

### Rollback
Compare-and-swap on the counter: `{ tenantId, versionSeq: seen }` → `$inc versionSeq`,
`liveRollbackOf: V`, `publishedRevision: null`. A lost race re-reads; if `liveRollbackOf === V`
the other click already did it and that version is returned. The draft is not touched. Because
`publishedRevision` is cleared, publishing the current draft afterwards creates a new version.

### Live version
The live version is simply the highest version number for the tenant (publish and rollback both
append). No separate pointer to keep in sync.

**Known gap:** if the process dies between the claim and the snapshot insert, the counter has
advanced but no snapshot exists; the previous version simply stays live and the next publish
skips a number. A multi-document transaction (replica set) would close this; I chose not to
require a replica set for local runs.

## Public API and caching

1. Resolve tenant by slug → `TENANT_NOT_FOUND`. Load the highest version → `NOT_PUBLISHED`.
2. Load the referenced content **with `tenantId` in the filter** (a foreign id in a snapshot can
   never render), keep items that pass `isVisible(item, country, now)`, drop empty rows.
3. `max-age` = seconds until the earliest future `startsAt`/`endsAt` among this screen's
   non-archived items that apply to this country, **rounded down**, clamped to `[1, 60]`.
   Rounding down means a client cache always expires before the change, never after.
4. `ETag` = hash of the JSON body; `If-None-Match` (list, weak or `*`) → `304` with the same
   `Cache-Control`/`ETag`.
5. In-process cache keyed `tenantId:version:country`. It expires at the **exact** next boundary
   (the HTTP header has a 1 s floor, our cache does not), so a cached body can never show an item
   past its end. Publish/rollback change the key; content writes call `invalidateTenant`.
   Single-instance only - with several instances use Redis + pub/sub invalidation.

The public API has no `at` parameter (strict query schema → 400), so scheduled content cannot be
requested early. Only the authenticated admin preview accepts `at`.

## Security

- **Session:** HS256 JWT in an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie.
  Claims: user id, email, role, tenant id and slug. See README for why JWT over server sessions.
- **Tenant isolation:** tenant only from the verified cookie; `tenantId` in every filter;
  another tenant's id → 404 (indistinguishable from missing).
- **Roles:** `requireRole('publisher')` runs before body parsing, so an editor always gets 403.
- **Input:** zod strict objects (unknown fields → 400), simple query parser (no nested objects →
  no operator injection), search text is regex-escaped, ids validated as 24-hex.
- **CSRF:** SameSite=Lax + JSON-only bodies (a cross-site HTML form cannot send
  `application/json` without a CORS preflight, which we never allow on `/api`).
- **Login:** same error and same bcrypt work for unknown email and wrong password.
- **Headers:** helmet; `/api` responses are `Cache-Control: no-store`; logs redact cookies.

## Frontend

- `src/api` - typed `fetch` wrapper (`ApiError` with `code`/`details`), React Query hooks.
  Any 401 on an authenticated call fires `onSessionEnded` → cache cleared, redirect to `/login`.
- `src/app` - router (data router, required for `useBlocker`), `RequireSession` guard, shell
  showing email / company / role.
- `src/features/*` - one folder per page. The screen builder keeps a local copy of the draft
  in a reducer (`screenEditor.ts`); the server copy is never written back silently.
- `src/components/ui.tsx` - loading / empty / error states, `Field` (label + error wired with
  `aria-describedby`), focus-trapping `Modal`, `ConfirmDialog`, badges.
