import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { now } from '../../lib/clock.js';
import { errors } from '../../lib/errors.js';
import { parseWith } from '../../lib/validate.js';
import { TenantModel } from '../../models/tenant.js';
import { renderRows } from '../screen/render.js';
import { countryCode } from '../screen/schemas.js';
import { MAX_AGE_CEILING, maxAgeUntil } from '../screen/visibility.js';
import { getLiveVersion } from '../screen/service.js';
import { publicCache } from './cache.js';

const HomeQuery = z.strictObject({ country: countryCode });
const HomeParams = z.object({ tenant: z.string().min(1).max(64) });

export const publicRouter = Router();

// Apps on any origin may read the public screen (no cookies involved).
publicRouter.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

function etagFor(body: unknown): string {
  return `"${createHash('sha256').update(JSON.stringify(body)).digest('base64url').slice(0, 27)}"`;
}

/** RFC 9110: If-None-Match is a list; comparison is weak (ignore W/); `*` matches anything. */
function matchesIfNoneMatch(req: Request, etag: string): boolean {
  const header = req.headers['if-none-match'];
  if (!header) return false;
  const strip = (t: string) => t.trim().replace(/^W\//, '');
  return header.split(',').some((t) => t.trim() === '*' || strip(t) === strip(etag));
}

publicRouter.get('/:tenant/home', async (req, res) => {
  const { country } = parseWith(HomeQuery, req.query);
  const { tenant: slug } = parseWith(HomeParams, req.params);

  const tenant = await TenantModel.findOne({ slug: slug.toLowerCase() }).lean();
  if (!tenant) throw errors.tenantNotFound();
  const live = await getLiveVersion(tenant._id);
  if (!live) throw errors.notPublished();

  const at = now();
  const tenantId = String(tenant._id);
  const key = publicCache.key(tenantId, live.version, country);
  let entry = publicCache.get(key, at.getTime());

  if (!entry) {
    const rendered = await renderRows(tenant._id, live.rows, country, at);
    const body = { tenant: tenant.slug, version: live.version, country, rows: rendered.rows };
    // Server copy expires at the exact boundary (or after 60 s). The HTTP max-age can't go
    // below 1 s by contract, but our own cache can and must: a kid never sees a stale item.
    const ceiling = at.getTime() + MAX_AGE_CEILING * 1000;
    const expiresAtMs = rendered.nextChangeMs === null ? ceiling : Math.min(ceiling, rendered.nextChangeMs);
    entry = { body, etag: etagFor(body), expiresAtMs };
    publicCache.set(key, entry);
  }

  // Remaining lifetime of this exact body (a cache hit is younger than its full max-age).
  const maxAge = maxAgeUntil(entry.expiresAtMs, at.getTime());
  res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
  res.setHeader('ETag', entry.etag);

  if (matchesIfNoneMatch(req, entry.etag)) {
    res.status(304).end();
    return;
  }
  res.status(200).json(entry.body);
});
