---
name: frontend-feature
description: Use when building or changing a page or component in web/ - states, accessibility, API usage and test conventions for the admin UI.
---

# Building a web feature

1. **Data** via TanStack Query hooks in `src/api/hooks.ts`; the fetch wrapper `src/api/client.ts`
   throws `ApiError { status, code, details }`. A 401 anywhere triggers the global
   "session ended" handler which clears the cache and routes to `/login`.
2. **Every data view renders four states**: loading (`<Spinner/>` or skeleton), error
   (`<ErrorState onRetry/>`), empty (`<EmptyState/>`), and data.
3. **Forms**: every input has a `<label htmlFor>`; errors render in the field's
   `aria-describedby` element with `role="alert"`. Server `details.fields` map onto the same
   field slots as client-side checks.
4. **Keyboard**: only native `<button>`, `<a>`, `<input>`, `<select>`; dialogs trap focus and
   close on Escape (use `<Modal/>`). Visible `:focus-visible` outlines stay on.
5. **Role-aware UI**: use `useSession().role`. Disabled actions must say why
   (text next to the button, not only a tooltip).
6. **Mutations that can double-fire** (publish, rollback, save) disable their button while
   `isPending` AND are safe on the server - the UI guard is a courtesy, not the protection.
7. Layout must work at 1,280 px: use the `.page` container and CSS grid tokens.
8. Tests live next to the component as `*.test.tsx`; mock `fetch` with `vi.fn` and render
   inside `renderWithProviders` from `src/test/utils.tsx`.
