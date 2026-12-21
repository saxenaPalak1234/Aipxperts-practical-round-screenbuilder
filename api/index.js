/**
 * Vercel serverless entry. Every /api/*, /public/* and /health request is rewritten here
 * (see vercel.json) and handled by the same Express app used locally.
 *
 * The database connection is opened once per function instance and reused by later
 * requests on that instance (Mongoose keeps the pool).
 */
import { createApp } from '../server/dist/app.js';
import { connectDatabase } from '../server/dist/db/connect.js';

const app = createApp();
let ready = null;

export default async function handler(req, res) {
  if (!ready) {
    ready = connectDatabase().catch((err) => {
      ready = null; // let the next request retry instead of caching the failure
      throw err;
    });
  }
  try {
    await ready;
  } catch {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Database is not reachable.' } }));
    return;
  }
  return app(req, res);
}
