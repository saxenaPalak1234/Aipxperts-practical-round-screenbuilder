import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

export const ROW_LAYOUTS = ['hero', 'rail'] as const;
export type RowLayout = (typeof ROW_LAYOUTS)[number];

export const rowSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    layout: { type: String, enum: ROW_LAYOUTS, required: true },
    items: { type: [String], default: [] },
  },
  { _id: false },
);

/**
 * One document per tenant: the draft home screen plus the counters that make
 * save / publish / rollback race-free with single-document atomic updates.
 */
const screenSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    /** Draft revision. Starts at 0, +1 on every successful save. */
    revision: { type: Number, required: true, default: 0 },
    rows: { type: [rowSchema], default: [] },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, default: null },
    /** Draft revision that the live version was published from; null after a rollback. */
    publishedRevision: { type: Number, default: null },
    /** Last allocated version number (= the live version). 0 = never published. */
    versionSeq: { type: Number, required: true, default: 0 },
    /** If the live version is a rollback, the version it copied. Makes rollback idempotent. */
    liveRollbackOf: { type: Number, default: null },
  },
  { versionKey: false },
);

// Exactly one screen per tenant; also makes concurrent `ensureScreen` upserts safe.
screenSchema.index({ tenantId: 1 }, { unique: true });

export type Screen = InferSchemaType<typeof screenSchema> & { _id: Types.ObjectId };
export type ScreenRow = { id: string; title: string; layout: RowLayout; items: string[] };
export const ScreenModel = model('Screen', screenSchema);
