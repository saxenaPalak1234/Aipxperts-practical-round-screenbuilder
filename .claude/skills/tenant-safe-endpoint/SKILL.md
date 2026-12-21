---
name: tenant-safe-endpoint
description: Use when adding or changing any admin API endpoint in server/ - the checklist that keeps tenant isolation, validation, roles and the error contract correct.
---

# Adding a tenant-safe admin endpoint

Follow every step; the external check script and graders test exactly these properties.

1. **Route** in `server/src/modules/<feature>/routes.ts`, mounted behind `requireAuth`.
   - Publisher-only actions add `requireRole('publisher')` BEFORE body parsing so an editor
     always gets `403 FORBIDDEN`, even with a bad body.
2. **Parse input** with a zod schema from `schemas.ts` via `parseBody` / `parseQuery` /
   `parseParams` (`server/src/lib/validate.ts`). Use `z.strictObject` → unknown fields are
   `400 VALIDATION_ERROR` with `details.fields`.
3. **Tenant** = `req.session.tenantId`. Pass it as the first argument to the service.
   Never accept `tenant` / `tenantId` from the client.
4. **Service** puts `tenantId` in every filter, including lookups by `_id`:
   `Model.findOne({ _id, tenantId })`. A malformed ObjectId → `404 NOT_FOUND`
   (use `toObjectIdOrNull`).
5. **Writes** that can race use one conditional atomic update (see the
   `atomic-concurrency` skill).
6. **Response**: map through a `toDto` function. Status codes exactly as in `docs/API.md`.
7. **Cache**: if the change affects what the public API returns, call
   `publicCache.invalidateTenant(tenantId)`.
8. **Test**: add a Supertest case proving tenant B gets 404 for tenant A's resource.
