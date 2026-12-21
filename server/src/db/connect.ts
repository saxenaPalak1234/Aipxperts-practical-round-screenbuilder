import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import type { MongoMemoryServer } from 'mongodb-memory-server';
import { env, isProduction } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { ContentModel } from '../models/content.js';
import { ScreenModel } from '../models/screen.js';
import { TenantModel } from '../models/tenant.js';
import { UserModel } from '../models/user.js';
import { VersionModel } from '../models/version.js';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Embedded DB files live in <repo>/.data/mongo so data survives restarts and `npm run seed`. */
const EMBEDDED_DB_PATH = path.resolve(here, '../../../.data/mongo');
const EMBEDDED_PORT = 27_018;
const EMBEDDED_URI = `mongodb://127.0.0.1:${EMBEDDED_PORT}/screen-builder`;

let embedded: MongoMemoryServer | null = null;

async function tryConnect(uri: string, timeoutMs: number): Promise<boolean> {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: timeoutMs });
    return true;
  } catch {
    await mongoose.disconnect().catch(() => undefined);
    return false;
  }
}

/**
 * Connect to MongoDB.
 * - `MONGODB_URI` set → use it (Docker, Atlas, CI).
 * - otherwise → reuse an embedded mongod already running on 27018 (e.g. the API is up and
 *   you run `npm run seed`), or start one with a persistent data directory.
 */
export async function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI && isProduction) {
    // The embedded database is for local development only; never fall back to it in production.
    throw new Error('MONGODB_URI must be set in production');
  }
  if (env.MONGODB_URI) {
    await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB, serverSelectionTimeoutMS: 10_000 });
    // Log the host only - never the credentials in the URI.
    logger.info({ host: mongoose.connection.host, db: env.MONGODB_DB }, 'Connected to MongoDB (MONGODB_URI)');
  } else if (await tryConnect(EMBEDDED_URI, 1_500)) {
    logger.info({ uri: EMBEDDED_URI }, 'Connected to running embedded MongoDB');
  } else {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mkdirSync(EMBEDDED_DB_PATH, { recursive: true });
    logger.info('Starting embedded MongoDB (first run downloads the binary, ~1 min)…');
    embedded = await MongoMemoryServer.create({
      instance: { port: EMBEDDED_PORT, dbPath: EMBEDDED_DB_PATH, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(EMBEDDED_URI, { serverSelectionTimeoutMS: 10_000 });
    logger.info({ uri: EMBEDDED_URI, dbPath: EMBEDDED_DB_PATH }, 'Embedded MongoDB started');
  }
  await syncIndexes();
}

/** Make the DB indexes match the schemas (creates missing ones, drops stale ones). */
export async function syncIndexes(): Promise<void> {
  await Promise.all(
    [TenantModel, UserModel, ContentModel, ScreenModel, VersionModel].map((m) => m.syncIndexes()),
  );
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (embedded) {
    // Keep the data directory: the next start (or seed) reuses it.
    await embedded.stop({ doCleanup: false });
    embedded = null;
  }
}
