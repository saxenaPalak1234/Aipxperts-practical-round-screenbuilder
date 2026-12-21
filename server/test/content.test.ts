import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { setNow } from '../src/lib/clock.js';
import { app, createWorld, DAY, makeItem } from './helpers.js';

type World = Awaited<ReturnType<typeof createWorld>>;

const valid = () => ({
  kind: 'show',
  title: 'New Show',
  imageUrl: 'https://picsum.photos/seed/x/400/225',
  availability: { countries: ['BR'], startsAt: '2026-01-01T00:00:00.000Z', endsAt: null },
});

describe('content: company isolation', () => {
  let w: World;
  beforeEach(async () => {
    w = await createWorld();
  });

  it("returns 404 for another company's item, and for a malformed id", async () => {
    const sunnyItem = await makeItem(w.sunny, { title: 'Sunny only' });
    expect((await w.sunnyEditor.get(`/api/content/${sunnyItem}`)).status).toBe(200);

    const cross = await w.orbitPublisher.get(`/api/content/${sunnyItem}`);
    expect(cross.status).toBe(404);
    expect(cross.body.error.code).toBe('NOT_FOUND');

    expect((await w.sunnyEditor.get('/api/content/not-an-id')).status).toBe(404);
  });

  it("lists only the caller's company items", async () => {
    await makeItem(w.sunny, { title: 'S1' });
    await makeItem(w.orbit, { title: 'O1' });
    const res = await w.orbitPublisher.get('/api/content');
    expect(res.body.items.map((i: { title: string }) => i.title)).toEqual(['O1']);
  });

  it("cannot PATCH (archive) another company's item", async () => {
    const sunnyItem = await makeItem(w.sunny);
    const res = await w.orbitPublisher.patch(`/api/content/${sunnyItem}`).send({ archived: true });
    expect(res.status).toBe(404);
    expect((await w.sunnyEditor.get(`/api/content/${sunnyItem}`)).body.archived).toBe(false);
  });

  it('rejects a tenant field in the body (tenant comes only from the session)', async () => {
    const res = await w.sunnyEditor.post('/api/content').send({ ...valid(), tenant: 'orbit' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields.tenant).toBeDefined();
  });

  it('requires a session', async () => {
    expect((await request(app).get('/api/content')).status).toBe(401);
  });
});

describe('content: create + validation', () => {
  let w: World;
  beforeEach(async () => {
    w = await createWorld();
  });

  it('creates an item (201) with a computed state', async () => {
    setNow(new Date('2026-06-01T00:00:00Z'));
    const res = await w.sunnyEditor.post('/api/content').send(valid());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: 'show', title: 'New Show', archived: false, state: 'live' });
    expect(res.body.availability).toEqual({ countries: ['BR'], startsAt: '2026-01-01T00:00:00.000Z', endsAt: null });
    expect(res.body.id).toMatch(/^[a-f\d]{24}$/);
  });

  it('reports every broken rule against its field', async () => {
    const res = await w.sunnyEditor.post('/api/content').send({
      kind: 'movie',
      title: '',
      imageUrl: 'http://insecure.example.com/a.png',
      availability: { countries: ['br', 'USA'], startsAt: '2026-02-01T00:00:00Z', endsAt: '2026-01-01T00:00:00Z' },
    });
    expect(res.status).toBe(400);
    const f = res.body.error.details.fields;
    expect(Object.keys(f)).toEqual(
      expect.arrayContaining(['kind', 'title', 'imageUrl', 'availability.countries.0', 'availability.countries.1']),
    );
  });

  it('rejects endsAt not after startsAt', async () => {
    const body = valid();
    body.availability.endsAt = body.availability.startsAt as unknown as null;
    const res = await w.sunnyEditor.post('/api/content').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields['availability.endsAt']).toBeDefined();
  });
});

describe('content: list, state, search, paging', () => {
  let w: World;
  const T = new Date('2026-06-01T12:00:00Z');
  beforeEach(async () => {
    w = await createWorld();
    setNow(T);
  });

  it('computes state; the end is exclusive', async () => {
    await makeItem(w.sunny, { title: 'ends-now', startsAt: new Date(T.getTime() - DAY), endsAt: T });
    await makeItem(w.sunny, { title: 'ends-soon', startsAt: new Date(T.getTime() - DAY), endsAt: new Date(T.getTime() + 1) });
    await makeItem(w.sunny, { title: 'future', startsAt: new Date(T.getTime() + DAY) });
    await makeItem(w.sunny, { title: 'gone', archived: true });
    const res = await w.sunnyEditor.get('/api/content');
    const state = Object.fromEntries(res.body.items.map((i: { title: string; state: string }) => [i.title, i.state]));
    expect(state).toEqual({ 'ends-now': 'expired', 'ends-soon': 'live', future: 'scheduled', gone: 'archived' });

    const live = await w.sunnyEditor.get('/api/content?state=live');
    expect(live.body.items.map((i: { title: string }) => i.title)).toEqual(['ends-soon']);
    const expired = await w.sunnyEditor.get('/api/content?state=expired');
    expect(expired.body.items.map((i: { title: string }) => i.title)).toEqual(['ends-now']);
  });

  it('searches titles case-insensitively as plain text (not a regex)', async () => {
    await makeItem(w.sunny, { title: "Mia's Garden" });
    await makeItem(w.sunny, { title: 'Dino Dig' });
    const hit = await w.sunnyEditor.get('/api/content').query({ q: "mia's" });
    expect(hit.body.items).toHaveLength(1);
    const pattern = await w.sunnyEditor.get('/api/content').query({ q: '.*' });
    expect(pattern.status).toBe(200);
    expect(pattern.body.items).toHaveLength(0);
  });

  it('pages newest-first with a cursor; nextCursor is null on the last page', async () => {
    for (let i = 1; i <= 5; i++) await makeItem(w.sunny, { title: `T${i}` });
    const p1 = await w.sunnyEditor.get('/api/content?limit=2');
    expect(p1.body.items.map((i: { title: string }) => i.title)).toEqual(['T5', 'T4']);
    const p2 = await w.sunnyEditor.get(`/api/content?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((i: { title: string }) => i.title)).toEqual(['T3', 'T2']);
    const p3 = await w.sunnyEditor.get(`/api/content?limit=2&cursor=${p2.body.nextCursor}`);
    expect(p3.body.items.map((i: { title: string }) => i.title)).toEqual(['T1']);
    expect(p3.body.nextCursor).toBeNull();
  });

  it.each(['limit=0', 'limit=101', 'limit=abc', 'kind=movie', 'state=gone', 'cursor=xyz', 'foo=1'])(
    'rejects bad query %s with 400',
    async (qs) => {
      const res = await w.sunnyEditor.get(`/api/content?${qs}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    },
  );
});
