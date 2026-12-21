import { Router } from 'express';
import { now } from '../../lib/clock.js';
import { parseWith } from '../../lib/validate.js';
import { requireAuth, requireRole, sessionOf } from '../../middleware/auth.js';
import { renderRows } from './render.js';
import { PreviewQuery, PublishBody, PutDraftBody, RollbackBody } from './schemas.js';
import { getDraft, getDraftRows, getLiveVersion, listVersions, publish, rollback, saveDraft } from './service.js';

export const screenRouter = Router();
screenRouter.use(requireAuth);

screenRouter.get('/draft', async (req, res) => {
  res.json(await getDraft(sessionOf(req).tenantObjectId));
});

screenRouter.put('/draft', async (req, res) => {
  const body = parseWith(PutDraftBody, req.body);
  const s = sessionOf(req);
  res.json(await saveDraft(s.tenantObjectId, s.email, body));
});

/** Admin-only: any country, any moment. The public API deliberately has no `at`. */
screenRouter.get('/preview', async (req, res) => {
  const q = parseWith(PreviewQuery, req.query);
  const tenantId = sessionOf(req).tenantObjectId;
  const at = q.at ?? now();
  const rows =
    q.source === 'draft' ? await getDraftRows(tenantId) : ((await getLiveVersion(tenantId))?.rows ?? []);
  const rendered = await renderRows(tenantId, rows, q.country, at);
  res.json({ source: q.source, country: q.country, at: at.toISOString(), rows: rendered.rows });
});

// Role is checked before the body so an editor always gets 403.
screenRouter.post('/publish', requireRole('publisher'), async (req, res) => {
  const body = parseWith(PublishBody, req.body);
  const s = sessionOf(req);
  const result = await publish(s.tenantObjectId, s.email, body);
  res.status(result.created ? 201 : 200).json(result);
});

screenRouter.get('/versions', async (req, res) => {
  res.json(await listVersions(sessionOf(req).tenantObjectId));
});

screenRouter.post('/rollback', requireRole('publisher'), async (req, res) => {
  const { version } = parseWith(RollbackBody, req.body);
  const s = sessionOf(req);
  res.status(201).json(await rollback(s.tenantObjectId, s.email, version));
});
