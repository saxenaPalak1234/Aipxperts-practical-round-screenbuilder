import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { syncIndexes } from '../src/db/connect.js';
import { setNow } from '../src/lib/clock.js';
import { publicCache } from '../src/modules/public/cache.js';

// One throw-away MongoDB per test file (files run in parallel workers).
let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('screen-builder-test'));
  await syncIndexes(); // unique indexes are part of the concurrency guarantees under test
});

afterEach(async () => {
  setNow(null);
  publicCache.clear();
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
