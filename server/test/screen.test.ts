import { beforeEach, describe, expect, it } from 'vitest';
import { VersionModel } from '../src/models/version.js';
import { createWorld, makeItem, publishRows, row } from './helpers.js';

type World = Awaited<ReturnType<typeof createWorld>>;

describe('draft: safe saving', () => {
  let w: World;
  let item: string;
  beforeEach(async () => {
    w = await createWorld();
    item = await makeItem(w.sunny);
  });

  it('a company with no screen gets revision 0 and no rows', async () => {
    const res = await w.orbitPublisher.get('/api/screen/draft');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ revision: 0, rows: [], publishedRevision: null, updatedBy: null, updatedAt: null });
  });

  it('saves with revision + 1 and records who saved', async () => {
    const res = await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [row('a', [item])] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ revision: 1, updatedBy: 'editor@sunny.test', rows: [row('a', [item])] });
  });

  it('a stale save gets 409 with the current revision', async () => {
    await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [] });
    await w.sunnyPublisher.put('/api/screen/draft').send({ expectedRevision: 1, rows: [row('b', [item])] });
    const stale = await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 1, rows: [] });
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({
      error: { code: 'REVISION_CONFLICT', message: 'Someone else changed the screen.', details: { currentRevision: 2 } },
    });
    // The newer save survived.
    expect((await w.sunnyEditor.get('/api/screen/draft')).body.rows).toEqual([row('b', [item])]);
  });

  it('two saves at the same moment: exactly one wins, one gets 409', async () => {
    await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [] });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        (i % 2 ? w.sunnyEditor : w.sunnyPublisher).put('/api/screen/draft').send({ expectedRevision: 1, rows: [row(`r${i}`, [item])] }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409, 409, 409]);
    expect((await w.sunnyEditor.get('/api/screen/draft')).body.revision).toBe(2);
  });

  it('two first-ever saves (revision 0) at the same moment: one wins', async () => {
    const results = await Promise.all([
      w.orbitPublisher.put('/api/screen/draft').send({ expectedRevision: 0, rows: [] }),
      w.orbitPublisher.put('/api/screen/draft').send({ expectedRevision: 0, rows: [] }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("rejects another company's item with UNKNOWN_CONTENT listing the ids", async () => {
    const orbitItem = await makeItem(w.orbit);
    const res = await w.sunnyEditor
      .put('/api/screen/draft')
      .send({ expectedRevision: 0, rows: [row('a', [item, orbitItem, 'garbage'])] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNKNOWN_CONTENT');
    expect(res.body.error.details.ids.sort()).toEqual([orbitItem, 'garbage'].sort());
    expect((await w.sunnyEditor.get('/api/screen/draft')).body.revision).toBe(0);
  });

  it('rejects archived items', async () => {
    const archived = await makeItem(w.sunny, { archived: true });
    const res = await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [row('a', [archived])] });
    expect(res.status).toBe(400);
    expect(res.body.error.details.ids).toEqual([archived]);
  });

  it('enforces row rules', async () => {
    const six = await Promise.all(Array.from({ length: 6 }, () => makeItem(w.sunny)));
    const bad = [
      [row('h', six, 'hero')], // hero > 5
      [row('a', [item]), row('a', [item])], // duplicate row id
      [row('a', [item, item])], // repeated item
      [row('a', [])], // empty row
      Array.from({ length: 21 }, (_, i) => row(`r${i}`, [item])), // > 20 rows
      [{ ...row('a', [item]), layout: 'grid' }],
      [{ ...row('a', [item]), title: '' }],
      [{ ...row('a', [item]), extra: true }],
    ];
    for (const rows of bad) {
      const res = await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows });
      expect(res.status, JSON.stringify(rows).slice(0, 80)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const ok = await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [row('h', six.slice(0, 5), 'hero')] });
    expect(ok.status).toBe(200);
  });
});

describe('publish & rollback', () => {
  let w: World;
  let item: string;
  beforeEach(async () => {
    w = await createWorld();
    item = await makeItem(w.sunny);
  });

  it('editors get 403 on publish and rollback (checked on the server)', async () => {
    const pub = await w.sunnyEditor.post('/api/screen/publish').send({ expectedRevision: 0 });
    expect(pub.status).toBe(403);
    expect(pub.body.error.code).toBe('FORBIDDEN');
    const rb = await w.sunnyEditor.post('/api/screen/rollback').send({ version: 1 });
    expect(rb.status).toBe(403);
  });

  it('a double-click publish creates exactly one version', async () => {
    const saved = await w.sunnyPublisher.put('/api/screen/draft').send({ expectedRevision: 0, rows: [row('a', [item])] });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => w.sunnyPublisher.post('/api/screen/publish').send({ expectedRevision: saved.body.revision })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(4);
    for (const r of results) expect(r.body.version).toBe(1);
    expect(results.find((r) => r.status === 201)?.body).toEqual({ version: 1, created: true });
    expect(results.find((r) => r.status === 200)?.body).toEqual({ version: 1, created: false });
    expect(await VersionModel.countDocuments({ tenantId: w.sunny })).toBe(1);
  });

  it('publishing an already-live revision returns the same version (200)', async () => {
    const v = await publishRows(w.sunnyPublisher, [row('a', [item])]);
    const draft = await w.sunnyPublisher.get('/api/screen/draft');
    expect(draft.body.publishedRevision).toBe(draft.body.revision);
    const again = await w.sunnyPublisher.post('/api/screen/publish').send({ expectedRevision: draft.body.revision });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ version: v, created: false });
  });

  it('publishing an old revision is 409', async () => {
    await w.sunnyPublisher.put('/api/screen/draft').send({ expectedRevision: 0, rows: [] });
    await w.sunnyPublisher.put('/api/screen/draft').send({ expectedRevision: 1, rows: [row('a', [item])] });
    const res = await w.sunnyPublisher.post('/api/screen/publish').send({ expectedRevision: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ currentRevision: 2 });
  });

  it('rollback creates a new version with the old rows and leaves the draft alone', async () => {
    const item2 = await makeItem(w.sunny);
    await publishRows(w.sunnyPublisher, [row('v1', [item])]);
    await publishRows(w.sunnyPublisher, [row('v2', [item2])]);
    const draftBefore = (await w.sunnyPublisher.get('/api/screen/draft')).body;

    const rb = await w.sunnyPublisher.post('/api/screen/rollback').send({ version: 1 });
    expect(rb.status).toBe(201);
    expect(rb.body).toEqual({ version: 3 });

    const v3 = await VersionModel.findOne({ tenantId: w.sunny, version: 3 }).lean();
    expect(v3?.rows.map((r) => r.id)).toEqual(['v1']);
    expect(v3?.rollbackOf).toBe(1);
    expect((await w.sunnyPublisher.get('/api/screen/draft')).body).toEqual({ ...draftBefore, publishedRevision: null });

    const list = await w.sunnyPublisher.get('/api/screen/versions');
    expect(list.body.items.map((v: { version: number; live: boolean }) => [v.version, v.live])).toEqual([
      [3, true],
      [2, false],
      [1, false],
    ]);
    expect(list.body.items[0]).toMatchObject({ rollbackOf: 1, rowCount: 1, publishedBy: 'publisher@sunny.test' });
  });

  it('after a rollback, publishing the current draft again creates a new version', async () => {
    await publishRows(w.sunnyPublisher, [row('v1', [item])]);
    await publishRows(w.sunnyPublisher, [row('v2', [item])]);
    await w.sunnyPublisher.post('/api/screen/rollback').send({ version: 1 });
    const draft = (await w.sunnyPublisher.get('/api/screen/draft')).body;
    const res = await w.sunnyPublisher.post('/api/screen/publish').send({ expectedRevision: draft.revision });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ version: 4, created: true });
  });

  it('a double-click rollback creates one version', async () => {
    await publishRows(w.sunnyPublisher, [row('v1', [item])]);
    await publishRows(w.sunnyPublisher, [row('v2', [item])]);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => w.sunnyPublisher.post('/api/screen/rollback').send({ version: 1 })),
    );
    expect(new Set(results.map((r) => r.body.version))).toEqual(new Set([3]));
    expect(await VersionModel.countDocuments({ tenantId: w.sunny })).toBe(3);
  });

  it("rollback to an unknown (or another company's) version is 404", async () => {
    await publishRows(w.orbitPublisher, []);
    const res = await w.sunnyPublisher.post('/api/screen/rollback').send({ version: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it("versions are per company", async () => {
    await publishRows(w.sunnyPublisher, [row('a', [item])]);
    const orbit = await w.orbitPublisher.get('/api/screen/versions');
    expect(orbit.body.items).toEqual([]);
  });
});
