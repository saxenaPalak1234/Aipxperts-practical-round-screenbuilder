import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, errors } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(errors.notFound('Route'));
};

/** Requests with a body must be JSON: blocks HTML-form CSRF and gives clean 400s. */
export const requireJsonBody: RequestHandler = (req, _res, next) => {
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method) && Number(req.headers['content-length'] ?? 0) > 0;
  if (hasBody && !req.is('application/json')) {
    return next(errors.validation({ _: 'Content-Type must be application/json.' }));
  }
  next();
};

function isBodyParserError(err: unknown): err is { type: string; status: number } {
  return typeof err === 'object' && err !== null && 'type' in err && 'status' in err;
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  let appError: AppError;
  if (err instanceof AppError) {
    appError = err;
  } else if (isBodyParserError(err) && err.status < 500) {
    // Malformed JSON, payload too large, etc.
    appError = errors.validation({ _: 'Request body is not valid JSON.' });
  } else {
    logger.error({ err, path: req.path }, 'Unhandled error');
    appError = new AppError('INTERNAL_ERROR', 'Something went wrong.');
  }
  res.status(appError.status).json(appError.toJSON());
};
