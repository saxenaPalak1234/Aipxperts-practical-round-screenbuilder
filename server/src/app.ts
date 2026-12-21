import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler, requireJsonBody } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/routes.js';
import { contentRouter } from './modules/content/routes.js';
import { publicRouter } from './modules/public/routes.js';
import { screenRouter } from './modules/screen/routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // We set ETags ourselves on the public API; Express' automatic ETag/304 must not interfere.
  app.set('etag', false);
  app.set('query parser', 'simple'); // no nested objects from ?a[b]=c
  app.set('trust proxy', 'loopback');

  app.use(helmet());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));
  app.use(requireJsonBody);
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Admin API: never cached by browsers or proxies.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', authRouter);
  app.use('/api/content', contentRouter);
  app.use('/api/screen', screenRouter);
  app.use('/public', publicRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
