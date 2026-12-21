import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env, isProduction } from '../config/env.js';
import { errors } from '../lib/errors.js';
import { ROLES, type Role } from '../models/user.js';

export const SESSION_COOKIE = 'sb_session';

/** What the signed cookie carries. Everything tenant-scoped is derived from this. */
export interface Session {
  userId: string;
  email: string;
  role: Role;
  tenantId: string;
  tenantSlug: string;
}

const sessionClaims = z.object({
  sub: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  tid: z.string().regex(/^[a-f\d]{24}$/i),
  tslug: z.string(),
});

declare module 'express-serve-static-core' {
  interface Request {
    session?: Session;
  }
}

const ttlSeconds = () => Math.round(env.SESSION_TTL_HOURS * 3600);

export function issueSession(res: Response, session: Session): void {
  const token = jwt.sign(
    { email: session.email, role: session.role, tid: session.tenantId, tslug: session.tenantSlug },
    env.JWT_SECRET,
    { algorithm: 'HS256', subject: session.userId, expiresIn: ttlSeconds() },
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // not readable from JS → an XSS cannot steal the session
    sameSite: 'lax', // not sent on cross-site POST/PUT → CSRF protection (plus JSON-only bodies)
    secure: isProduction,
    path: '/',
    maxAge: ttlSeconds() * 1000,
  });
}

export function clearSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: isProduction, path: '/' });
}

function readSession(req: Request): Session | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || !token) return null;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    const claims = sessionClaims.safeParse(decoded);
    if (!claims.success) return null;
    const { sub, email, role, tid, tslug } = claims.data;
    return { userId: sub, email, role, tenantId: tid, tenantSlug: tslug };
  } catch {
    return null; // expired, tampered or wrong secret
  }
}

/** Every admin route goes through this. The tenant comes ONLY from here. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const session = readSession(req);
  if (!session) return next(errors.unauthenticated());
  req.session = session;
  next();
}

export function requireRole(role: Role) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.session) return next(errors.unauthenticated());
    if (req.session.role !== role) return next(errors.forbidden(`Only a ${role} can do this.`));
    next();
  };
}

/** Typed accessor for handlers behind `requireAuth`. */
export function sessionOf(req: Request): Session & { tenantObjectId: Types.ObjectId } {
  if (!req.session) throw errors.unauthenticated();
  return { ...req.session, tenantObjectId: new Types.ObjectId(req.session.tenantId) };
}
