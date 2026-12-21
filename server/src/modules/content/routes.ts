import { Router } from 'express';
import { parseWith } from '../../lib/validate.js';
import { requireAuth, sessionOf } from '../../middleware/auth.js';
import { CreateContentBody, ListContentQuery, PatchContentBody } from './schemas.js';
import { createContent, getContent, listContent, patchContent } from './service.js';

export const contentRouter = Router();
contentRouter.use(requireAuth);

contentRouter.get('/', async (req, res) => {
  const query = parseWith(ListContentQuery, req.query);
  res.json(await listContent(sessionOf(req).tenantObjectId, query));
});

contentRouter.get('/:id', async (req, res) => {
  res.json(await getContent(sessionOf(req).tenantObjectId, req.params.id));
});

contentRouter.post('/', async (req, res) => {
  const body = parseWith(CreateContentBody, req.body);
  res.status(201).json(await createContent(sessionOf(req).tenantObjectId, body));
});

contentRouter.patch('/:id', async (req, res) => {
  const body = parseWith(PatchContentBody, req.body);
  res.json(await patchContent(sessionOf(req).tenantObjectId, req.params.id, body));
});
