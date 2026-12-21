import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { errors } from '../../lib/errors.js';
import { parseWith } from '../../lib/validate.js';
import { clearSession, issueSession, requireAuth, sessionOf, type Session } from '../../middleware/auth.js';
import { TenantModel } from '../../models/tenant.js';
import { UserModel } from '../../models/user.js';

const LoginBody = z.strictObject({
  email: z.string().trim().toLowerCase().min(1, 'Email is required.').max(254),
  password: z.string().min(1, 'Password is required.').max(200),
});

/**
 * Compared against when the email does not exist, so a wrong email costs the same
 * bcrypt work as a wrong password (no user-enumeration by timing).
 */
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 10);

const meDto = (s: Pick<Session, 'email' | 'role' | 'tenantSlug'>) => ({
  email: s.email,
  role: s.role,
  tenant: s.tenantSlug,
});

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { email, password } = parseWith(LoginBody, req.body);
  const user = await UserModel.findOne({ email }).lean();
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw errors.invalidCredentials();

  const tenant = await TenantModel.findById(user.tenantId).lean();
  if (!tenant) throw errors.invalidCredentials();

  const session: Session = {
    userId: String(user._id),
    email: user.email,
    role: user.role,
    tenantId: String(tenant._id),
    tenantSlug: tenant.slug,
  };
  issueSession(res, session);
  res.status(200).json(meDto(session));
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json(meDto(sessionOf(req)));
});
