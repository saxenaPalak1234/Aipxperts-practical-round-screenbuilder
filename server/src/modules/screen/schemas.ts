import { z } from 'zod';
import { ROW_LAYOUTS } from '../../models/screen.js';

export const MAX_ROWS = 20;
export const MAX_RAIL_ITEMS = 30;
export const MAX_HERO_ITEMS = 5;

const Row = z
  .strictObject({
    id: z.string().min(1, 'Row id is required.').max(40, 'Row id: at most 40 characters.'),
    title: z.string().trim().min(1, 'Row title is required.').max(80, 'Row title: at most 80 characters.'),
    layout: z.enum(ROW_LAYOUTS, 'Layout must be hero or rail.'),
    items: z
      .array(z.string().min(1).max(64))
      .min(1, 'A row needs at least 1 item.')
      .max(MAX_RAIL_ITEMS, `A row holds at most ${MAX_RAIL_ITEMS} items.`)
      .refine((ids) => new Set(ids).size === ids.length, 'Items must not repeat in a row.'),
  })
  .superRefine((row, ctx) => {
    if (row.layout === 'hero' && row.items.length > MAX_HERO_ITEMS) {
      ctx.addIssue({ code: 'custom', path: ['items'], message: `A hero holds at most ${MAX_HERO_ITEMS} items.` });
    }
  });

const Rows = z
  .array(Row)
  .max(MAX_ROWS, `A screen has at most ${MAX_ROWS} rows.`)
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      if (seen.has(row.id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'Row ids must be unique.' });
      seen.add(row.id);
    });
  });

const revision = z.number('Must be a number.').int().min(0);

export const PutDraftBody = z.strictObject({ expectedRevision: revision, rows: Rows });
export type PutDraftInput = z.output<typeof PutDraftBody>;

export const PublishBody = z.strictObject({
  expectedRevision: revision,
  note: z.string().trim().max(280, 'Note: at most 280 characters.').nullable().optional(),
});
export type PublishInput = z.output<typeof PublishBody>;

export const RollbackBody = z.strictObject({ version: z.number('Must be a number.').int().min(1) });

export const countryCode = z
  .string('Country is required.')
  .regex(/^[A-Za-z]{2}$/, 'Country must be a 2-letter code.')
  .transform((c) => c.toUpperCase());

export const PreviewQuery = z.strictObject({
  source: z.enum(['draft', 'published'], 'Source must be draft or published.').default('draft'),
  country: countryCode,
  at: z.iso
    .datetime({ offset: true, message: 'At must be an ISO 8601 date-time.' })
    .transform((v) => new Date(v))
    .optional(),
});
