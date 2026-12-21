import { useId, type Dispatch } from 'react';
import type { ContentItem, Row } from '../../api/types';
import { StateBadge, Thumb } from '../../components/ui';
import { capacity, rowProblems, type EditorAction } from './screenEditor';

interface Props {
  row: Row;
  index: number;
  total: number;
  content: Map<string, ContentItem> | undefined;
  rejectedIds: ReadonlySet<string>;
  showProblems: boolean;
  dispatch: Dispatch<EditorAction>;
  onPick: () => void;
}

export function RowCard({ row, index, total, content, rejectedIds, showProblems, dispatch, onPick }: Props) {
  const titleId = useId();
  const problems = rowProblems(row);
  const label = row.title || `Row ${index + 1}`;
  const full = row.items.length >= capacity(row.layout);

  return (
    <section className={`rowcard${showProblems && problems.length ? ' rowcard--error' : ''}`} aria-label={`Row: ${label}`}>
      <div className="rowcard__head">
        <span className="badge badge--plain badge--accent" aria-hidden="true">
          {index + 1}
        </span>
        <div className="rowcard__title">
          <label htmlFor={titleId} className="sr-only">
            Row title
          </label>
          <input
            id={titleId}
            className="input"
            value={row.title}
            maxLength={120}
            onChange={(e) => dispatch({ type: 'renameRow', index, title: e.target.value })}
          />
        </div>
        <fieldset className="segmented" style={{ border: 0, margin: 0 }}>
          <legend className="sr-only">Layout of {label}</legend>
          {(['hero', 'rail'] as const).map((layout) => (
            <label key={layout}>
              <input
                type="radio"
                name={`layout-${row.id}`}
                value={layout}
                checked={row.layout === layout}
                onChange={() => dispatch({ type: 'setLayout', index, layout })}
              />
              <span>{layout === 'hero' ? 'Hero' : 'Rail'}</span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          onClick={() => dispatch({ type: 'moveRow', index, delta: -1 })}
          disabled={index === 0}
          aria-label={`Move ${label} up`}
        >
          ↑
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--icon"
          onClick={() => dispatch({ type: 'moveRow', index, delta: 1 })}
          disabled={index === total - 1}
          aria-label={`Move ${label} down`}
        >
          ↓
        </button>
        <button type="button" className="btn btn--danger btn--sm" onClick={() => dispatch({ type: 'deleteRow', index })} aria-label={`Delete ${label}`}>
          Delete
        </button>
      </div>

      <div className="rowcard__body">
        <div className="rowcard__meta">
          <span className="counter">
            {row.items.length} / {capacity(row.layout)} items
          </span>
          <span>{row.layout === 'hero' ? 'Big banner, up to 5 items' : 'Strip of tiles, up to 30 items'}</span>
        </div>

        {row.items.length > 0 && (
          <ol className="item-list" aria-label={`Items in ${label}`}>
            {row.items.map((id, i) => {
              const item = content?.get(id);
              const rejected = rejectedIds.has(id) || (content !== undefined && !item);
              const title = item?.title ?? 'Unknown item';
              return (
                <li key={id} className={`item${rejected ? ' item--bad' : ''}`}>
                  {item ? <Thumb src={item.imageUrl} small /> : <span className="thumb thumb--sm" />}
                  <span className="item__title">{title}</span>
                  {item && item.state !== 'live' && <StateBadge state={item.state} />}
                  {rejected && <span className="badge badge--expired">Not allowed</span>}
                  <span className="item__actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon"
                      onClick={() => dispatch({ type: 'moveItem', index, itemIndex: i, delta: -1 })}
                      disabled={i === 0}
                      aria-label={`Move ${title} up`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon"
                      onClick={() => dispatch({ type: 'moveItem', index, itemIndex: i, delta: 1 })}
                      disabled={i === row.items.length - 1}
                      aria-label={`Move ${title} down`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon"
                      onClick={() => dispatch({ type: 'removeItem', index, itemIndex: i })}
                      aria-label={`Remove ${title}`}
                    >
                      ✕
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onPick} disabled={full}>
            + Add items
          </button>
          {full && <span className="muted">This {row.layout} is full.</span>}
        </div>

        {showProblems && problems.length > 0 && (
          <ul className="field__error" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
