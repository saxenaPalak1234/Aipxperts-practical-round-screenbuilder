import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockFetch, renderWithProviders } from '../../test/utils';
import { ContentForm } from './ContentForm';

const setup = () => {
  const onCreated = vi.fn();
  renderWithProviders(<ContentForm onCreated={onCreated} onCancel={() => undefined} />);
  return { user: userEvent.setup(), onCreated };
};

describe('ContentForm', () => {
  it('shows validation errors next to each field and does not call the API', async () => {
    const fetchMock = mockFetch(() => undefined);
    const { user } = setup();

    await user.type(screen.getByLabelText('Image URL'), 'http://not-secure.example.com/a.png');
    await user.type(screen.getByLabelText('Countries'), 'bra');
    await user.click(screen.getByRole('button', { name: 'Create content' }));

    expect(screen.getByLabelText('Kind')).toHaveAccessibleDescription('Choose show or game.');
    expect(screen.getByLabelText('Title')).toHaveAccessibleDescription('Title is required.');
    expect(screen.getByLabelText('Image URL')).toHaveAccessibleDescription('Must be an https:// URL.');
    expect(screen.getByLabelText('Countries')).toHaveAccessibleDescription('Use 2-letter upper-case codes, e.g. BR, US.');
    expect(screen.getByLabelText('Starts at')).toHaveAccessibleDescription('Start date is required.');
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an end date that is not after the start date', async () => {
    mockFetch(() => undefined);
    const { user } = setup();
    await user.type(screen.getByLabelText('Starts at'), '2026-05-02T10:00');
    await user.type(screen.getByLabelText('Ends at (optional)'), '2026-05-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create content' }));
    expect(screen.getByLabelText('Ends at (optional)')).toHaveAccessibleDescription('End must be after start.');
  });

  it('puts server validation errors next to the matching field', async () => {
    mockFetch((url, init) =>
      url.pathname === '/api/content' && init.method === 'POST'
        ? {
            status: 400,
            body: {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'The request is not valid.',
                details: { fields: { 'availability.countries.0': 'Server says: unknown country.' } },
              },
            },
          }
        : undefined,
    );
    const { user, onCreated } = setup();
    await user.selectOptions(screen.getByLabelText('Kind'), 'show');
    await user.type(screen.getByLabelText('Title'), 'Pip');
    await user.type(screen.getByLabelText('Image URL'), 'https://example.com/p.png');
    await user.type(screen.getByLabelText('Countries'), 'ZZ');
    await user.type(screen.getByLabelText('Starts at'), '2026-05-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create content' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Countries')).toHaveAccessibleDescription('Server says: unknown country.'),
    );
    expect(onCreated).not.toHaveBeenCalled();
  });
});
