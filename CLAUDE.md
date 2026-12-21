# CLAUDE.md - rules for AI assistants working in this repo

This file is the standing context given to Claude Code for every prompt in this project.
It is committed on purpose (the brief asks for any rules/context file to be in the repo).

## What this project is
Screen Builder: a multi-tenant admin + public API for kids' app home screens.
Tenants `sunny` and `orbit` share one deployment. Editors edit a draft screen, publishers
publish/roll back numbered versions, apps read the live screen via `GET /public/:tenant/home`.
The full contract is in `docs/API.md` and is checked by an external script: **follow it exactly**.

## Stack (do not swap)
- TypeScript strict everywhere. No `any` (use `unknown` + narrowing). No `@ts-ignore`.
- `server/`: Node + Express 5, zod for every input (body, query, params), Mongoose.
- `web/`: React + Vite, React Router (data router), TanStack Query. Plain CSS with tokens in `web/src/styles`.
- Tests: Vitest (+ Supertest on the server, Testing Library on the web).

## Non-negotiable rules (the grading is about these)
1. **Tenant isolation.** `tenantId` comes ONLY from `req.session` (set by `requireAuth`).
   Never read a tenant from URL, query or body on admin routes. Every repository/service
   function takes `tenantId` as its first argument and puts it in every Mongo filter.
   Another tenant's id is a `404 NOT_FOUND`, never a 403 (do not reveal existence).
2. **No read-then-write races.** Concurrency-sensitive writes are a single conditional
   `findOneAndUpdate` (filter includes the expected revision / sequence) or rely on a
   unique index. Never `find` → check in JS → `save`.
3. **Time is injected.** Use `now()` from `server/src/lib/clock.ts`, never `new Date()` /
   `Date.now()` in business logic, so tests can pin "exactly at the end time".
4. **Availability rule** lives in ONE place: `server/src/modules/screen/visibility.ts`.
   Visible ⇔ `!archived && (countries empty || includes country) && startsAt <= at < endsAt`.
   End is exclusive. State is computed, never stored.
5. **Errors** always go through `AppError` → `{ error: { code, message, details? } }`.
   Codes are the fixed set in `server/src/lib/errors.ts`. Do not invent new codes.
6. **Strict input.** zod schemas use `z.strictObject` so unknown fields (e.g. `tenant`) → 400.
7. Public API has **no date parameter**. Only the admin preview accepts `at`.
8. Frontend must handle loading / empty / error states, keyboard access and labelled inputs.

## Conventions
- Server layout: `modules/<feature>/{schemas,service,routes}.ts`. Routes are thin: parse →
  call service → send. Services hold the rules. Models hold schema + indexes only.
- API shapes are mapped by explicit `toDto` functions - never `res.json(mongooseDoc)`.
- Web layout: `src/features/<feature>/` for pages and feature components,
  `src/components/` for shared UI, `src/api/` for the typed client.
- Names: files `camelCase.ts`, React components `PascalCase.tsx`.
- Add or update a test with every behaviour change in the areas listed in rule 1-4.

## How to verify a change
```
npm run typecheck && npm test
```
Read the diff before accepting it. If a generated answer does read-then-write, re-prompt.
