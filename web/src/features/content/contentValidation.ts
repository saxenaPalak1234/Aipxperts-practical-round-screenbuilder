import type { ContentKind, NewContent } from '../../api/types';

/**
 * Browser-side copy of the server rules (server/src/modules/content/schemas.ts).
 * The server is still the authority: its `details.fields` land in the same slots.
 */
export interface ContentFormValues {
  kind: ContentKind | '';
  title: string;
  imageUrl: string;
  countries: string; // "BR, PT"
  startsAt: string; // datetime-local value
  endsAt: string; // datetime-local value or ''
}

export type ContentFormField = keyof ContentFormValues;
export type ContentFormErrors = Partial<Record<ContentFormField, string>>;

export const emptyContentForm = (): ContentFormValues => ({
  kind: '',
  title: '',
  imageUrl: '',
  countries: '',
  startsAt: '',
  endsAt: '',
});

export const parseCountries = (raw: string): string[] =>
  raw
    .split(/[\s,]+/)
    .map((c) => c.trim())
    .filter(Boolean);

export function validateContent(v: ContentFormValues): ContentFormErrors {
  const e: ContentFormErrors = {};
  if (v.kind !== 'show' && v.kind !== 'game') e.kind = 'Choose show or game.';

  const title = v.title.trim();
  if (!title) e.title = 'Title is required.';
  else if (title.length > 120) e.title = 'At most 120 characters.';

  try {
    const u = new URL(v.imageUrl.trim());
    if (u.protocol !== 'https:') e.imageUrl = 'Must be an https:// URL.';
  } catch {
    e.imageUrl = v.imageUrl.trim() ? 'Must be an https:// URL.' : 'Image URL is required.';
  }

  const countries = parseCountries(v.countries);
  if (countries.some((c) => !/^[A-Z]{2}$/.test(c))) e.countries = 'Use 2-letter upper-case codes, e.g. BR, US.';
  else if (countries.length > 50) e.countries = 'At most 50 countries.';
  else if (new Set(countries).size !== countries.length) e.countries = 'Countries must not repeat.';

  const start = v.startsAt ? new Date(v.startsAt) : null;
  if (!start || Number.isNaN(start.getTime())) e.startsAt = 'Start date is required.';
  if (v.endsAt) {
    const end = new Date(v.endsAt);
    if (Number.isNaN(end.getTime())) e.endsAt = 'Not a valid date.';
    else if (start && end.getTime() <= start.getTime()) e.endsAt = 'End must be after start.';
  }
  return e;
}

export function toNewContent(v: ContentFormValues): NewContent {
  return {
    kind: v.kind as ContentKind,
    title: v.title.trim(),
    imageUrl: v.imageUrl.trim(),
    availability: {
      countries: parseCountries(v.countries),
      startsAt: new Date(v.startsAt).toISOString(),
      endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : null,
    },
  };
}

/** Map server field paths (`availability.countries.0`) onto form fields. */
export function serverFieldsToForm(fields: Record<string, string>): ContentFormErrors {
  const out: ContentFormErrors = {};
  for (const [path, message] of Object.entries(fields)) {
    const key = path.startsWith('availability.') ? path.split('.')[1] : path.split('.')[0];
    if (key && key in emptyContentForm() && !(key in out)) out[key as ContentFormField] = message;
  }
  return out;
}
