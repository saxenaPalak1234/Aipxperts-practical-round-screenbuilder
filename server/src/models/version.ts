import { Schema, model, type InferSchemaType, type Types } from 'mongoose';
import { rowSchema } from './screen.js';

/** Immutable snapshot of the screen rows. The highest version number is live. */
const versionSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    version: { type: Number, required: true },
    rows: { type: [rowSchema], default: [] },
    note: { type: String, default: null },
    publishedBy: { type: String, required: true },
    publishedAt: { type: Date, required: true },
    /** Draft revision it was published from (null for rollbacks). */
    sourceRevision: { type: Number, default: null },
    /** Version whose rows were copied (null for normal publishes). */
    rollbackOf: { type: Number, default: null },
  },
  { versionKey: false },
);

// Unique per tenant: a second insert of the same number is impossible.
// Also serves "live version" (sort version desc, limit 1), history list and rollback lookup.
versionSchema.index({ tenantId: 1, version: -1 }, { unique: true });

export type Version = InferSchemaType<typeof versionSchema> & { _id: Types.ObjectId };
export const VersionModel = model('Version', versionSchema);
