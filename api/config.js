import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
export const db = new PrismaClient();
export const origin = process.env.APP_ORIGIN || 'http://localhost:3000';
export const mode = process.env.PAYMENT_MODE || 'mock';
export const secret = process.env.JWT_SECRET || '';
if (secret.length < 32) throw Error('Generate JWT_SECRET with npm run setup:env.');
if (
  !['mock', 'midtrans'].includes(mode) ||
  (mode === 'midtrans' && !process.env.MIDTRANS_SERVER_KEY)
)
  throw Error('Invalid payment configuration.');
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireValue(condition, status, message) {
  if (!condition) throw new Problem(status, message);
}
