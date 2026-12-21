# API reference

Base URL (local): `http://localhost:4000` (also proxied at `http://localhost:5173`).
All bodies are JSON. Admin routes (`/api/*` except login/logout) need the `sb_session` cookie.

## Errors
```json
{ "error": { "code": "REVISION_CONFLICT", "message": "Someone else changed the screen.", "details": { "currentRevision": 4 } } }
```
| Status | Code | When |
|--------|------|------|
| 400 | `VALIDATION_ERROR` | bad input, unknown field, bad query value. `details.fields` maps `path → message` |
| 400 | `UNKNOWN_CONTENT` | a row uses an item not in this company or archived; `details.ids` |
| 401 | `INVALID_CREDENTIALS` | wrong email or password (identical for both) |
| 401 | `UNAUTHENTICATED` | no valid session |
| 403 | `FORBIDDEN` | editor tried to publish / roll back |
| 404 | `NOT_FOUND` | missing, malformed id, or another company's resource |
| 404 | `TENANT_NOT_FOUND` / `NOT_PUBLISHED` | public API only |
| 409 | `REVISION_CONFLICT` | `details.currentRevision` |
| 500 | `INTERNAL_ERROR` | unexpected (logged) |

## Endpoints
| Method & path | Body / query | Success |
|---------------|--------------|---------|
| `POST /api/auth/login` | `{ email, password }` | `200 { email, role, tenant }` + cookie |
| `POST /api/auth/logout` | - | `204`, cookie cleared |
| `GET /api/auth/me` | - | `200 { email, role, tenant }` or 401 |
| `GET /api/content` | `kind=show\|game`, `state=archived\|scheduled\|expired\|live`, `q` (plain text, case-insensitive), `limit=1..100` (default 50), `cursor` | `200 { items, nextCursor }` newest first; `nextCursor: null` on last page |
| `GET /api/content/:id` | - | `200 item` |
| `POST /api/content` | `{ kind, title, imageUrl, availability: { countries?, startsAt, endsAt? } }` | `201 item` |
| `PATCH /api/content/:id` | any subset of the above + `archived` | `200 item` |
| `GET /api/screen/draft` | - | `200 { revision, rows, publishedRevision, updatedBy, updatedAt }` (new company: `revision 0, rows []`) |
| `PUT /api/screen/draft` | `{ expectedRevision, rows }` | `200 draft` (revision + 1) · 409 · 400 `UNKNOWN_CONTENT` |
| `GET /api/screen/preview` | `source=draft\|published` (default draft), `country` (required), `at` (ISO, default now) | `200 { source, country, at, rows }` |
| `POST /api/screen/publish` | `{ expectedRevision, note? }` | `201 { version, created: true }` · already live → `200 { version, created: false }` · 409 · 403 |
| `GET /api/screen/versions` | - | `200 { items: [{ version, note, publishedBy, publishedAt, rollbackOf, rowCount, live }] }` newest first |
| `POST /api/screen/rollback` | `{ version }` | `201 { version }` (new number) · 404 · 403 |
| `GET /public/:tenant/home` | `country` (required, 2 letters) | `200 { tenant, version, country, rows }` + `Cache-Control: public, max-age=N`, `ETag`; `304` on match |

## Shapes
Content item:
```json
{ "id": "6650…", "kind": "show", "title": "Mia's Garden",
  "imageUrl": "https://picsum.photos/seed/mia-s-garden/400/225",
  "availability": { "countries": ["BR"], "startsAt": "2026-12-08T10:00:00.000Z", "endsAt": null },
  "archived": false, "state": "live" }
```
Rules: `kind` show|game · `title` 1-120 · `imageUrl` https only · `countries` 2-letter upper-case,
≤ 50, no repeats, `[]` = all · `endsAt` after `startsAt` or `null` (end is exclusive).

Row: `{ "id": "featured", "title": "Featured", "layout": "hero", "items": ["<id>"] }` -
`id` 1-40 unique in the screen · `title` 1-80 · `items` 1-30 unique ids, hero ≤ 5 · ≤ 20 rows.

Public row item: `{ id, kind, title, imageUrl }`.
