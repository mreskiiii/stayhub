import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db, secret, requireValue } from './config.js';
const profile = { id: true, name: true, email: true, role: true, active: true };
const credentials = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(1).max(128),
});
const signup = credentials.extend({
  name: z.string().trim().min(2).max(80),
  password: z
    .string()
    .min(10)
    .refine((s) => Buffer.byteLength(s) <= 72, 'Use at most 72 password bytes'),
});
const cookie = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
};
function session(res, user) {
  const token = jwt.sign({}, secret, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: '8h',
    issuer: 'stayhub',
  });
  res.cookie('stayhub_session', token, { ...cookie, maxAge: 8 * 3600000 }).json(user);
}
export async function signedIn(req, res, next) {
  let claims;
  try {
    claims = jwt.verify(req.cookies.stayhub_session, secret, {
      algorithms: ['HS256'],
      issuer: 'stayhub',
    });
  } catch {
    return res.status(401).json({ error: 'Please sign in to continue' });
  }
  req.user = await db.user.findUnique({ where: { id: claims.sub }, select: profile });
  requireValue(req.user?.active, 401, 'Account unavailable');
  next();
}
export function adminOnly(req, res, next) {
  requireValue(req.user.role === 'ADMIN', 403, 'Administrator access required');
  next();
}
export function authRoutes(r) {
  const limit = rateLimit({
    windowMs: 15 * 60000,
    limit: 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again later.' },
  });
  r.post('/auth/register', limit, async (req, res) => {
    const { name, email, password } = signup.parse(req.body);
    const user = await db.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(password, 12) },
      select: profile,
    });
    session(res.status(201), user);
  });
  r.post('/auth/login', limit, async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await db.user.findUnique({ where: { email } });
    requireValue(
      (await bcrypt.compare(
        password,
        user?.passwordHash || '$2b$12$8eawVifdzN59mxnoMxQYy.S/RdKWPYNKDEkOWGVPjEcEUQxAAqp6G',
      )) && user?.active,
      401,
      'Invalid email or password',
    );
    const { passwordHash, ...safe } = user;
    session(res, safe);
  });
  r.get('/auth/me', signedIn, (req, res) => res.json(req.user));
  r.post('/auth/logout', (req, res) => res.clearCookie('stayhub_session', cookie).sendStatus(204));
}
