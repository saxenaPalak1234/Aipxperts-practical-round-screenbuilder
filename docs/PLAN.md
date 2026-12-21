# Implementation plan

Order follows the brief's priority list, so if time runs out the most important parts exist.

| # | Phase | Done when |
|---|-------|-----------|
| 0 | Repo, workspaces, CLAUDE.md, skills, plan | `npm install` works, rules committed |
| 1 | Backend core: env, DB (embedded Mongo with persistent dir), errors, validation, clock, models + indexes, seed | `npm run seed` loads 3 users / 15 items / 2 tenants |
| 2 | Auth + tenancy: login/logout/me, JWT in HttpOnly cookie, `requireAuth`, `requireRole` | wrong email == wrong password; 401 shapes |
| 3 | Content API: list (filters, safe search, cursor), get, create, patch/archive | isolation test passes |
| 4 | Draft: GET/PUT with atomic optimistic revision, row rules, UNKNOWN_CONTENT | stale save → 409, parallel saves → one 409 |
| 5 | Publish / versions / rollback, idempotent on double-click | parallel publish → exactly one version |
| 6 | Visibility + public API + max-age + ETag/304 + in-process cache; admin preview | boundary tests incl. exactly-at-end |
| 7 | Web: shell, login, session handling, content table + form | form validation test |
| 8 | Web: screen builder (rows, picker, reorder, save, 409 flow, unsaved guard) | 409 test |
| 9 | Web: preview, publish + versions + rollback | manual demo flow works |
| 10 | Docs: README, API.md, ARCHITECTURE.md, prompt.md | all README sections from the brief present |

## Key design decisions (details in ARCHITECTURE.md)
- **One screen document per tenant** (unique `tenantId`) holds draft rows, `revision`,
  `publishedRevision`, `versionSeq`. All race-prone writes are conditional updates on it.
- **Versions are immutable snapshots**; live = the highest version number. Rollback appends.
- **Session**: signed JWT (HS256) in an HttpOnly, SameSite=Lax cookie. Stateless, simple to
  scale; trade-off (no server-side revoke before expiry) documented.
- **Public cache**: HTTP (`Cache-Control` + `ETag`/304) plus an in-process cache keyed by
  `tenantId:liveVersion:country`, expiring at the computed max-age and cleared on writes.

## Explicitly cut / deferred
- Content edit form in the UI (API PATCH exists; UI has archive/unarchive only).
- Rate limiting on login, audit log, multi-instance cache invalidation (pub/sub).
- Drag-and-drop reordering (up/down buttons per the brief).
