import type { Types } from 'mongoose';
import { now } from '../../lib/clock.js';
import { errors } from '../../lib/errors.js';
import { ScreenModel, type Screen, type ScreenRow } from '../../models/screen.js';
import { VersionModel } from '../../models/version.js';
import { findUnknownContentIds } from '../content/service.js';
import { publicCache } from '../public/cache.js';
import type { PublishInput, PutDraftInput } from './schemas.js';

/* ------------------------------------------------------------------ helpers */

const isDuplicateKey = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err && (err as { code: unknown }).code === 11000;

const plainRows = (rows: readonly ScreenRow[]): ScreenRow[] =>
  rows.map((r) => ({ id: r.id, title: r.title, layout: r.layout, items: [...r.items] }));

/**
 * Create the tenant's screen document if missing. Idempotent and race-safe: two
 * concurrent upserts both try to insert, the unique index on tenantId rejects one,
 * and we ignore that duplicate-key error.
 */
async function ensureScreen(tenantId: Types.ObjectId): Promise<void> {
  try {
    await ScreenModel.updateOne(
      { tenantId },
      {
        $setOnInsert: {
          revision: 0,
          rows: [],
          updatedBy: null,
          updatedAt: null,
          publishedRevision: null,
          versionSeq: 0,
          liveRollbackOf: null,
        },
      },
      { upsert: true },
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
}

async function loadScreen(tenantId: Types.ObjectId): Promise<Screen | null> {
  return ScreenModel.findOne({ tenantId }).lean<Screen>();
}

/* ------------------------------------------------------------------ draft */

export interface DraftDto {
  revision: number;
  rows: ScreenRow[];
  publishedRevision: number | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

function toDraftDto(s: Screen | null): DraftDto {
  if (!s) return { revision: 0, rows: [], publishedRevision: null, updatedBy: null, updatedAt: null };
  return {
    revision: s.revision,
    rows: plainRows(s.rows as ScreenRow[]),
    publishedRevision: s.publishedRevision ?? null,
    updatedBy: s.updatedBy ?? null,
    updatedAt: s.updatedAt ? s.updatedAt.toISOString() : null,
  };
}

export async function getDraft(tenantId: Types.ObjectId): Promise<DraftDto> {
  // A read never creates anything: a new company simply gets revision 0, rows [].
  return toDraftDto(await loadScreen(tenantId));
}

export async function getDraftRows(tenantId: Types.ObjectId): Promise<ScreenRow[]> {
  const s = await loadScreen(tenantId);
  return s ? plainRows(s.rows as ScreenRow[]) : [];
}

/**
 * Optimistic save. The revision check is part of the update filter, so the check
 * and the write are one atomic operation: of two saves from the same revision,
 * exactly one matches and the other gets 409.
 */
export async function saveDraft(tenantId: Types.ObjectId, userEmail: string, input: PutDraftInput): Promise<DraftDto> {
  const unknown = await findUnknownContentIds(tenantId, input.rows.flatMap((r) => r.items));
  if (unknown.length > 0) throw errors.unknownContent(unknown);

  await ensureScreen(tenantId);
  const updated = await ScreenModel.findOneAndUpdate(
    { tenantId, revision: input.expectedRevision },
    { $set: { rows: input.rows, updatedBy: userEmail, updatedAt: now() }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean<Screen>();

  if (!updated) {
    const current = await loadScreen(tenantId);
    throw errors.revisionConflict(current?.revision ?? 0);
  }
  return toDraftDto(updated);
}

/* ------------------------------------------------------------------ publish */

export async function publish(
  tenantId: Types.ObjectId,
  userEmail: string,
  input: PublishInput,
): Promise<{ version: number; created: boolean }> {
  const R = input.expectedRevision;
  await ensureScreen(tenantId);

  // Retry only covers the rare interleaving with a rollback; normally 1 iteration.
  for (let attempt = 0; attempt < 3; attempt++) {
    // Claim: "revision R is current AND not already live" → mark it live and allocate the
    // next version number, atomically. A double-click's second request cannot match.
    const claimed = await ScreenModel.findOneAndUpdate(
      { tenantId, revision: R, publishedRevision: { $ne: R } },
      { $set: { publishedRevision: R, liveRollbackOf: null }, $inc: { versionSeq: 1 } },
      { returnDocument: 'after' },
    ).lean<Screen>();

    if (claimed) {
      await VersionModel.create({
        tenantId,
        version: claimed.versionSeq,
        rows: plainRows(claimed.rows as ScreenRow[]), // exactly the rows of revision R
        note: input.note ?? null,
        publishedBy: userEmail,
        publishedAt: now(),
        sourceRevision: R,
        rollbackOf: null,
      });
      publicCache.invalidateTenant(String(tenantId));
      return { version: claimed.versionSeq, created: true };
    }

    const current = await loadScreen(tenantId);
    if (!current || current.revision !== R) throw errors.revisionConflict(current?.revision ?? 0);
    if (current.publishedRevision === R) return { version: current.versionSeq, created: false };
    // State moved between our claim and our read (e.g. a rollback) - try again.
  }
  throw errors.revisionConflict((await loadScreen(tenantId))?.revision ?? 0);
}

/* ------------------------------------------------------------------ rollback */

export async function rollback(tenantId: Types.ObjectId, userEmail: string, version: number): Promise<{ version: number }> {
  const target = await VersionModel.findOne({ tenantId, version }).lean();
  if (!target) throw errors.notFound('Version');
  await ensureScreen(tenantId);

  for (let attempt = 0; attempt < 5; attempt++) {
    const screen = await loadScreen(tenantId);
    if (!screen) throw errors.notFound('Screen');
    // A double-click: the first click already made a rollback of this version live.
    if (screen.liveRollbackOf === version) return { version: screen.versionSeq };

    // Compare-and-swap on the version counter: only one concurrent writer can advance it.
    const claimed = await ScreenModel.findOneAndUpdate(
      { tenantId, versionSeq: screen.versionSeq },
      { $set: { publishedRevision: null, liveRollbackOf: version }, $inc: { versionSeq: 1 } },
      { returnDocument: 'after' },
    ).lean<Screen>();
    if (!claimed) continue;

    await VersionModel.create({
      tenantId,
      version: claimed.versionSeq,
      rows: plainRows(target.rows as ScreenRow[]),
      note: `Rollback to version ${version}`,
      publishedBy: userEmail,
      publishedAt: now(),
      sourceRevision: null,
      rollbackOf: version,
    });
    publicCache.invalidateTenant(String(tenantId));
    return { version: claimed.versionSeq };
  }
  throw errors.revisionConflict((await loadScreen(tenantId))?.revision ?? 0);
}

/* ------------------------------------------------------------------ versions */

export interface VersionSummaryDto {
  version: number;
  note: string | null;
  publishedBy: string;
  publishedAt: string;
  rollbackOf: number | null;
  rowCount: number;
  live: boolean;
}

export async function listVersions(tenantId: Types.ObjectId): Promise<{ items: VersionSummaryDto[] }> {
  const docs = await VersionModel.find({ tenantId }).sort({ version: -1 }).limit(500).lean();
  return {
    items: docs.map((v, i) => ({
      version: v.version,
      note: v.note ?? null,
      publishedBy: v.publishedBy,
      publishedAt: v.publishedAt.toISOString(),
      rollbackOf: v.rollbackOf ?? null,
      rowCount: v.rows.length,
      live: i === 0, // the highest version is the live one
    })),
  };
}

/** The live (highest) version, or null if never published. */
export async function getLiveVersion(tenantId: Types.ObjectId) {
  const v = await VersionModel.findOne({ tenantId }).sort({ version: -1 }).lean();
  return v ? { version: v.version, rows: plainRows(v.rows as ScreenRow[]) } : null;
}
