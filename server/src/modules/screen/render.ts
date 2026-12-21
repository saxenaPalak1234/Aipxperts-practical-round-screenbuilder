import type { Types } from 'mongoose';
import { ContentModel, type Content } from '../../models/content.js';
import type { ScreenRow } from '../../models/screen.js';
import { isVisible, maxAgeUntil, nextBoundaryMs, type Availability } from './visibility.js';

export interface PublicItem {
  id: string;
  kind: Content['kind'];
  title: string;
  imageUrl: string;
}

export interface PublicRow {
  id: string;
  title: string;
  layout: ScreenRow['layout'];
  items: PublicItem[];
}

type RenderDoc = Availability & PublicItem;

/**
 * Resolve screen rows to what a kid in `country` sees at `at`.
 * Hidden items are removed; rows that end up empty are dropped.
 * Also returns when the result can next change by itself (`nextChangeMs`, exact) and the
 * HTTP max-age derived from it (whole seconds, clamped to [1, 60]).
 */
export async function renderRows(
  tenantId: Types.ObjectId,
  rows: readonly ScreenRow[],
  country: string,
  at: Date,
): Promise<{ rows: PublicRow[]; maxAge: number; nextChangeMs: number | null }> {
  const ids = [...new Set(rows.flatMap((r) => r.items))];
  // tenantId in the filter: even if a foreign id slipped into a snapshot, it never renders.
  const docs = await ContentModel.find(
    { _id: { $in: ids }, tenantId },
    { kind: 1, title: 1, imageUrl: 1, countries: 1, startsAt: 1, endsAt: 1, archived: 1 },
  ).lean();

  const byId = new Map<string, RenderDoc>();
  for (const d of docs) {
    byId.set(String(d._id), {
      id: String(d._id),
      kind: d.kind,
      title: d.title,
      imageUrl: d.imageUrl,
      countries: d.countries ?? [],
      startsAt: d.startsAt,
      endsAt: d.endsAt ?? null,
      archived: d.archived ?? false,
    });
  }

  const out: PublicRow[] = [];
  for (const row of rows) {
    const items = row.items
      .map((id) => byId.get(id))
      .filter((d): d is RenderDoc => d !== undefined && isVisible(d, country, at))
      .map(({ id, kind, title, imageUrl }) => ({ id, kind, title, imageUrl }));
    if (items.length > 0) out.push({ id: row.id, title: row.title, layout: row.layout, items });
  }

  const nextChangeMs = nextBoundaryMs([...byId.values()], country, at);
  return { rows: out, maxAge: maxAgeUntil(nextChangeMs, at.getTime()), nextChangeMs };
}
