import bcrypt from 'bcryptjs';
import type { Types } from 'mongoose';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { createApp } from '../src/app.js';
import { ContentModel } from '../src/models/content.js';
import { TenantModel } from '../src/models/tenant.js';
import { UserModel } from '../src/models/user.js';

export const app = createApp();
export const PASSWORD = 'Passw0rd!';
const DAY = 86_400_000;

export type Agent = InstanceType<typeof TestAgent>;

/** Two tenants and three users, like the brief's seed. Agents keep their session cookie. */
export async function createWorld() {
  const sunny = await TenantModel.create({ slug: 'sunny', name: 'Sunny TV' });
  const orbit = await TenantModel.create({ slug: 'orbit', name: 'Orbit Maths' });
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await UserModel.create([
    { email: 'editor@sunny.test', passwordHash, role: 'editor', tenantId: sunny._id },
    { email: 'publisher@sunny.test', passwordHash, role: 'publisher', tenantId: sunny._id },
    { email: 'publisher@orbit.test', passwordHash, role: 'publisher', tenantId: orbit._id },
  ]);
  return {
    sunny: sunny._id,
    orbit: orbit._id,
    sunnyEditor: await login('editor@sunny.test'),
    sunnyPublisher: await login('publisher@sunny.test'),
    orbitPublisher: await login('publisher@orbit.test'),
  };
}

export async function login(email: string): Promise<Agent> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return agent;
}

interface ItemOpts {
  title?: string;
  kind?: 'show' | 'game';
  countries?: string[];
  startsAt?: Date;
  endsAt?: Date | null;
  archived?: boolean;
}

/** Insert content directly (bypasses the API) so tests can place exact dates. */
export async function makeItem(tenantId: Types.ObjectId, opts: ItemOpts = {}): Promise<string> {
  const doc = await ContentModel.create({
    tenantId,
    kind: opts.kind ?? 'show',
    title: opts.title ?? 'Item',
    imageUrl: 'https://example.com/i.png',
    countries: opts.countries ?? [],
    startsAt: opts.startsAt ?? new Date(Date.now() - 10 * DAY),
    endsAt: opts.endsAt === undefined ? null : opts.endsAt,
    archived: opts.archived ?? false,
  });
  return String(doc._id);
}

export const row = (id: string, items: string[], layout: 'hero' | 'rail' = 'rail') => ({
  id,
  title: `Row ${id}`,
  layout,
  items,
});

/** Save a draft and publish it; returns the version number. */
export async function publishRows(agent: Agent, rows: unknown[]): Promise<number> {
  const draft = await agent.get('/api/screen/draft');
  const saved = await agent.put('/api/screen/draft').send({ expectedRevision: draft.body.revision, rows });
  if (saved.status !== 200) throw new Error(`save failed: ${JSON.stringify(saved.body)}`);
  const pub = await agent.post('/api/screen/publish').send({ expectedRevision: saved.body.revision });
  if (pub.status !== 201) throw new Error(`publish failed: ${JSON.stringify(pub.body)}`);
  return pub.body.version as number;
}

export { DAY };
