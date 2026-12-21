import { useState } from 'react';
import { usePreview } from '../../api/hooks';
import { ErrorState, Field, formatDate, LoadingState, Spinner } from '../../components/ui';
import { ScreenRenderer } from './ScreenRenderer';

const COMMON_COUNTRIES = ['BR', 'US', 'GB', 'PT', 'DE', 'FR', 'IN', 'MX'];

/** `YYYY-MM-DDTHH:mm` in local time, for <input type="datetime-local">. */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PreviewPage() {
  const [source, setSource] = useState<'draft' | 'published'>('draft');
  const [country, setCountry] = useState('BR');
  const [useNow, setUseNow] = useState(true);
  const [when, setWhen] = useState(() => toLocalInput(new Date()));

  const countryOk = /^[A-Z]{2}$/.test(country);
  const whenDate = new Date(when);
  const whenOk = useNow || !Number.isNaN(whenDate.getTime());
  const at = useNow ? undefined : whenOk ? whenDate.toISOString() : undefined;
  const preview = usePreview({ source, country, ...(at ? { at } : {}) }, countryOk && whenOk);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Preview</h1>
          <p>See exactly what a kid in a given country sees at a given moment.</p>
        </div>
      </div>

      <div className="preview-layout">
        <form className="card card__body stack" onSubmit={(e) => e.preventDefault()} aria-label="Preview options">
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field__label" style={{ marginBottom: 6 }}>
              Screen
            </legend>
            <div className="segmented">
              {(['draft', 'published'] as const).map((s) => (
                <label key={s}>
                  <input type="radio" name="source" checked={source === s} onChange={() => setSource(s)} />
                  <span>{s === 'draft' ? 'Draft' : 'Published'}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field label="Country" error={countryOk ? undefined : 'Use a 2-letter code, e.g. BR.'} hint="2-letter ISO code">
            {(a) => (
              <>
                <input
                  {...a}
                  className="input"
                  list="country-options"
                  value={country}
                  maxLength={2}
                  onChange={(e) => setCountry(e.target.value.toUpperCase().trim())}
                />
                <datalist id="country-options">
                  {COMMON_COUNTRIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>

          <label className="checkbox">
            <input type="checkbox" checked={useNow} onChange={(e) => setUseNow(e.target.checked)} />
            Right now
          </label>
          {!useNow && (
            <Field label="Date and time" error={whenOk ? undefined : 'Pick a valid date and time.'}>
              {(a) => (
                <input {...a} className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              )}
            </Field>
          )}
          <p className="muted" style={{ fontSize: 12 }}>
            The public app API always uses the current time; only this preview can look ahead.
          </p>
        </form>

        <div className="device" aria-live="polite" aria-busy={preview.isFetching}>
          <div className="device__bar">
            <span>
              {source === 'draft' ? 'Draft' : 'Published'} · {country || '-'}
            </span>
            <span className="row">
              {preview.isFetching && <Spinner small label="Updating preview" />}
              {preview.data ? formatDate(preview.data.at) : ''}
            </span>
          </div>
          {!countryOk || !whenOk ? (
            <p className="muted">Fix the options on the left to see a preview.</p>
          ) : preview.isPending ? (
            <LoadingState label="Rendering…" />
          ) : preview.isError ? (
            <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
          ) : (
            <ScreenRenderer
              rows={preview.data.rows}
              emptyHint={
                source === 'published'
                  ? 'Nothing is published yet, or nothing in it is available here at this time.'
                  : 'No item in the draft is available in this country at this time.'
              }
            />
          )}
        </div>
      </div>
    </>
  );
}
