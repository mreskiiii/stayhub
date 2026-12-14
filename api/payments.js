import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db, mode, origin, requireValue } from './config.js';
import { lockBooking, release } from './booking.js';
import { gatewayAction } from './domain.js';
import { signedIn } from './auth.js';
const hash = (text) => createHash('sha512').update(text).digest('hex');
export function validSignature(body, key) {
  const expected = hash(body.order_id + body.status_code + body.gross_amount + key);
  return (
    typeof body.signature_key === 'string' &&
    /^[0-9a-f]{128}$/.test(body.signature_key) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(body.signature_key))
  );
}
async function gateway(url, method = 'GET', body, extra = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization:
        'Basic ' + Buffer.from(process.env.MIDTRANS_SERVER_KEY + ':').toString('base64'),
      'Content-Type': 'application/json',
      ...extra,
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(7000),
  });
  requireValue(response.ok, 502, 'Payment service unavailable. Please retry.');
  return response.json();
}
export async function recordPayment(id, action, eventId, amount, provider, owner) {
  return db.$transaction(async (tx) => {
    const b = await lockBooking(tx, id);
    requireValue(
      b.payment.provider === provider && (!owner || owner === b.userId),
      404,
      'Payment not found',
    );
    requireValue(b.total === amount, 400, 'Payment amount mismatch');
    if (await tx.paymentEvent.findUnique({ where: { id: eventId } })) return;
    if (b.status === 'HELD' && b.expiresAt <= new Date()) {
      await release(tx, b, 'EXPIRED');
      b.status = 'EXPIRED';
      b.payment.status = 'VOID';
    }
    if (action === 'paid' && !['PAID', 'REFUNDED', 'REFUND_DUE'].includes(b.payment.status)) {
      const held = b.status === 'HELD';
      if (held) await tx.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
      await tx.payment.update({
        where: { bookingId: id },
        data: { status: held ? 'PAID' : 'REFUND_DUE', paidAt: new Date() },
      });
    } else if (action === 'void' && b.status === 'HELD') await release(tx, b, 'CANCELLED');
    else if (action === 'refund' && b.payment.status !== 'REFUNDED') {
      if (['HELD', 'CONFIRMED'].includes(b.status)) await release(tx, b, 'CANCELLED');
      await tx.payment.update({
        where: { bookingId: id },
        data: { status: 'REFUNDED', refundReference: eventId },
      });
    }
    await tx.paymentEvent.create({ data: { id: eventId, paymentId: id, kind: action } });
  });
}
export function paymentRoutes(r) {
  r.post('/bookings/:id/checkout', signedIn, async (req, res) => {
    const result = await db.$transaction(
      async (tx) => {
        const b = await lockBooking(tx, req.params.id);
        requireValue(b.userId === req.user.id, 404, 'Booking not found');
        requireValue(
          b.status === 'HELD' && b.expiresAt > new Date(),
          409,
          'Your reservation hold has ended',
        );
        if (b.payment.provider === 'mock') return { provider: 'mock' };
        requireValue(mode === 'midtrans', 409, 'Payment provider is unavailable');
        if (b.payment.redirectUrl) return { provider: mode, url: b.payment.redirectUrl };
        const snap = await gateway(
          'https://app.sandbox.midtrans.com/snap/v1/transactions',
          'POST',
          {
            transaction_details: { order_id: b.id, gross_amount: b.total },
            customer_details: { first_name: req.user.name, email: req.user.email },
            callbacks: { finish: origin + '/trips' },
            expiry: {
              unit: 'minutes',
              duration: Math.max(1, Math.floor((b.expiresAt - Date.now()) / 60000)),
            },
          },
          { 'Idempotency-Key': b.id },
        );
        requireValue(
          typeof snap.redirect_url === 'string' &&
            new URL(snap.redirect_url).origin === 'https://app.sandbox.midtrans.com',
          502,
          'Invalid payment redirect',
        );
        await tx.payment.update({
          where: { bookingId: b.id },
          data: { redirectUrl: snap.redirect_url },
        });
        return { provider: mode, url: snap.redirect_url };
      },
      { timeout: 12000 },
    );
    res.json(result);
  });
  r.post('/bookings/:id/mock-pay', signedIn, async (req, res) => {
    requireValue(mode === 'mock', 404, 'Payment unavailable');
    const b = await db.booking.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    requireValue(b, 404, 'Booking not found');
    requireValue(
      b.status === 'CONFIRMED' || (b.status === 'HELD' && b.expiresAt > new Date()),
      409,
      'Your reservation hold has ended',
    );
    await recordPayment(b.id, 'paid', 'mock-' + b.id, b.total, 'mock', req.user.id);
    res.json({ status: (await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status });
  });
  r.post('/payments/webhook', async (req, res) => {
    requireValue(mode === 'midtrans', 404, 'Provider disabled');
    const b = z
      .object({
        order_id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
        status_code: z.string(),
        gross_amount: z.string(),
        signature_key: z.string(),
      })
      .parse(req.body);
    requireValue(
      validSignature(b, process.env.MIDTRANS_SERVER_KEY),
      403,
      'Invalid payment signature',
    );
    const current = await gateway('https://api.sandbox.midtrans.com/v2/' + b.order_id + '/status');
    requireValue(
      current.order_id === b.order_id &&
        current.currency === 'IDR' &&
        Number(current.gross_amount) === Number(b.gross_amount),
      400,
      'Payment verification failed',
    );
    const action = gatewayAction(current.transaction_status, current.fraud_status);
    await recordPayment(
      b.order_id,
      action,
      hash([b.order_id, current.transaction_id, action].join('|')),
      Number(current.gross_amount),
      'midtrans',
    );
    res.sendStatus(200);
  });
}
