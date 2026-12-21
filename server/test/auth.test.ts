import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, createWorld, PASSWORD } from './helpers.js';

describe('auth', () => {
  beforeEach(async () => {
    await createWorld();
  });

  it('logs in, sets an HttpOnly session cookie and returns who I am', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'editor@sunny.test', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email: 'editor@sunny.test', role: 'editor', tenant: 'sunny' });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/sb_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('gives the same error for a wrong email and a wrong password', async () => {
    const wrongEmail = await request(app).post('/api/auth/login').send({ email: 'nobody@sunny.test', password: PASSWORD });
    const wrongPassword = await request(app).post('/api/auth/login').send({ email: 'editor@sunny.test', password: 'nope' });
    expect(wrongEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.body).toEqual(wrongPassword.body);
    expect(wrongEmail.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /me without a session is 401 UNAUTHENTICATED', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a tampered cookie', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'sb_session=eyJhbGciOiJIUzI1NiJ9.e30.bad');
    expect(res.status).toBe(401);
  });

  it('logout clears the cookie (204)', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'editor@sunny.test', password: PASSWORD });
    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(204);
    expect(String(out.headers['set-cookie'])).toMatch(/sb_session=;/);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects unknown login fields and non-JSON bodies with VALIDATION_ERROR', async () => {
    const extra = await request(app).post('/api/auth/login').send({ email: 'a@b.c', password: 'x', tenant: 'orbit' });
    expect(extra.status).toBe(400);
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    const form = await request(app).post('/api/auth/login').type('form').send('email=a&password=b');
    expect(form.status).toBe(400);
    const broken = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('VALIDATION_ERROR');
  });
});
