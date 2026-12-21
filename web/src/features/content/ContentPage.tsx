import { useEffect, useState } from 'react';
import { useContentList, useSetArchived, type ContentFilters } from '../../api/hooks';
import type { ContentItem, ContentKind, ContentState } from '../../api/types';
import {
  Alert,
  EmptyState,
  ErrorState,
  formatDate,
  LoadingState,
  Modal,
  Spinner,
  StateBadge,
  Thumb,
} from '../../components/ui';
import { ContentForm } from './ContentForm';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function ContentPage() {
  const [kind, setKind] = useState<ContentKind | ''>('');
  const [state, setState] = useState<ContentState | ''>('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search, 300);
  const filters: ContentFilters = { kind, state, q };
  const list = useContentList(filters);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ContentItem | null>(null);

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(kind || state || q.trim());

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Content library</h1>
          <p>Shows and games your company can place on the home screen.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
          + New content
        </button>
      </div>

      {created && (
        <div style={{ marginBottom: 16 }}>
          <Alert
            tone="success"
            action={
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCreated(null)}>
                Dismiss
              </button>
            }
          >
            “{created.title}” was created.
          </Alert>
        </div>
      )}

      <section className="card" aria-label="Content">
        <div className="card__head">
          <div className="row row--wrap" style={{ gap: 12 }}>
            <div className="search" style={{ width: 280 }}>
              <label htmlFor="content-search" className="sr-only">
                Search titles
              </label>
              <span className="search__icon" aria-hidden="true">⌕</span>
              <input
                id="content-search"
                className="input"
                type="search"
                placeholder="Search titles…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <label className="row">
              <span className="field__label">Kind</span>
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value as ContentKind | '')}>
                <option value="">All</option>
                <option value="show">Shows</option>
                <option value="game">Games</option>
              </select>
            </label>
            <label className="row">
              <span className="field__label">State</span>
              <select className="select" value={state} onChange={(e) => setState(e.target.value as ContentState | '')}>
                <option value="">All</option>
                <option value="live">Live</option>
                <option value="scheduled">Scheduled</option>
                <option value="expired">Expired</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>
          {list.isFetching && !list.isPending && <Spinner small label="Updating" />}
        </div>

        {list.isPending ? (
          <LoadingState label="Loading content…" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          filtered ? (
            <EmptyState icon="🔍" title="No matches">
              Try another search or clear the filters.
            </EmptyState>
          ) : (
            <EmptyState icon="🎬" title="No content yet">
              Create your first show or game.
            </EmptyState>
          )
        ) : (
          <ContentTable items={items} />
        )}

        {list.hasNextPage && (
          <div className="card__body row" style={{ justifyContent: 'center', borderTop: '1px solid var(--border)' }}>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              {list.isFetchingNextPage && <Spinner small label="Loading more" />}
              Load more
            </button>
          </div>
        )}
      </section>

      {creating && (
        <Modal title="New content" onClose={() => setCreating(false)} size="wide">
          <ContentForm
            onCancel={() => setCreating(false)}
            onCreated={(item) => {
              setCreating(false);
              setCreated(item);
            }}
          />
        </Modal>
      )}
    </>
  );
}

function ContentTable({ items }: { items: ContentItem[] }) {
  const setArchived = useSetArchived();
  return (
    <div className="table-wrap">
      {setArchived.isError && (
        <div className="card__body">
          <Alert tone="error">{setArchived.error.message}</Alert>
        </div>
      )}
      <table className="table">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Image</span>
            </th>
            <th scope="col">Title</th>
            <th scope="col">Kind</th>
            <th scope="col">Countries</th>
            <th scope="col">Available</th>
            <th scope="col">State</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Thumb src={item.imageUrl} />
              </td>
              <td className="title-cell">{item.title}</td>
              <td className="kind">{item.kind}</td>
              <td>
                {item.availability.countries.length === 0 ? (
                  <span className="muted">All countries</span>
                ) : (
                  <span className="row row--wrap" style={{ gap: 4 }}>
                    {item.availability.countries.map((c) => (
                      <span key={c} className="chip">
                        {c}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td className="dates">
                {formatDate(item.availability.startsAt)}
                <br />
                <span className="muted">→ {item.availability.endsAt ? formatDate(item.availability.endsAt) : 'no end'}</span>
              </td>
              <td>
                <StateBadge state={item.state} />
              </td>
              <td style={{ textAlign: 'right' }}>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={setArchived.isPending && setArchived.variables?.id === item.id}
                  onClick={() => setArchived.mutate({ id: item.id, archived: !item.archived })}
                  aria-label={`${item.archived ? 'Restore' : 'Archive'} ${item.title}`}
                >
                  {item.archived ? 'Restore' : 'Archive'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
