/**
 * `npm run seed` - wipes the database and loads seed-data.json.
 * Relative dates (startsInDays / endsInDays) are resolved against "now" at seed time.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDatabase, disconnectDatabase, syncIndexes } from '../db/connect.js';
import { logger } from '../lib/logger.js';
import { ContentModel } from '../models/content.js';
import { TenantModel } from '../models/tenant.js';
import { ScreenModel } from '../models/screen.js';
import { UserModel } from '../models/user.js';
import { VersionModel } from '../models/version.js';

const SeedItem = z.object({
  kind: z.enum(['show', 'game']),
  title: z.string(),
  imageUrl: z.string(),
  countries: z.array(z.string()),
  startsInDays: z.number(),
  endsInDays: z.number().nullable(),
});
const SeedFile = z.object({
  users: z.array(z.object({ email: z.string(), password: z.string(), role: z.enum(['editor', 'publisher']), tenant: z.string() })),
  content: z.record(z.string(), z.array(SeedItem)),
});

const TENANT_NAMES: Record<string, string> = { sunny: 'Sunny TV', orbit: 'Orbit Maths' };
const DAY_MS = 86_400_000;

export async function seed(data: z.infer<typeof SeedFile>, at = new Date()): Promise<void> {
  // Clear our collections rather than dropDatabase: managed users (e.g. Atlas readWrite)
  // are often not allowed to drop a whole database.
  await Promise.all([
    TenantModel.deleteMany({}),
    UserModel.deleteMany({}),
    ContentModel.deleteMany({}),
    ScreenModel.deleteMany({}),
    VersionModel.deleteMany({}),
  ]);
  await syncIndexes();

  const slugs = new Set([...data.users.map((u) => u.tenant), ...Object.keys(data.content)]);
  const tenants = new Map<string, mongoose.Types.ObjectId>();
  for (const slug of slugs) {
    const t = await TenantModel.create({ slug, name: TENANT_NAMES[slug] ?? slug });
    tenants.set(slug, t._id);
  }

  for (const u of data.users) {
    await UserModel.create({
      email: u.email,
      passwordHash: await bcrypt.hash(u.password, 10),
      role: u.role,
      tenantId: tenants.get(u.tenant),
    });
  }

  for (const [slug, items] of Object.entries(data.content)) {
    // Insert one by one so _id order (= "newest first" order) follows the file order.
    for (const item of items) {
      await ContentModel.create({
        tenantId: tenants.get(slug),
        kind: item.kind,
        title: item.title,
        imageUrl: item.imageUrl,
        countries: item.countries,
        startsAt: new Date(at.getTime() + item.startsInDays * DAY_MS),
        endsAt: item.endsInDays === null ? null : new Date(at.getTime() + item.endsInDays * DAY_MS),
        archived: false,
      });
    }
  }
}

export function loadSeedFile(): z.infer<typeof SeedFile> {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed-data.json');
  return SeedFile.parse(JSON.parse(readFileSync(file, 'utf8')));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  (async () => {
    await connectDatabase();
    const data = loadSeedFile();
    await seed(data);
    const counts = {
      tenants: await TenantModel.countDocuments(),
      users: await UserModel.countDocuments(),
      content: await ContentModel.countDocuments(),
    };
    logger.info(counts, 'Seed complete');
    await disconnectDatabase();
  })().catch(async (err: unknown) => {
    logger.fatal({ err }, 'Seed failed');
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  });
}
