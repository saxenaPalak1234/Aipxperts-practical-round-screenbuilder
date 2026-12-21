import type { Row, RowLayout } from '../../api/types';

export const LIMITS = { rows: 20, hero: 5, rail: 30, rowTitle: 80 } as const;

export interface EditorState {
  /** The draft revision this edit session started from (sent as expectedRevision). */
  baseRevision: number;
  rows: Row[];
  /** Serialized rows as last loaded/saved - for the "unsaved changes" check. */
  savedSnapshot: string;
}

export type EditorAction =
  | { type: 'load'; revision: number; rows: Row[] }
  | { type: 'addRow'; layout: RowLayout }
  | { type: 'renameRow'; index: number; title: string }
  | { type: 'setLayout'; index: number; layout: RowLayout }
  | { type: 'deleteRow'; index: number }
  | { type: 'moveRow'; index: number; delta: -1 | 1 }
  | { type: 'addItems'; index: number; ids: string[] }
  | { type: 'removeItem'; index: number; itemIndex: number }
  | { type: 'moveItem'; index: number; itemIndex: number; delta: -1 | 1 };

const snapshot = (rows: Row[]) => JSON.stringify(rows);

function swap<T>(list: readonly T[], i: number, j: number): T[] {
  if (j < 0 || j >= list.length) return [...list];
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  return copy;
}

function newRowId(existing: readonly Row[]): string {
  const taken = new Set(existing.map((r) => r.id));
  let id: string;
  do id = `row-${Math.random().toString(36).slice(2, 8)}`;
  while (taken.has(id));
  return id;
}

const updateRow = (rows: Row[], index: number, fn: (r: Row) => Row) => rows.map((r, i) => (i === index ? fn(r) : r));

export const initialEditor: EditorState = { baseRevision: 0, rows: [], savedSnapshot: '[]' };

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'load':
      return { baseRevision: action.revision, rows: action.rows, savedSnapshot: snapshot(action.rows) };
    case 'addRow': {
      if (state.rows.length >= LIMITS.rows) return state;
      const title = action.layout === 'hero' ? 'Featured' : 'New row';
      return { ...state, rows: [...state.rows, { id: newRowId(state.rows), title, layout: action.layout, items: [] }] };
    }
    case 'renameRow':
      return { ...state, rows: updateRow(state.rows, action.index, (r) => ({ ...r, title: action.title })) };
    case 'setLayout':
      return { ...state, rows: updateRow(state.rows, action.index, (r) => ({ ...r, layout: action.layout })) };
    case 'deleteRow':
      return { ...state, rows: state.rows.filter((_, i) => i !== action.index) };
    case 'moveRow':
      return { ...state, rows: swap(state.rows, action.index, action.index + action.delta) };
    case 'addItems':
      return {
        ...state,
        rows: updateRow(state.rows, action.index, (r) => ({
          ...r,
          items: [...r.items, ...action.ids.filter((id) => !r.items.includes(id))],
        })),
      };
    case 'removeItem':
      return {
        ...state,
        rows: updateRow(state.rows, action.index, (r) => ({ ...r, items: r.items.filter((_, i) => i !== action.itemIndex) })),
      };
    case 'moveItem':
      return {
        ...state,
        rows: updateRow(state.rows, action.index, (r) => ({
          ...r,
          items: swap(r.items, action.itemIndex, action.itemIndex + action.delta),
        })),
      };
  }
}

export const isDirty = (s: EditorState) => snapshot(s.rows) !== s.savedSnapshot;

export const capacity = (layout: RowLayout) => (layout === 'hero' ? LIMITS.hero : LIMITS.rail);

/** Same row rules as the server, so most mistakes are caught before saving. */
export function rowProblems(row: Row): string[] {
  const p: string[] = [];
  if (!row.title.trim()) p.push('Give the row a title.');
  if (row.title.trim().length > LIMITS.rowTitle) p.push(`Title: at most ${LIMITS.rowTitle} characters.`);
  if (row.items.length === 0) p.push('Add at least one item.');
  if (row.items.length > capacity(row.layout)) {
    p.push(`A ${row.layout} holds at most ${capacity(row.layout)} items - remove ${row.items.length - capacity(row.layout)}.`);
  }
  return p;
}
