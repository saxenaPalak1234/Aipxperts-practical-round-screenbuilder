import { useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { useDraft, usePublish, useRollback, useVersions } from '../../api/hooks';
import type { VersionSummary } from '../../api/types';
import { useSession } from '../../app/session';
import { Alert, ConfirmDialog, EmptyState, ErrorState, Field, formatDate, LoadingState, Spinner } from '../../components/ui';

export function PublishPage() {
  const { role } = useSession();
  const canPublish = role === 'publisher';
  const draft = useDraft();
  const versions = useVersions();
  const publish = usePublish();
  const rollback = useRollback();
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ tone: 'success' | 'info' | 'error' | 'warning'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<VersionSummary | null>(null);

  const d = draft.data;
  const alreadyLive = d ? d.publishedRevision !== null && d.publishedRevision === d.revision : false;
  const emptyDraft = d ? d.rows.length === 0 : true;

  const disabledReason = !canPublish
    ? 'Only publishers can publish. Ask a publisher in your company.'
    : alreadyLive
      ? 'This draft revision is already live.'
      : emptyDraft
        ? 'The draft has no rows yet. Build the screen first.'
        : null;

  const doPublish = () => {
    if (!d || publish.isPending || disabledReason) return; // UI guard; the server is idempotent anyway
    setResult(null);
    publish.mutate(
      { expectedRevision: d.revision, ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: (r) => {
          setNote('');
          setResult(
            r.created
              ? { tone: 'success', text: `Published version ${r.version}. It is live now.` }
              : { tone: 'info', text: `This draft is already live as version ${r.version}.` },
          );
        },
        onError: (err) =>
          setResult(
            err instanceof ApiError && err.code === 'REVISION_CONFLICT'
              ? { tone: 'warning', text: 'The draft changed since this page loaded. Review the latest draft, then publish again.' }
              : { tone: 'error', text: err.message },
          ),
      },
    );
  };

  const doRollback = (v: VersionSummary) => {
    rollback.mutate(v.version, {
      onSuccess: (r) => {
        setConfirm(null);
        setResult({ tone: 'success', text: `Rolled back: version ${r.version} (a copy of version ${v.version}) is live.` });
      },
      onError: (err) => {
        setConfirm(null);
        setResult({ tone: 'error', text: err.message });
      },
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Publish</h1>
          <p>Publishing makes the saved draft the live screen in the kids' apps.</p>
        </div>
      </div>

      {result && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone={result.tone}>{result.text}</Alert>
        </div>
      )}

      <div className="publish-layout">
        <section className="card card__body stack" aria-label="Publish the draft">
          <h2>Publish the draft</h2>
          {draft.isPending ? (
            <LoadingState />
          ) : draft.isError ? (
            <ErrorState error={draft.error} onRetry={() => void draft.refetch()} />
          ) : (
            <>
              <dl className="kv">
                <dt>Draft revision</dt>
                <dd>{draft.data.revision}</dd>
                <dt>Rows</dt>
                <dd>{draft.data.rows.length}</dd>
                <dt>Last saved</dt>
                <dd>{formatDate(draft.data.updatedAt)}</dd>
                <dt>Status</dt>
                <dd>
                  {alreadyLive ? <span className="badge badge--live">Live</span> : <span className="badge badge--scheduled">Not published</span>}
                </dd>
              </dl>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Only <strong>saved</strong> changes are published. Unsaved edits in the <Link to="/screen">builder</Link> are not included.
              </p>
              <Field label="Note (optional)" hint="Shown in the version history, e.g. “Summer line-up”.">
                {(a) => (
                  <textarea
                    {...a}
                    className="textarea"
                    maxLength={280}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={!canPublish}
                  />
                )}
              </Field>
              <button
                type="button"
                className="btn btn--primary btn--lg btn--block"
                onClick={doPublish}
                disabled={Boolean(disabledReason) || publish.isPending}
                aria-describedby="publish-reason"
              >
                {publish.isPending && <Spinner small label="Publishing" />}
                {publish.isPending ? 'Publishing…' : 'Publish now'}
              </button>
              {disabledReason && (
                <p id="publish-reason" className="muted" style={{ fontSize: 12.5 }}>
                  {disabledReason}
                </p>
              )}
            </>
          )}
        </section>

        <section className="card" aria-label="Version history">
          <div className="card__head">
            <h2>Version history</h2>
            {versions.isFetching && !versions.isPending && <Spinner small label="Updating" />}
          </div>
          {versions.isPending ? (
            <LoadingState />
          ) : versions.isError ? (
            <ErrorState error={versions.error} onRetry={() => void versions.refetch()} />
          ) : versions.data.items.length === 0 ? (
            <EmptyState icon="🗂️" title="Nothing published yet">
              Versions appear here after the first publish.
            </EmptyState>
          ) : (
            <ol className="timeline">
              {versions.data.items.map((v) => (
                <li key={v.version}>
                  <span className={`vnum${v.live ? ' vnum--live' : ''}`} aria-label={`Version ${v.version}`}>
                    v{v.version}
                  </span>
                  <div className="timeline__body">
                    <div className="timeline__note">
                      {v.note ?? <span className="muted">No note</span>}{' '}
                      {v.live && <span className="badge badge--live">Live</span>}
                      {v.rollbackOf !== null && <span className="badge badge--plain badge--archived">Rollback of v{v.rollbackOf}</span>}
                    </div>
                    <div className="timeline__meta">
                      {formatDate(v.publishedAt)} · {v.publishedBy} · {v.rowCount} row{v.rowCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  {!v.live && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => setConfirm(v)}
                      disabled={!canPublish || rollback.isPending}
                      title={canPublish ? undefined : 'Only publishers can roll back.'}
                      aria-label={`Roll back to version ${v.version}`}
                    >
                      Roll back
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}
          {!canPublish && versions.data && versions.data.items.length > 0 && (
            <p className="card__body muted" style={{ borderTop: '1px solid var(--border)', fontSize: 12.5 }}>
              Only publishers can roll back.
            </p>
          )}
        </section>
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Roll back to version ${confirm.version}?`}
          confirmLabel="Yes, roll back"
          busy={rollback.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => doRollback(confirm)}
        >
          <p>
            This creates a <strong>new</strong> live version with the rows of version {confirm.version}. Kids' apps will
            show it within a minute. Your draft is not changed.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
