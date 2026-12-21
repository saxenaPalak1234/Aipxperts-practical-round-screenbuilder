import { Schema, model, type InferSchemaType, type HydratedDocument, type Types } from 'mongoose';

export const CONTENT_KINDS = ['show', 'game'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

const contentSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    kind: { type: String, enum: CONTENT_KINDS, required: true },
    title: { type: String, required: true },
    imageUrl: { type: String, required: true },
    /** Upper-case ISO-3166 alpha-2 codes. Empty array = every country. */
    countries: { type: [String], default: [] },
    startsAt: { type: Date, required: true },
    /** Exclusive end. `null` = never ends. */
    endsAt: { type: Date, default: null },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

/*
 * Indexes match the queries in modules/content/service.ts:
 * - list (newest first, cursor on _id):         { tenantId, _id: -1 }
 * - list filtered by kind:                       { tenantId, kind, _id: -1 }
 * - draft validation / public render by ids:     _id (default) - tenantId is in the filter too
 * State filters are range predicates on startsAt/endsAt evaluated after the tenant prefix;
 * a tenant library is small (hundreds), so this is cheaper than extra write-amplifying indexes.
 */
contentSchema.index({ tenantId: 1, _id: -1 });
contentSchema.index({ tenantId: 1, kind: 1, _id: -1 });

export type Content = InferSchemaType<typeof contentSchema> & { _id: Types.ObjectId };
export type ContentDoc = HydratedDocument<Content>;
export const ContentModel = model('Content', contentSchema);
