import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import type { Me } from '../api/types';
import { SessionProvider } from '../app/session';

export const editor: Me = { email: 'editor@sunny.test', role: 'editor', tenant: 'sunny' };

/** Render a page inside a data router (needed for useBlocker), React Query and a session. */
export function renderWithProviders(ui: ReactElement, { me = editor, path = '/' }: { me?: Me; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter([{ path, element: <SessionProvider me={me}>{ui}</SessionProvider> }], {
    initialEntries: [path],
  });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

type Handler = (url: URL, init: RequestInit) => { status: number; body?: unknown } | undefined;

/** Stub `fetch` with a router of handlers; unhandled requests fail the test loudly. */
export function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const res = handler(url, init);
    if (!res) throw new Error(`Unhandled request: ${init.method ?? 'GET'} ${url.pathname}${url.search}`);
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
