import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { db, origin, requireValue } from './config.js';

export const newPassword = z
  .string()
  .min(10)
  .refine((s) => Buffer.byteLength(s) <= 72, 'Use at most 72 password bytes');
export const accountEmail = z.string().trim().email().max(254).toLowerCase();
const digest = (token) => createHash('sha256').update(token).digest('hex');
const lifetime = 15 * 60 * 1000;
const localInbox = () => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
async function deliver(email, link) {
  const subject = 'Reset your StayHub password';
  const text =
    'A password reset was requested for your StayHub account. Open this link within 15 minutes:\n\n' +
    link +
    '\n\nIf you did not request this change, you can ignore this message.';
  if (process.env.SMTP_URL) {
    const mailer = nodemailer.createTransport(process.env.SMTP_URL);
    await mailer.sendMail({
      from: process.env.MAIL_FROM || 'StayHub <no-reply@stayhub.test>',
      to: email,
      subject,
      text,
    });
    return;
  }
  const folder = path.resolve('.local/mail');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = path.join(folder, Date.now() + '-' + randomBytes(5).toString('hex') + '.txt');
  await writeFile(file, 'To: ' + email + '\nSubject: ' + subject + '\n\n' + text + '\n', {
    mode: 0o600,
    flag: 'wx',
  });
}
export async function forgotPassword(req, res) {
  const { email } = z.object({ email: accountEmail }).parse(req.body);
  requireValue(
    process.env.SMTP_URL || localInbox(),
    503,
    'Password recovery is currently unavailable',
  );
  const token = randomBytes(32).toString('base64url');
  const resetDigest = digest(token);
  const result = await db.user.updateMany({
    where: { email, active: true },
    data: { resetDigest, resetExpiresAt: new Date(Date.now() + lifetime) },
  });
  // Return the same result before delivery, including for an unknown or disabled account.
  res.status(202).json({
    message: 'If this account is active, a reset link will be sent.',
    delivery: process.env.SMTP_URL ? 'email' : 'local',
  });
  if (!result.count) return;
  const link = new URL('/reset-password', origin);
  link.hash = new URLSearchParams({ token }).toString();
  try {
    await deliver(email, link.href);
  } catch {
    console.error('Password reset message delivery failed. Check mail configuration.');
    await db.user.updateMany({
      where: { resetDigest },
      data: { resetDigest: null, resetExpiresAt: null },
    });
  }
}
export async function resetPassword(req, res) {
  const { token, password } = z
    .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: newPassword })
    .parse(req.body);
  const resetDigest = digest(token);
  const where = { active: true, resetDigest, resetExpiresAt: { gt: new Date() } };
  const message = 'This link is invalid or has expired. Request a new one.';
  requireValue(await db.user.count({ where }), 400, message);
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await db.user.updateMany({
    where: { ...where, resetExpiresAt: { gt: new Date() } },
    data: {
      passwordHash,
      resetDigest: null,
      resetExpiresAt: null,
      sessionVersion: { increment: 1 },
    },
  });
  requireValue(result.count === 1, 400, message);
  res.sendStatus(204);
}
