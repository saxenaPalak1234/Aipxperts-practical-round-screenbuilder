import { useEffect, useState } from 'react';
import { useContentList } from '../../api/hooks';
import type { Row } from '../../api/types';
import { EmptyState, ErrorState, LoadingState, Modal, Spinner, StateBadge, Thumb } from '../../components/ui';
import { capacity } from './screenEditor';

export function ItemPicker({ row, onAdd, onClose }: { row: Row; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    const t = setTimeout(() => setQ(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const list = useContentList({ q });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const room = capacity(row.layout) - row.items.length;
  const full = selected.length >= room;

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : full ? s : [...s, id]));

  return (
    <Modal
      title={`Add items to “${row.title || 'row'}”`}
      onClose={onClose}
      footer={
        <>
          <span className="muted counter" style={{ marginRight: 'auto' }} aria-live="polite">
            {selected.length} selected · room for {Math.max(0, room)} more in this {row.layout}
          </span>
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn--primary" disabled={selected.length === 0} onClick={() => onAdd(selected)}>
            Add {selected.length || ''} item{selected.length === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="search">
          <label htmlFor="picker-search" className="sr-only">
            Search content
          </label>
          <span className="search__icon" aria-hidden="true">⌕</span>
          <input
            id="picker-search"
            className="input"
            type="search"
            placeholder="Search shows and games…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-autofocus
          />
        </div>
        {list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon="🔍" title="Nothing found" />
        ) : (
          <ul className="picker-list" aria-label="Content">
            {items.map((item) => {
              const inRow = row.items.includes(item.id);
              const isSelected = selected.includes(item.id);
              const disabled = inRow || item.archived || (!isSelected && full);
              const reason = inRow ? 'Already in this row' : item.archived ? 'Archived items cannot be used' : undefined;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="picker-item"
                    aria-pressed={isSelected}
                    disabled={disabled}
                    onClick={() => toggle(item.id)}
                    title={reason}
                  >
                    <Thumb src={item.imageUrl} small />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="title-cell">{item.title}</span>
                      <br />
                      <span className="muted kind">{item.kind}</span>
                      {reason && <span className="muted"> · {reason}</span>}
                    </span>
                    <StateBadge state={item.state} />
                    <span aria-hidden="true" style={{ width: 18, textAlign: 'center' }}>
                      {isSelected ? '✓' : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {list.hasNextPage && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
            {list.isFetchingNextPage && <Spinner small />}
            Load more
          </button>
        )}
      </div>
    </Modal>
  );
}
