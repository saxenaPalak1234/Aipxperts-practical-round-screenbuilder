import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { setNow } from '../src/lib/clock.js';
import { computeMaxAge } from '../src/modules/screen/visibility.js';
import { app, createWorld, DAY, makeItem, publishRows, row } from './helpers.js';

type World = Awaited<ReturnType<typeof createWorld>>;
const T = new Date('2026-06-01T12:00:00.000Z');
const at = (ms: number) => new Date(T.getTime() + ms);

const titles = (body: { rows: { id: string; items: { title: string }[] }[] }) =>
  Object.fromEntries(body.rows.map((r) => [r.id, r.items.map((i) => i.title)]));

describe('public API: who sees what', () => {
  let w: World;
  beforeEach(async () => {
    w = await createWorld();
    setNow(T);
  });

  it('404 TENANT_NOT_FOUND / NOT_PUBLISHED, 400 without a valid country', async () => {
    const nope = await request(app).get('/public/nope/home?country=BR');
    expect(nope.status).toBe(404);
    expect(nope.body.error.code).toBe('TENANT_NOT_FOUND');
    const unpublished = await request(app).get('/public/sunny/home?country=BR');
    expect(unpublished.status).toBe(404);
    expect(unpublished.body.error.code).toBe('NOT_PUBLISHED');
    expect((await request(app).get('/public/sunny/home')).status).toBe(400);
    expect((await request(app).get('/public/sunny/home?country=BRA')).status).toBe(400);
  });

  it('has no date option: scheduled content cannot be requested early', async () => {
    await publishRows(w.sunnyPublisher, []);
    const res = await request(app).get(`/public/sunny/home?country=BR&at=${at(10 * DAY).toISOString()}`);
    expect(res.status).toBe(400);
  });

  it('filters by country, archived, start and end; drops empty rows', async () => {
    const everywhere = await makeItem(w.sunny, { title: 'Everywhere', startsAt: at(-DAY) });
    const brOnly = await makeItem(w.sunny, { title: 'BR only', countries: ['BR'], startsAt: at(-DAY) });
    const usGb = await makeItem(w.sunny, { title: 'US+GB', countries: ['US', 'GB'], startsAt: at(-DAY) });
    const scheduled = await makeItem(w.sunny, { title: 'Scheduled', startsAt: at(5 * DAY) });
    const expired = await makeItem(w.sunny, { title: 'Expired', startsAt: at(-9 * DAY), endsAt: at(-DAY) });
    const toArchive = await makeItem(w.sunny, { title: 'Archived later', startsAt: at(-DAY) });

    await publishRows(w.sunnyPublisher, [
      row('hero', [brOnly, everywhere, toArchive], 'hero'),
      row('us', [usGb]),
      row('never', [scheduled, expired]),
    ]);
    // Archive after publishing: the published snapshot still references it, the API must hide it.
    await w.sunnyEditor.patch(`/api/content/${toArchive}`).send({ archived: true });

    const br = await request(app).get('/public/sunny/home?country=BR');
    expect(br.status).toBe(200);
    expect(br.body).toMatchObject({ tenant: 'sunny', version: 1, country: 'BR' });
    expect(titles(br.body)).toEqual({ hero: ['BR only', 'Everywhere'] });
    expect(br.body.rows[0].items[0]).toEqual({
      id: brOnly,
      kind: 'show',
      title: 'BR only',
      imageUrl: 'https://example.com/i.png',
    });

    const us = await request(app).get('/public/sunny/home?country=us');
    expect(us.body.country).toBe('US');
    expect(titles(us.body)).toEqual({ hero: ['Everywhere'], us: ['US+GB'] });
  });

  it('start is inclusive and end is exclusive (exactly at the end time the item is gone)', async () => {
    const window = await makeItem(w.sunny, { title: 'Window', startsAt: at(1000), endsAt: at(5000) });
    const always = await makeItem(w.sunny, { title: 'Always', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [window, always])]);

    const check = async (ms: number) => {
      setNow(at(ms));
      return titles((await request(app).get('/public/sunny/home?country=BR')).body).r;
    };
    expect(await check(999)).toEqual(['Always']); // before start
    expect(await check(1000)).toEqual(['Window', 'Always']); // exactly at start
    expect(await check(4999)).toEqual(['Window', 'Always']); // 1 ms before end
    expect(await check(5000)).toEqual(['Always']); // exactly at end
  });

  it("never renders another company's content even if a snapshot referenced it", async () => {
    const orbitItem = await makeItem(w.orbit, { title: 'Orbit secret', startsAt: at(-DAY) });
    const sunnyItem = await makeItem(w.sunny, { title: 'Sunny', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [sunnyItem])]);
    // Corrupt the snapshot directly to simulate a foreign id slipping in.
    const { VersionModel } = await import('../src/models/version.js');
    await VersionModel.updateOne({ tenantId: w.sunny }, { $push: { 'rows.0.items': orbitItem } });
    const res = await request(app).get('/public/sunny/home?country=BR');
    expect(titles(res.body)).toEqual({ r: ['Sunny'] });
  });

  it('serves the rolled-back rows after a rollback', async () => {
    const a = await makeItem(w.sunny, { title: 'A', startsAt: at(-DAY) });
    const b = await makeItem(w.sunny, { title: 'B', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [a])]);
    await publishRows(w.sunnyPublisher, [row('r', [b])]);
    expect(titles((await request(app).get('/public/sunny/home?country=BR')).body)).toEqual({ r: ['B'] });
    await w.sunnyPublisher.post('/api/screen/rollback').send({ version: 1 });
    const res = await request(app).get('/public/sunny/home?country=BR');
    expect(res.body.version).toBe(3);
    expect(titles(res.body)).toEqual({ r: ['A'] });
  });
});

