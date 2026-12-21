# Screen Builder

A multi-tenant platform for running the home screen of kids' apps.

Several companies ("tenants") share one deployment. Each company has its own library of shows and
games, and each item can be limited to some countries and to a date window.

- **Editors** build the app's home screen out of rows and save it as a draft.
- **Publishers** publish the draft as a numbered version and can roll back to an older one.
- **The kids' apps** read the live screen from a fast, cached public API that never shows
  content that isn't live for them.

| | |
|---|---|
| **Language** | TypeScript (strict mode) on both server and web |
| **Backend** | Node.js, Express 5, zod validation |
| **Database** | MongoDB with Mongoose (embedded for local runs, or MongoDB Atlas) |
| **Frontend** | React 19, Vite, React Router, TanStack Query, hand-written CSS design system |
| **Auth** | Signed JWT in an HttpOnly session cookie |
| **Tests** | Vitest, Supertest (API), Testing Library (UI): 58 tests |

### Live deployment

| What | URL |
|---|---|
| Admin UI | https://aipxperts-practical-round-screenbui.vercel.app |
| Public API example | https://aipxperts-practical-round-screenbui.vercel.app/public/sunny/home?country=BR |
| Health check | https://aipxperts-practical-round-screenbui.vercel.app/health |

Sign in with any test account from [section 2](#2-test-accounts). The live app uses MongoDB Atlas.

---

## Table of contents

1. [Quick start](#1-quick-start)
2. [Test accounts](#2-test-accounts)
3. [Configuration](#3-configuration)
4. [Features](#4-features)
5. [Project structure](#5-project-structure)
6. [Architecture](#6-architecture)
7. [Data model and indexes](#7-data-model-and-indexes)
8. [Availability rules](#8-availability-rules)
9. [Concurrency: safe saves, double-click-safe publish and rollback](#9-concurrency-safe-saves-double-click-safe-publish-and-rollback)
10. [Public API and caching (how max-age is computed)](#10-public-api-and-caching-how-max-age-is-computed)
11. [Security and session choice](#11-security-and-session-choice)
12. [API reference](#12-api-reference)
13. [Testing](#13-testing)
14. [Scripts](#14-scripts)
15. [Trade-offs](#15-trade-offs)
16. [What was cut](#16-what-was-cut)
17. [Known bugs and limitations](#17-known-bugs-and-limitations)
18. [With one more day](#18-with-one-more-day)
19. [Deployment notes](#19-deployment-notes)
20. [Troubleshooting](#20-troubleshooting)
21. [Submission details](#21-submission-details)

---

## 1. Quick start

**Requirements:** Node.js 20.19 or newer. Nothing else: MongoDB runs embedded through
`mongodb-memory-server` unless you point the app at your own database.

```bash
npm install     # 1. install all workspaces
npm run seed    # 2. wipe and load the sample data (3 users, 15 content items, 2 companies)
npm run dev     # 3. start the API and the admin UI together
```

| What | URL |
|---|---|
| Admin UI | http://localhost:5173 |
| API base URL | http://localhost:4000 |
| Public API example | http://localhost:4000/public/sunny/home?country=BR |
| Health check | http://localhost:4000/health |

```bash
npm test        # run all backend and frontend tests
```

Some things to know about the first run:

- **First run downloads MongoDB:** the first API start (or test run) downloads the `mongod`
  binary once (about 170 MB) into `~/.cache/mongodb-binaries`.
- **Data survives restarts:** the embedded database keeps its files in `.data/mongo`, so data
  survives restarts.
- **Seeding while the API runs:** `npm run seed` works with the API running (it connects to the
  same embedded database) or stopped (it starts the database itself).
- **Proxy:** the UI dev server proxies `/api` and `/public` to the API, so the browser sees one
  origin and the session cookie is first-party.

---

## 2. Test accounts

All passwords are `Passw0rd!` (test values only). They are created by `npm run seed`.

| Email | Role | Company |
|---|---|---|
| `editor@sunny.test` | editor | sunny (Sunny TV) |
| `publisher@sunny.test` | publisher | sunny (Sunny TV) |
| `publisher@orbit.test` | publisher | orbit (Orbit Maths) |

- **Editor:** manages content and edits the draft screen.
- **Publisher:** everything an editor can do, plus publish and roll back. There is no separate
  admin role.

Sample data facts that are useful for a demo:

- "Mia's Garden" is Brazil only.
- "Dino Dig" is US and GB only.
- "Bubble Band" and "Lost Puppy" have expired.
- "Space Bakers" starts in 5 days.

All dates are relative to the moment you seed.

---

## 3. Configuration

Every setting is optional. The server reads, in this order:

1. Real environment variables (always win).
2. `server/.env`
3. `.env.local` at the repo root.
4. `.env` at the repo root.

All `.env*` files are git-ignored except `server/.env.example`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4000` | API port |
| `MONGODB_URI` | empty | Empty means the embedded MongoDB. Set it to use Docker, Atlas, etc. |
| `MONGODB_DB` | `screen-builder` | Database name used with `MONGODB_URI` (Atlas URIs often have none) |
| `JWT_SECRET` | dev value | Session signing secret. **Required in production** (32+ chars) |
| `SESSION_TTL_HOURS` | `8` | Session lifetime |
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `LOG_LEVEL` | `info` | pino log level |

Example for MongoDB Atlas (`.env.local` at the repo root):

```bash
MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net"
MONGODB_DB="screen-builder"
```

Tests never read these files: every test file starts its own throw-away in-memory MongoDB.

---

## 4. Features

### Authentication and tenancy
- **Login, logout and "who am I":** the session is an HttpOnly cookie.
- **Tenant source:** the company comes **only** from the session, never from the URL or the
  request body.
- **Wrong credentials:** a wrong email and a wrong password get exactly the same error.
- **Server-side checks:** every admin route checks the session. Publish and rollback also check
  the role on the server.

### Content library
- **Fields:** shows and games have a title, an https image URL, countries, a start date and an
  optional end date.
- **State:** computed on every read, never stored. It is one of `archived`, `scheduled`,
  `expired` or `live`.
- **Listing:** filters by kind and state, a debounced case-insensitive title search (plain text,
  not a pattern), and "load more" cursor pagination.
- **"New content" form:** checks every rule in the browser and shows server errors next to the
  right field.
- **Archive / Restore:** one click from the table.

### Screen builder
- **Rows:**
  - A screen is up to 20 rows.
  - A **hero** row holds big banners, at most 5 items.
  - A **rail** row is a strip of tiles, at most 30 items.
- **Editing:** add, rename, delete and reorder rows, and switch between hero and rail.
- **Items:** add them with a search picker, then reorder or remove them.
- **Live badges:** items that are not live right now show a badge.
- **Saving:** every save sends the revision it started from.
- **Conflict:** if someone else saved in between, the user is told and offered a reload. Their
  work is never overwritten silently, and they cannot force a save.
- **Unsaved changes:** the user is warned before leaving the page or closing the tab.

### Preview
- **Options:** pick draft or published, a country, and "right now" or any date and time.
- **Result:** rendered like the app: hero rows as big banners, rails as strips, with an empty
  state.

### Publish and rollback (publisher only)
- **Publishing:**
  - An optional note.
  - A double click creates exactly one version.
  - Editors see the button disabled, with the reason written next to it.
- **Version history:** a live badge, who published and when, and rollback markers.
- **Rollback:** asks "are you sure?" and then creates a **new** version with the old rows. The
  draft is not changed.

### Public API for the apps
- **Request:** `GET /public/:tenant/home?country=BR`. No login.
- **What it returns:** only items that are live for that country right now. Rows that end up
  empty are dropped.
- **Caching:** `Cache-Control: public, max-age=N`, an `ETag`, and `304 Not Modified` support.

### Everywhere in the UI
- **States:** loading, empty and error states on every screen.
- **Layout:** works at 1,280 px wide.
- **Accessibility:**
  - Every input has a label.
  - Everything is reachable with the keyboard.
  - Dialogs trap focus and close on Escape.
  - There is a "skip to content" link.
- **Header:** always shows email, company and role.
- **Session end:** if the session ends, the user is sent back to login.

---

## 5. Project structure

npm workspaces monorepo with two packages.

```
.
├── api/index.js                    Vercel serverless entry (wraps the Express app)
├── vercel.json                     Vercel build, output and routing config
├── server/                         Express API
│   ├── seed-data.json              sample users and content (relative dates)
│   ├── src/
│   │   ├── app.ts                  middleware and route mounting
│   │   ├── server.ts               boot, graceful shutdown
│   │   ├── config/env.ts           env loading and validation (fails fast)
│   │   ├── db/connect.ts           MONGODB_URI or embedded MongoDB, index sync
│   │   ├── lib/                    errors (API error contract), clock, validation, logger
│   │   ├── middleware/             auth (session, roles), error handling, JSON-only bodies
│   │   ├── models/                 Mongoose schemas and indexes
│   │   ├── modules/
│   │   │   ├── auth/               login, logout, me
│   │   │   ├── content/            list, get, create, patch/archive
│   │   │   ├── screen/             draft, publish, rollback, versions, preview,
│   │   │   │                       render.ts and visibility.ts (all availability rules)
│   │   │   └── public/             public home endpoint and its cache
│   │   └── seed/seed.ts            npm run seed
│   └── test/                       API tests (Supertest) with in-memory MongoDB
├── web/                            React admin UI
│   └── src/
│       ├── api/                    typed fetch client, React Query hooks, wire types
│       ├── app/                    router, session guard, app shell (header and nav)
│       ├── components/ui.tsx       shared UI: states, Field, Modal, ConfirmDialog, badges
│       ├── features/               auth, content, screen, preview, publish
│       ├── styles/global.css       design tokens and components
│       └── test/                   test setup and helpers
├── docs/
│   ├── ARCHITECTURE.md             deeper design notes and diagram
│   ├── API.md                      endpoint reference
│   └── PLAN.md                     build plan and priorities
├── CLAUDE.md, .claude/skills/      AI assistant rules and skills used during development
└── prompt.md                       AI prompt history (required by the brief)
```

Server code follows one pattern per feature: `schemas.ts` (zod input), `service.ts` (rules and
queries, always taking `tenantId` first) and `routes.ts` (thin: parse, call the service, send).

---

## 6. Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Admin UI<br/>React + Vite + TanStack Query]
  end
  Apps[Kids' apps] -- "GET /public/:tenant/home?country=" --> API
  UI -- "/api/* with HttpOnly cookie" --> API
  subgraph API[Express API]
    MW[helmet, logging, JSON-only, session, roles]
    AUTH[auth]
    CONTENT[content]
    SCREEN[draft, publish, rollback, versions, preview]
    PUBLIC[public API + in-process cache]
    VIS[(visibility.ts<br/>the only availability rules)]
  end
  API --> DB[(MongoDB)]
  CONTENT --> VIS
  SCREEN --> VIS
  PUBLIC --> VIS
```

Request flow for an admin call:

1. `requireAuth` verifies the JWT in the cookie and puts `{ userId, email, role, tenantId }` on
   the request.
2. Publisher-only routes then run `requireRole('publisher')`, **before** the body is read, so an
   editor always gets 403.
3. The route validates input with a strict zod schema. Unknown fields are a 400.
4. The service runs a query that always includes `tenantId` in the filter.
5. The response is mapped by an explicit DTO function, never a raw database document.
6. Any thrown `AppError` becomes `{ "error": { "code", "message", "details" } }`.

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 7. Data model and indexes

| Collection | Main fields |
|---|---|
| `tenants` | `slug`, `name` |
| `users` | `email`, `passwordHash` (bcrypt), `role`, `tenantId` |
| `contents` | `tenantId`, `kind`, `title`, `imageUrl`, `countries[]`, `startsAt`, `endsAt` (or null), `archived` |
| `screens` | one per tenant: `revision`, `rows[]`, `updatedBy`, `updatedAt`, `publishedRevision`, `versionSeq`, `liveRollbackOf` |
| `versions` | `tenantId`, `version`, `rows[]` (immutable snapshot), `note`, `publishedBy`, `publishedAt`, `sourceRevision`, `rollbackOf` |

Every index and the query it serves:

| Collection | Index | Why |
|---|---|---|
| tenants | `{ slug: 1 }` unique | The public API finds the tenant by its slug |
| users | `{ email: 1 }` unique | Login looks users up by email |
| contents | `{ tenantId: 1, _id: -1 }` | Content list: tenant scoped, newest first, cursor on `_id` |
| contents | `{ tenantId: 1, kind: 1, _id: -1 }` | The same list filtered by kind |
| screens | `{ tenantId: 1 }` unique | Every draft, publish and rollback update targets this one document; also makes first-time creation race-safe |
| versions | `{ tenantId: 1, version: -1 }` unique | Live version (top 1), history list, rollback lookup. Uniqueness means a version number can never exist twice |

Design notes:

- **State is never stored.** It is computed from `archived`, `startsAt`, `endsAt` and "now".
  The `state` list filter is translated into the same rule as a MongoDB query, so cursor paging
  stays correct.
- **The live version is the highest version number.** Publish and rollback both append a new
  version, so there is no separate "live" pointer to keep in sync.
- **Lookups by id** use the default `_id` index with `tenantId` added to the filter, so another
  company's id behaves exactly like a missing one.
- **Not indexed on purpose:** the state date ranges and the case-insensitive title search. They
  run after the `tenantId` prefix on a library of hundreds of items. At larger scale I would add
  a normalised search field or Atlas Search.

---

## 8. Availability rules

All rules live in one file: `server/src/modules/screen/visibility.ts`.

```
visible(item, country, at)  =  not archived
                               AND (countries is empty OR country is in countries)
                               AND startsAt <= at < endsAt      (no endsAt means no end)
```

- **The end is exclusive:** at exactly `endsAt` the item is gone.
- **State order:** `archived` first, then `expired` (end is now or earlier), then `scheduled`
  (start is in the future), otherwise `live`.
- **Injected clock:** business code reads the time through `server/src/lib/clock.ts`, so tests
  can pin the clock to the exact millisecond of a start or end.

---

## 9. Concurrency: safe saves, double-click-safe publish and rollback

Every write that two people, or a double click, can trigger at the same time is **one atomic
MongoDB update with the check inside the filter**. There is no "read, check in code, then write"
anywhere.

### Saving the draft (409 on conflict)

```js
findOneAndUpdate(
  { tenantId, revision: expectedRevision },               // the check is the filter
  { $set: { rows, updatedBy, updatedAt }, $inc: { revision: 1 } }
)
```

- **Two saves from the same revision:** MongoDB applies single-document updates one at a time.
  The first matches; the second no longer matches and gets
  `409 REVISION_CONFLICT { currentRevision }`. Exactly one save wins, never both.
- **Creating the screen document:** an idempotent upsert guarded by the unique `tenantId` index.
  The save itself never upserts, because an upsert with a stale filter would try to insert a
  second document.

### Publish: exactly one version per double click

```js
findOneAndUpdate(
  { tenantId, revision: R, publishedRevision: { $ne: R } },     // "R is current and not live yet"
  { $set: { publishedRevision: R }, $inc: { versionSeq: 1 } }    // mark live and take a number
)
```

- **The winning click:** gets the new `versionSeq` as its version number and inserts the
  snapshot. The rows come from the same atomic update, so they are exactly revision R.
- **Every other click:** its update matches nothing, so it re-reads:
  - The draft has moved past R: `409`.
  - R is already live: `200 { version, created: false }`, the same version number.
- **Tests:** these fire 5 publishes in parallel and check exactly one `201`, four `200` with the
  same number, and exactly one stored version.

### Rollback

- **The update:** a compare-and-swap on the version counter. The filter is
  `{ tenantId, versionSeq: <value we read> }`, and the update increments it and records
  `liveRollbackOf: V`.
- **A lost race:** the request re-reads. If the screen is already a rollback of V, it returns
  that version, so a double click creates one version.
- **The draft:** untouched. `publishedRevision` is cleared, so publishing the draft again
  afterwards creates a new version.

The UI also disables these buttons while a request is running, but that is a courtesy. The
server is the guarantee.

---

## 10. Public API and caching (how max-age is computed)

`GET /public/:tenant/home?country=BR`

1. **Find the tenant** by slug. If it doesn't exist: `404 TENANT_NOT_FOUND`.
2. **Load the live version** (the highest number). If there is none: `404 NOT_PUBLISHED`.
3. **Load the referenced items** with `tenantId` in the filter, so a foreign id can never render.
4. **Filter and shape the rows:** keep items visible for this country right now, drop rows that
   end up empty, and return `{ tenant, version, country, rows }`. Each row item is
   `{ id, kind, title, imageUrl }`.

**max-age.** Take the items on this screen that are not archived and apply to this country. Find
the earliest `startsAt` or `endsAt` that is still in the future:

```
max-age = clamp( floor((nextBoundary - now) / 1 second), 1, 60 )
max-age = 60 when no boundary is coming
```

- **Rounding down:** the app's cache always expires just *before* the change, never after it.
- **Server cache:** an in-process cache keyed by `tenantId:version:country`.
  - It expires at the **exact** boundary time. The HTTP header must be at least 1 second, but
    the server cache has no such floor, so it can never serve an item past its end.
  - A publish or rollback changes the key by itself; content edits clear the tenant's entries.
- **ETag:** a hash of the response body. A matching `If-None-Match` (a list, a weak tag or `*`)
  returns `304` with the same caching headers.
- **No date parameter:** the public API rejects `at`, so scheduled content cannot be requested
  early. Only the logged-in admin preview accepts a date.

---

## 11. Security and session choice

### Why a signed JWT in an HttpOnly cookie

The cookie `sb_session` holds an HS256-signed JWT with the user id, email, role, tenant id and
tenant slug.

- **Cookie flags:** `HttpOnly`, `SameSite=Lax`, `Secure` in production; it expires after 8
  hours.
- **Why:**
  - It is stateless: there is no session store to run, scale or clean up.
  - Every request knows the tenant and role without a database lookup.
- **Trade-off:** logout clears the cookie, but a token copied before logout stays valid until it
  expires. Because JavaScript cannot read the cookie, that is hard to do. If instant revocation
  were required, I would switch to server-side sessions in MongoDB or add a deny list.

### Other protections
| Risk | Protection |
|---|---|
| Cross-company access | Tenant only from the verified cookie; `tenantId` in every query; another company's id returns 404 |
| Role bypass | Role checked on the server, before the body is parsed |
| Bad or extra input | Strict zod schemas: unknown fields (for example `tenant`) are a 400 |
| NoSQL operator injection | Simple query parser (no nested objects), ids validated as 24 hex characters |
| Regex injection in search | Search text is escaped, so it is always plain text |
| CSRF | `SameSite=Lax` cookie and JSON-only request bodies |
| User enumeration | Same error and same bcrypt work for unknown email and wrong password |
| Leaky caches | Admin responses send `Cache-Control: no-store` |
| Secrets in logs | Cookies and passwords are redacted; the database URI is never logged |
| Common web attacks | `helmet` security headers, 200 KB body limit |

---

## 12. API reference

All errors have one shape:

```json
{ "error": { "code": "REVISION_CONFLICT", "message": "Someone else changed the screen.", "details": { "currentRevision": 4 } } }
```

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad input, unknown field, bad query value (`details.fields` maps field to message) |
| 400 | `UNKNOWN_CONTENT` | A row uses an item that is not in this company or is archived (`details.ids`) |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password (identical for both) |
| 401 | `UNAUTHENTICATED` | No valid session |
| 403 | `FORBIDDEN` | An editor tried to publish or roll back |
| 404 | `NOT_FOUND` | Does not exist, malformed id, or belongs to another company |
| 404 | `TENANT_NOT_FOUND`, `NOT_PUBLISHED` | Public API only |
| 409 | `REVISION_CONFLICT` | `details.currentRevision` holds the current revision |

| Endpoint | Result |
|---|---|
| `POST /api/auth/login` `{ email, password }` | `200 { email, role, tenant }` and sets the cookie |
| `POST /api/auth/logout` | `204`, clears the cookie |
| `GET /api/auth/me` | `200 { email, role, tenant }` or `401` |
| `GET /api/content?kind=&state=&q=&limit=&cursor=` | `200 { items, nextCursor }`, newest first, limit 1 to 100 (default 50) |
| `GET /api/content/:id` | `200` item, or `404` |
| `POST /api/content` | `201` item |
| `PATCH /api/content/:id` | `200` item (edit fields or `archived`) |
| `GET /api/screen/draft` | `200 { revision, rows, publishedRevision, updatedBy, updatedAt }` |
| `PUT /api/screen/draft` `{ expectedRevision, rows }` | `200` draft with revision + 1, or `409`, or `400 UNKNOWN_CONTENT` |
| `GET /api/screen/preview?source=&country=&at=` | `200 { source, country, at, rows }` |
| `POST /api/screen/publish` `{ expectedRevision, note? }` | `201 { version, created: true }`, already live `200 { version, created: false }`, `409`, `403` |
| `GET /api/screen/versions` | `200 { items: [{ version, note, publishedBy, publishedAt, rollbackOf, rowCount, live }] }` |
| `POST /api/screen/rollback` `{ version }` | `201 { version }`, `404`, `403` |
| `GET /public/:tenant/home?country=BR` | `200 { tenant, version, country, rows }` with caching headers, or `304` |

Request bodies, validation rules and example shapes: [docs/API.md](docs/API.md).

Try it with curl:

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -X POST http://localhost:4000/api/auth/login \
  -d '{"email":"publisher@sunny.test","password":"Passw0rd!"}'

curl -b cookies.txt http://localhost:4000/api/content?state=live
curl -i "http://localhost:4000/public/sunny/home?country=BR"
```

---

## 13. Testing

```bash
npm test                   # everything
npm test -w server         # API only
npm test -w web            # UI only
```

**Backend (53 tests, `server/test/`)**, each file with its own in-memory MongoDB:

| Area | What is proven |
|---|---|
| Company isolation | Another company's content returns 404 on read and on archive; lists only show your company; a `tenant` field in the body is rejected; a draft using another company's item gets `UNKNOWN_CONTENT` |
| Safe saving | A stale save gets 409 with `currentRevision`; 6 parallel saves give exactly one 200; two first-ever saves give one 200 and one 409 |
| Publish | 5 parallel publishes create exactly one version; republishing the live revision returns the same version; an old revision gets 409; an editor gets 403 |
| Rollback | Creates a new version with the old rows; the draft is unchanged; a double click creates one version; an unknown version gets 404 |
| Public rules | Country, archived, scheduled and expired items are filtered; start is inclusive; **exactly at the end time the item is gone**; empty rows are dropped |
| Caching | max-age per country, the 1 and 60 second clamps, rounding down, ETag and 304, cache cleared on content change, server cache expiring at the exact boundary |
| Auth | HttpOnly cookie, identical errors for bad email and bad password, tampered cookie, logout |
| Validation | Every content and row rule, bad query values, unknown fields, non-JSON bodies |

**Frontend (5 tests, Vitest and Testing Library)**

| Test | What is proven |
|---|---|
| `ContentForm.test.tsx` | Browser validation shows errors next to each field and makes no request; end before start is rejected; server field errors land next to the right field |
| `ScreenBuilderPage.test.tsx` | A 409 on save shows "Someone else changed the screen.", keeps the user's edits visible, blocks a forced save, and reloads the latest draft on request; empty state for a new company |

---

## 14. Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (watch mode) and UI dev server together |
| `npm run seed` | Wipe and reload the sample data |
| `npm test` | All tests |
| `npm run typecheck` | TypeScript check of both packages |
| `npm run build` | Production build: `server/dist` and `web/dist` |
| `npm start -w server` | Run the built API (`node dist/server.js`) |

---

## 15. Trade-offs

- **Embedded MongoDB for local runs:** the project runs with 3 commands and no Docker. It is not
  a replica set, so I used single-document atomic updates instead of multi-document transactions.
- **Library loaded into the builder:** the builder pages through the library (100 at a time) to
  show titles and badges for row items. That's fine for hundreds of items; a batch "get by ids"
  endpoint would be better at scale. I didn't add one, to keep the API contract exactly as
  specified.
- **Validation rules exist twice:** the browser has a copy of the server's rules so errors show
  instantly. The server stays the authority. A shared schema package would remove the copy.
- **In-process public cache:** fast and simple, but each instance has its own copy. HTTP caching
  (max-age and ETag) already works across instances; Redis with pub/sub invalidation would be
  the next step.
- **Regex title search:** case-insensitive and fine at this size.

---

## 16. What was cut

- **Editing content in the UI:** the API (`PATCH`) is implemented and tested, but the table only
  offers Archive and Restore.
- **Drag and drop:** reordering uses up and down buttons, which the brief allows.
- **Not built:** login rate limiting, an audit log, and cache invalidation across multiple
  instances.

---

## 17. Known bugs and limitations

- **Skipped version number:** if the API process crashes between taking a version number and
  saving the snapshot, that number is skipped. The previous version simply stays live, so apps
  are not affected. A transaction would close this gap.
- **No merge after a conflict:** after a 409 the user can only reload, which discards their
  unsaved edits.
- **Time zone:** dates are entered in the browser's local time zone (sent to the API as UTC).
  There is no time zone picker.
- **Old token after logout:** see the session trade-off above.

---

## 18. With one more day

- A shared schema package used by both server and web.
- MongoDB transactions (replica set via Docker Compose) for publish and rollback.
- A content edit form, drag and drop, and a batch content lookup endpoint.
- Playwright end-to-end tests for the full demo flow and a CI workflow.
- Login rate limiting and a Redis-backed public cache.

---

## 19. Deployment notes

### Live on Vercel

The app is deployed as **one Vercel project**: https://aipxperts-practical-round-screenbui.vercel.app

- **The UI:** the built React app (`web/dist`) is served from Vercel's CDN.
- **The API:** the same Express app runs as a serverless function (`api/index.js`).
- **Routing (`vercel.json`):** `/api/*`, `/public/*` and `/health` go to the function;
  every other path serves `index.html`, so deep links like `/screen` work.
- **One domain:** the UI and the API share a domain, so the session cookie stays first-party.
  It is `Secure` in production, which Vercel's HTTPS provides.
- **Database connection:** opened once per function instance and reused by later requests. If
  the database is unreachable the API answers `503`, and the next request tries again.
- **Public API caching:** the response's `Cache-Control: public, max-age=N` is also honoured by
  Vercel's edge cache (`x-vercel-cache` header), so apps get CDN caching for free. The same
  max-age rule applies: an edge copy never lives past the next start or end time.

Production environment variables (set in Vercel, never in the repo):

| Variable | Value |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string (marked sensitive) |
| `MONGODB_DB` | `screen-builder` |
| `JWT_SECRET` | random 48-byte secret (marked sensitive) |
| `MONGOMS_DISABLE_POSTINSTALL` | `1` (skip the local-only MongoDB download during the build) |

In production the API refuses to start without `MONGODB_URI`; it never falls back to the
embedded development database.

### Deploying again

```bash
npm i -g vercel        # once
vercel login           # once
vercel link            # once per machine: choose the existing project
vercel deploy --prod   # build and deploy
```

MongoDB Atlas must allow Vercel's servers to connect: **Network Access, Allow access from
anywhere (0.0.0.0/0)**. Vercel functions do not have fixed IP addresses.

### Deploying anywhere else

- **Build:** `npm run build`. Run the API with `npm start -w server` and serve `web/dist` as
  static files.
- **Settings:** set `NODE_ENV=production`, `JWT_SECRET`, `MONGODB_URI` and `MONGODB_DB`.
- **Same domain:** serve the UI and the API on the same domain (or behind one reverse proxy) so
  the cookie stays first-party.
- **Public endpoint:** `/public/*` sends `Access-Control-Allow-Origin: *` so apps on any
  origin can read it.

---

## 20. Troubleshooting

| Problem | Fix |
|---|---|
| `command not found: node` | Open a new terminal, or run `source ~/.zshrc` |
| First start is slow | The MongoDB binary is downloading once (about 170 MB) |
| Port 27018 already in use | Another embedded MongoDB is running: stop the old `npm run dev`, or use it (seed connects to it) |
| Cannot reach Atlas | Add your IP address to the Atlas "Network Access" list |
| Live API answers 503 | Vercel cannot reach Atlas: allow 0.0.0.0/0 in Atlas Network Access and check `MONGODB_URI` in Vercel |
| Logged out unexpectedly | The session lasts 8 hours (`SESSION_TTL_HOURS`) |

---

## 21. Submission details

- **Full session recording:** https://screenrec.com/share/xzAE1UZteK
- **Start time:** 2026-12-21 12:05 PM IST
- **End time:** 2026-12-21 12:55 PM IST
- **AI usage:** every prompt, what came back, and what was changed is in
  [prompt.md](prompt.md). The rules and skills given to the AI are in [CLAUDE.md](CLAUDE.md) and
  [.claude/skills/](.claude/skills/).
