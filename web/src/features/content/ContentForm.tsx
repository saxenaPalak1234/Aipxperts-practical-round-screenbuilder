import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useCreateContent } from '../../api/hooks';
import type { ContentItem } from '../../api/types';
import { Alert, Field, Spinner } from '../../components/ui';
import {
  emptyContentForm,
  serverFieldsToForm,
  toNewContent,
  validateContent,
  type ContentFormErrors,
  type ContentFormField,
  type ContentFormValues,
} from './contentValidation';

export function ContentForm({ onCreated, onCancel }: { onCreated: (item: ContentItem) => void; onCancel: () => void }) {
  const [values, setValues] = useState<ContentFormValues>(emptyContentForm);
  const [errors, setErrors] = useState<ContentFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const create = useCreateContent();

  const set = (field: ContentFormField) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    // Clear a field's error as soon as the user edits it.
    if (errors[field]) setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const clientErrors = validateContent(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    create.mutate(toNewContent(values), {
      onSuccess: onCreated,
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
          const mapped = serverFieldsToForm(err.fields);
          setErrors(mapped);
          if (Object.keys(mapped).length === 0) setFormError(err.message);
        } else {
          setFormError(err.message);
        }
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate className="stack" aria-label="New content">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid-2">
        <Field label="Kind" error={errors.kind}>
          {(a) => (
            <select {...a} className="select" value={values.kind} onChange={(e) => set('kind')(e.target.value)}>
              <option value="">Choose…</option>
              <option value="show">Show</option>
              <option value="game">Game</option>
            </select>
          )}
        </Field>
        <Field label="Title" error={errors.title}>
          {(a) => (
            <input {...a} className="input" value={values.title} maxLength={200} onChange={(e) => set('title')(e.target.value)} data-autofocus />
          )}
        </Field>
      </div>
      <Field label="Image URL" error={errors.imageUrl} hint="Must start with https://">
        {(a) => (
          <input
            {...a}
            className="input"
            type="url"
            inputMode="url"
            placeholder="https://…"
            value={values.imageUrl}
            onChange={(e) => set('imageUrl')(e.target.value)}
          />
        )}
      </Field>
      <Field label="Countries" error={errors.countries} hint="2-letter codes separated by commas. Leave empty for every country.">
        {(a) => (
          <input
            {...a}
            className="input"
            placeholder="BR, PT"
            value={values.countries}
            onChange={(e) => set('countries')(e.target.value.toUpperCase())}
          />
        )}
      </Field>
      <div className="grid-2">
        <Field label="Starts at" error={errors.startsAt}>
          {(a) => (
            <input {...a} className="input" type="datetime-local" value={values.startsAt} onChange={(e) => set('startsAt')(e.target.value)} />
          )}
        </Field>
        <Field label="Ends at (optional)" error={errors.endsAt} hint="Leave empty for no end. The item disappears at exactly this time.">
          {(a) => (
            <input {...a} className="input" type="datetime-local" value={values.endsAt} onChange={(e) => set('endsAt')(e.target.value)} />
          )}
        </Field>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={create.isPending}>
          {create.isPending && <Spinner small label="Saving" />}
          Create content
        </button>
      </div>
    </form>
  );
}