describe('public API: caching', () => {
  let w: World;
  beforeEach(async () => {
    w = await createWorld();
    setNow(T);
  });

  it('max-age = seconds until the next start/end on this screen for this country, within [1, 60]', async () => {
    const always = await makeItem(w.sunny, { title: 'Always', startsAt: at(-DAY) });
    const endsIn30s = await makeItem(w.sunny, { title: 'Ends 30s', startsAt: at(-DAY), endsAt: at(30_000) });
    const usStartsIn10s = await makeItem(w.sunny, { title: 'US starts 10s', countries: ['US'], startsAt: at(10_000) });
    await publishRows(w.sunnyPublisher, [row('r', [always, endsIn30s, usStartsIn10s])]);

    const br = await request(app).get('/public/sunny/home?country=BR');
    expect(br.headers['cache-control']).toBe('public, max-age=30');
    const us = await request(app).get('/public/sunny/home?country=US');
    expect(us.headers['cache-control']).toBe('public, max-age=10'); // the US-only start counts for US
  });

  it('caps at 60 and floors at 1', () => {
    const base = { archived: false, countries: [] as string[] };
    expect(computeMaxAge([{ ...base, startsAt: at(-DAY), endsAt: null }], 'BR', T)).toBe(60);
    expect(computeMaxAge([{ ...base, startsAt: at(-DAY), endsAt: at(5 * 60_000) }], 'BR', T)).toBe(60);
    expect(computeMaxAge([{ ...base, startsAt: at(-DAY), endsAt: at(400) }], 'BR', T)).toBe(1);
    expect(computeMaxAge([{ ...base, startsAt: at(-DAY), endsAt: at(12_999) }], 'BR', T)).toBe(12); // rounds down
    // Archived items and other countries do not shorten the cache.
    expect(computeMaxAge([{ ...base, archived: true, startsAt: at(-DAY), endsAt: at(5000) }], 'BR', T)).toBe(60);
    expect(computeMaxAge([{ ...base, countries: ['US'], startsAt: at(5000), endsAt: null }], 'BR', T)).toBe(60);
  });

  it('sends an ETag and answers a matching If-None-Match with 304', async () => {
    const a = await makeItem(w.sunny, { title: 'A', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [a])]);
    const first = await request(app).get('/public/sunny/home?country=BR');
    const etag = first.headers.etag;
    expect(etag).toMatch(/^".+"$/);

    const again = await request(app).get('/public/sunny/home?country=BR').set('If-None-Match', etag!);
    expect(again.status).toBe(304);
    expect(again.headers.etag).toBe(etag);
    expect(again.headers['cache-control']).toMatch(/^public, max-age=\d+$/);

    const weak = await request(app).get('/public/sunny/home?country=BR').set('If-None-Match', `"x", W/${etag}`);
    expect(weak.status).toBe(304);
    const other = await request(app).get('/public/sunny/home?country=BR').set('If-None-Match', '"other"');
    expect(other.status).toBe(200);
  });

  it('a content change (archive) is visible immediately, not after the cache expires', async () => {
    const a = await makeItem(w.sunny, { title: 'A', startsAt: at(-DAY) });
    const b = await makeItem(w.sunny, { title: 'B', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [a, b])]);
    const before = await request(app).get('/public/sunny/home?country=BR');
    await w.sunnyEditor.patch(`/api/content/${a}`).send({ archived: true });
    const after = await request(app).get('/public/sunny/home?country=BR');
    expect(titles(after.body)).toEqual({ r: ['B'] });
    expect(after.headers.etag).not.toBe(before.headers.etag);
  });

  it('the server cache expires exactly at the boundary', async () => {
    const a = await makeItem(w.sunny, { title: 'A', startsAt: at(-DAY), endsAt: at(20_000) });
    const b = await makeItem(w.sunny, { title: 'B', startsAt: at(-DAY) });
    await publishRows(w.sunnyPublisher, [row('r', [a, b])]);
    await request(app).get('/public/sunny/home?country=BR'); // fills the cache
    setNow(at(20_000));
    const res = await request(app).get('/public/sunny/home?country=BR');
    expect(titles(res.body)).toEqual({ r: ['B'] });
  });
});

describe('admin preview', () => {
  let w: World;
  beforeEach(async () => {
    w = await createWorld();
    setNow(T);
  });

  it('shows the draft for any country and any date (public API cannot)', async () => {
    const future = await makeItem(w.sunny, { title: 'Future', startsAt: at(5 * DAY) });
    await w.sunnyEditor.put('/api/screen/draft').send({ expectedRevision: 0, rows: [row('r', [future])] });

    const now = await w.sunnyEditor.get('/api/screen/preview?country=BR');
    expect(now.body).toEqual({ source: 'draft', country: 'BR', at: T.toISOString(), rows: [] });

    const later = await w.sunnyEditor.get(`/api/screen/preview?country=BR&at=${at(6 * DAY).toISOString()}`);
    expect(titles(later.body)).toEqual({ r: ['Future'] });

    const published = await w.sunnyEditor.get('/api/screen/preview?source=published&country=BR');
    expect(published.body).toMatchObject({ source: 'published', rows: [] });
    expect((await w.sunnyEditor.get('/api/screen/preview?country=BR&source=x')).status).toBe(400);
    expect((await request(app).get('/api/screen/preview?country=BR')).status).toBe(401);
  });
});
