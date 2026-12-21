import { useEffect, useReducer, useState } from 'react';
import { Link, useBeforeUnload, useBlocker } from 'react-router';
import { ApiError } from '../../api/client';
import { useContentIndex, useDraft, useSaveDraft } from '../../api/hooks';
import { Alert, ConfirmDialog, EmptyState, ErrorState, formatDate, LoadingState, Spinner } from '../../components/ui';
import { ItemPicker } from './ItemPicker';
import { RowCard } from './RowCard';
import { editorReducer, initialEditor, isDirty, LIMITS, rowProblems } from './screenEditor';

type SaveProblem =
  | { kind: 'conflict'; currentRevision: number | null }
  | { kind: 'unknown'; ids: string[] }
  | { kind: 'other'; message: string };

export function ScreenBuilderPage() {
  const draft = useDraft();
  const content = useContentIndex();
  const save = useSaveDraft();
  const [state, dispatch] = useReducer(editorReducer, initialEditor);
  const [loaded, setLoaded] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // Load the server draft into the local editor once (and again on an explicit reload).
  useEffect(() => {
    if (draft.data && !loaded) {
      dispatch({ type: 'load', revision: draft.data.revision, rows: draft.data.rows });
      setLoaded(true);
    }
  }, [draft.data, loaded]);

  const dirty = loaded && isDirty(state);
  const invalid = state.rows.some((r) => rowProblems(r).length > 0);

  // Warn before losing unsaved work: in-app navigation and tab close/reload.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useBeforeUnload((e) => {
    if (dirty) e.preventDefault();
  });

  const reloadLatest = async () => {
    setProblem(null);
    setShowProblems(false);
    const fresh = await draft.refetch();
    if (fresh.data) dispatch({ type: 'load', revision: fresh.data.revision, rows: fresh.data.rows });
    void content.refetch();
  };

  const onSave = () => {
    setShowProblems(true);
    if (invalid || save.isPending) return;
    setProblem(null);
    save.mutate(
      { expectedRevision: state.baseRevision, rows: state.rows },
      {
        onSuccess: (d) => {
          dispatch({ type: 'load', revision: d.revision, rows: d.rows });
          setShowProblems(false);
          setSavedAt(Date.now());
        },
        onError: (err) => {
          if (err instanceof ApiError && err.code === 'REVISION_CONFLICT') {
            const rev = err.details.currentRevision;
            // Never retry or overwrite: the user decides after seeing the warning.
            setProblem({ kind: 'conflict', currentRevision: typeof rev === 'number' ? rev : null });
          } else if (err instanceof ApiError && err.code === 'UNKNOWN_CONTENT') {
            setProblem({ kind: 'unknown', ids: Array.isArray(err.details.ids) ? (err.details.ids as string[]) : [] });
          } else {
            setProblem({ kind: 'other', message: err.message });
          }
        },
      },
    );
  };

  if (draft.isPending) return <LoadingState label="Loading the draft screen…" />;
  if (draft.isError) return <ErrorState error={draft.error} onRetry={() => void draft.refetch()} />;

  const rejectedIds = new Set(problem?.kind === 'unknown' ? problem.ids : []);
  const server = draft.data;
  const isLive = server.publishedRevision !== null && server.publishedRevision === server.revision;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Screen builder</h1>
          <p>Arrange the rows kids see on the app's home screen. Changes stay in the draft until published.</p>
        </div>
      </div>

      <div className="builder">
        <div className="stack">
          {problem?.kind === 'conflict' && (
            <Alert
              tone="warning"
              title="Someone else changed the screen."
              action={
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => void reloadLatest()}>
                  Reload latest
                </button>
              }
            >
              Your changes were <strong>not</strong> saved
              {problem.currentRevision !== null ? ` (the draft is now at revision ${problem.currentRevision})` : ''}. Reload
              to get their version - your unsaved edits here will be discarded.
            </Alert>
          )}
          {problem?.kind === 'unknown' && (
            <Alert tone="error" title="Some items can't be used">
              The highlighted items were archived or don't belong to your company. Remove them and save again.
            </Alert>
          )}
          {problem?.kind === 'other' && <Alert tone="error" title="Could not save">{problem.message}</Alert>}
          {content.isError && (
            <Alert tone="warning">Item details could not be loaded ({content.error.message}). Rows still work.</Alert>
          )}

          {state.rows.length === 0 ? (
            <div className="card">
              <EmptyState icon="🧱" title="This screen is empty">
                Add a hero for big featured items, or a rail for a strip of tiles.
              </EmptyState>
            </div>
          ) : (
            state.rows.map((row, index) => (
              <RowCard
                key={row.id}
                row={row}
                index={index}
                total={state.rows.length}
                content={content.data}
                rejectedIds={rejectedIds}
                showProblems={showProblems}
                dispatch={dispatch}
                onPick={() => setPicking(index)}
              />
            ))
          )}

          <div className="row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => dispatch({ type: 'addRow', layout: 'hero' })}
              disabled={state.rows.length >= LIMITS.rows}
            >
              + Add hero
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => dispatch({ type: 'addRow', layout: 'rail' })}
              disabled={state.rows.length >= LIMITS.rows}
            >
              + Add rail
            </button>
            <span className="muted counter">
              {state.rows.length} / {LIMITS.rows} rows
            </span>
          </div>
        </div>

        <aside className="builder__side card card__body savebar" aria-label="Draft status">
          <h2>Draft</h2>
          <dl className="kv">
            <dt>Revision</dt>
            <dd>{state.baseRevision}</dd>
            <dt>Last saved by</dt>
            <dd>{server.updatedBy ?? '-'}</dd>
            <dt>Last saved</dt>
            <dd>{formatDate(server.updatedAt)}</dd>
            <dt>Published</dt>
            <dd>
              {isLive ? (
                <span className="badge badge--live">Live</span>
              ) : (
                <span className="badge badge--archived">Not live</span>
              )}
            </dd>
          </dl>
          <div aria-live="polite" className="muted">
            {dirty ? 'You have unsaved changes.' : savedAt ? 'All changes saved.' : 'No changes yet.'}
          </div>
          {showProblems && invalid && <span className="field__error">Fix the highlighted rows before saving.</span>}
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={onSave}
            disabled={!dirty || save.isPending || problem?.kind === 'conflict'}
          >
            {save.isPending && <Spinner small label="Saving" />}
            Save draft
          </button>
          <Link to="/preview" className="btn btn--ghost btn--block">
            Preview →
          </Link>
        </aside>
      </div>

      {picking !== null && state.rows[picking] && (
        <ItemPicker
          row={state.rows[picking]}
          onClose={() => setPicking(null)}
          onAdd={(ids) => {
            dispatch({ type: 'addItems', index: picking, ids });
            setPicking(null);
          }}
        />
      )}

      {blocker.state === 'blocked' && (
        <ConfirmDialog
          title="Leave without saving?"
          confirmLabel="Discard changes"
          tone="danger"
          onConfirm={() => blocker.proceed()}
          onCancel={() => blocker.reset()}
        >
          You have unsaved changes to the screen. They will be lost.
        </ConfirmDialog>
      )}
    </>
  );
}
