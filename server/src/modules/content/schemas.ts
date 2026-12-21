import { z } from 'zod';
import { CONTENT_KINDS } from '../../models/content.js';
import { objectIdString } from '../../lib/validate.js';

export const CONTENT_STATES = ['archived', 'scheduled', 'expired', 'live'] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

const isoDate = z.iso
  .datetime({ offset: true, message: 'Must be an ISO 8601 date-time.' })
  .transform((v) => new Date(v));

const httpsUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && Boolean(u.hostname);
    } catch {
      return false;
    }
  }, 'Must be an https:// URL.');

const countries = z
  .array(z.string().regex(/^[A-Z]{2}$/, 'Use 2-letter upper-case country codes.'))
  .max(50, 'At most 50 countries.')
  .refine((list) => new Set(list).size === list.length, 'Countries must not repeat.');

const title = z.string().trim().min(1, 'Title is required.').max(120, 'At most 120 characters.');

export const CreateContentBody = z
  .strictObject({
    kind: z.enum(CONTENT_KINDS, 'Kind must be show or game.'),
    title,
    imageUrl: httpsUrl,
    availability: z.strictObject({
      countries: countries.default([]),
      startsAt: isoDate,
      endsAt: isoDate.nullable().default(null),
    }),
    archived: z.boolean().optional(),
  })
  .superRefine((body, ctx) => {
    const { startsAt, endsAt } = body.availability;
    if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
      ctx.addIssue({ code: 'custom', path: ['availability', 'endsAt'], message: 'End must be after start.' });
    }
  });
export type CreateContentInput = z.output<typeof CreateContentBody>;

export const PatchContentBody = z
  .strictObject({
    kind: z.enum(CONTENT_KINDS, 'Kind must be show or game.').optional(),
    title: title.optional(),
    imageUrl: httpsUrl.optional(),
    availability: z
      .strictObject({
        countries: countries.optional(),
        startsAt: isoDate.optional(),
        endsAt: isoDate.nullable().optional(),
      })
      .optional(),
    archived: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to update.');
export type PatchContentInput = z.output<typeof PatchContentBody>;

export const ListContentQuery = z.strictObject({
  kind: z.enum(CONTENT_KINDS, 'Kind must be show or game.').optional(),
  state: z.enum(CONTENT_STATES, 'State must be archived, scheduled, expired or live.').optional(),
  q: z.string().trim().max(120).optional(),
  limit: z
    .string()
    .regex(/^\d+$/, 'Limit must be a whole number.')
    .transform(Number)
    .pipe(z.number().int().min(1, 'Limit must be 1-100.').max(100, 'Limit must be 1-100.'))
    .default(50),
  cursor: objectIdString.optional(),
});
export type ListContentQuery = z.output<typeof ListContentQuery>;
