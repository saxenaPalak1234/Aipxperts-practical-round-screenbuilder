import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const tenantSchema = new Schema(
  {
    /** Public, URL-safe identifier used by `/public/:tenant/home`. */
    slug: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true, versionKey: false },
);

// Public API resolves a tenant by slug on every (uncached) request.
tenantSchema.index({ slug: 1 }, { unique: true });

export type Tenant = InferSchemaType<typeof tenantSchema>;
export type TenantDoc = HydratedDocument<Tenant>;
export const TenantModel = model('Tenant', tenantSchema);
