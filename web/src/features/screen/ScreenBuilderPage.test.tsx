import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ContentItem, Draft } from '../../api/types';
import { mockFetch, renderWithProviders } from '../../test/utils';
import { ScreenBuilderPage } from './ScreenBuilderPage';

const item: ContentItem = {
  id: '665000000000000000000001',
  kind: 'show',
  title: 'Pip the Penguin',
  imageUrl: 'https://example.com/pip.png',
  availability: { countries: [], startsAt: '2026-01-01T00:00:00.000Z', endsAt: null },
  archived: false,
  state: 'live',
};

const draftAt = (revision: number, title: string): Draft => ({
  revision,
  rows: [{ id: 'featured', title, layout: 'hero', items: [item.id] }],
  publishedRevision: null,
  updatedBy: 'publisher@sunny.test',
  updatedAt: '2026-06-01T10:00:00.000Z',
});

describe('ScreenBuilderPage', () => {
  it('on 409 tells the user someone else changed the screen, never overwrites, and offers a reload', async () => {
    let serverDraft = draftAt(3, 'Featured');
    const puts: unknown[] = [];
    mockFetch((url, init) => {
      if (url.pathname === '/api/screen/draft' && (init.method ?? 'GET') === 'GET') return { status: 200, body: serverDraft };
      if (url.pathname === '/api/content') return { status: 200, body: { items: [item], nextCursor: null } };
      if (url.pathname === '/api/screen/draft' && init.method === 'PUT') {
        puts.push(JSON.parse(String(init.body)));
        // Someone else saved revision 4 in the meantime.
        serverDraft = draftAt(4, 'Their title');
        return {
          status: 409,
          body: { error: { code: 'REVISION_CONFLICT', message: 'Someone else changed the screen.', details: { currentRevision: 4 } } },
        };
      }
      return undefined;
    });

    const user = userEvent.setup();
    renderWithProviders(<ScreenBuilderPage />);

    const title = await screen.findByLabelText('Row title');
    expect(title).toHaveValue('Featured');
    await user.clear(title);
    await user.type(title, 'My title');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Someone else changed the screen.')).toBeInTheDocument();
    expect(screen.getByText(/revision 4/)).toBeInTheDocument();
    // It sent the revision it started from, exactly once, and does not let the user force a save.
    expect(puts).toEqual([{ expectedRevision: 3, rows: [{ id: 'featured', title: 'My title', layout: 'hero', items: [item.id] }] }]);
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(screen.getByLabelText('Row title')).toHaveValue('My title'); // their edit is not silently replaced

    await user.click(screen.getByRole('button', { name: 'Reload latest' }));
    await waitFor(() => expect(screen.getByLabelText('Row title')).toHaveValue('Their title'));
    expect(screen.queryByText('Someone else changed the screen.')).not.toBeInTheDocument();
  });

  it('shows the empty state for a new company', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/screen/draft')
        return { status: 200, body: { revision: 0, rows: [], publishedRevision: null, updatedBy: null, updatedAt: null } };
      if (url.pathname === '/api/content') return { status: 200, body: { items: [], nextCursor: null } };
      return undefined;
    });
    renderWithProviders(<ScreenBuilderPage />);
    expect(await screen.findByText('This screen is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  });
});
