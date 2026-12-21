import type { QueryFilter, Types } from 'mongoose';
import { now } from '../../lib/clock.js';
import { errors } from '../../lib/errors.js';
import { toObjectIdOrNull } from '../../lib/validate.js';
import { ContentModel, type Content } from '../../models/content.js';
import { publicCache } from '../public/cache.js';
import { computeState } from '../screen/visibility.js';
import type { ContentState, CreateContentInput, ListContentQuery, PatchContentInput } from './schemas.js';

export interface ContentDto {
  id: string;
  kind: Content['kind'];
  title: string;
  imageUrl: string;
  availability: { countries: string[]; startsAt: string; endsAt: string | null };
  archived: boolean;
  state: ContentState;
}

type ContentLike = Pick<Content, '_id' | 'kind' | 'title' | 'imageUrl' | 'countries' | 'startsAt' | 'endsAt' | 'archived'>;

export function toContentDto(doc: ContentLike, at: Date = now()): ContentDto {
  const countries = [...(doc.countries ?? [])];
  const endsAt = doc.endsAt ?? null;
  return {
    id: String(doc._id),
    kind: doc.kind,
    title: doc.title,
    imageUrl: doc.imageUrl,
    availability: { countries, startsAt: doc.startsAt.toISOString(), endsAt: endsAt ? endsAt.toISOString() : null },
    archived: doc.archived ?? false,
    state: computeState({ archived: doc.archived ?? false, countries, startsAt: doc.startsAt, endsAt }, at),
  };
}

/** Same rules as `computeState`, expressed as a Mongo filter so paging stays correct. */
function stateFilter(state: ContentState, at: Date): QueryFilter<Content> {
  switch (state) {
    case 'archived':
      return { archived: true };
    case 'expired':
      return { archived: false, endsAt: { $ne: null, $lte: at } };
    case 'scheduled':
      return { archived: false, startsAt: { $gt: at }, $or: [{ endsAt: null }, { endsAt: { $gt: at } }] };
    case 'live':
      return { archived: false, startsAt: { $lte: at }, $or: [{ endsAt: null }, { endsAt: { $gt: at } }] };
  }
}

/** User input is plain text, never a pattern: escape every regex metacharacter. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listContent(tenantId: Types.ObjectId, query: ListContentQuery) {
  const at = now();
  const filter: QueryFilter<Content> = { tenantId };
  if (query.kind) filter.kind = query.kind;
  if (query.state) Object.assign(filter, stateFilter(query.state, at));
  if (query.q) filter.title = { $regex: escapeRegex(query.q), $options: 'i' };
  if (query.cursor) filter._id = { $lt: toObjectIdOrNull(query.cursor) };

  // Fetch one extra row to know whether another page exists.
  const docs = await ContentModel.find(filter).sort({ _id: -1 }).limit(query.limit + 1).lean<ContentLike[]>();
  const page = docs.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((d) => toContentDto(d, at)),
    nextCursor: docs.length > query.limit && last ? String(last._id) : null,
  };
}

export async function getContent(tenantId: Types.ObjectId, id: string): Promise<ContentDto> {
  const _id = toObjectIdOrNull(id);
  if (!_id) throw errors.notFound('Content');
  // tenantId in the filter: another company's id is indistinguishable from a missing one.
  const doc = await ContentModel.findOne({ _id, tenantId }).lean<ContentLike>();
  if (!doc) throw errors.notFound('Content');
  return toContentDto(doc);
}

export async function createContent(tenantId: Types.ObjectId, input: CreateContentInput): Promise<ContentDto> {
  const doc = await ContentModel.create({
    tenantId,
    kind: input.kind,
    title: input.title,
    imageUrl: input.imageUrl,
    countries: input.availability.countries,
    startsAt: input.availability.startsAt,
    endsAt: input.availability.endsAt,
    archived: input.archived ?? false,
  });
  publicCache.invalidateTenant(String(tenantId));
  return toContentDto(doc);
}

export async function patchContent(
  tenantId: Types.ObjectId,
  id: string,
  input: PatchContentInput,
): Promise<ContentDto> {
  const _id = toObjectIdOrNull(id);
  if (!_id) throw errors.notFound('Content');
  const current = await ContentModel.findOne({ _id, tenantId }).lean<ContentLike>();
  if (!current) throw errors.notFound('Content');

  const set: Partial<Content> = {};
  if (input.kind !== undefined) set.kind = input.kind;
  if (input.title !== undefined) set.title = input.title;
  if (input.imageUrl !== undefined) set.imageUrl = input.imageUrl;
  if (input.archived !== undefined) set.archived = input.archived;
  const a = input.availability;
  if (a?.countries !== undefined) set.countries = a.countries;
  if (a?.startsAt !== undefined) set.startsAt = a.startsAt;
  if (a?.endsAt !== undefined) set.endsAt = a.endsAt;

  const startsAt = set.startsAt ?? current.startsAt;
  const endsAt = set.endsAt !== undefined ? set.endsAt : current.endsAt;
  if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw errors.validation({ 'availability.endsAt': 'End must be after start.' });
  }

  // Guard the dates we validated against, so a concurrent date edit can't produce end <= start.
  const updated = await ContentModel.findOneAndUpdate(
    { _id, tenantId, startsAt: current.startsAt, endsAt: current.endsAt ?? null },
    { $set: set },
    { returnDocument: 'after' },
  ).lean<ContentLike>();
  if (!updated) throw errors.validation({ _: 'The item changed while you were editing it. Reload and retry.' });
  publicCache.invalidateTenant(String(tenantId));
  return toContentDto(updated);
}

/** Ids from `ids` that are NOT active (existing, same tenant, not archived) content. */
export async function findUnknownContentIds(tenantId: Types.ObjectId, ids: readonly string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  const valid = unique.map((id) => [id, toObjectIdOrNull(id)] as const);
  const objectIds = valid.flatMap(([, oid]) => (oid ? [oid] : []));
  const found = await ContentModel.find({ _id: { $in: objectIds }, tenantId, archived: false }, { _id: 1 }).lean();
  const ok = new Set(found.map((d) => String(d._id)));
  return valid.filter(([id, oid]) => !oid || !ok.has(String(oid))).map(([id]) => id);
}
