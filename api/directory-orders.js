import { createHash, randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db, secret, requireValue, Problem } from './config.js';
import { signedIn } from './auth.js';
import { stay } from './domain.js';
import { Prisma } from '@prisma/client';
import { demoRate, recheck, submitOrder } from './amadeus.js';
import { source, demoAllowed, searchRates } from './inventory.js';
import { nuiteeSource, prepareCheckout, completeCheckout } from './nuitee.js';
const searchInput = z.object({
  ids: z.array(z.string().max(60)).min(1).max(24),
  demo: z.boolean().default(false),
});
const guestInput = z.object({
  title: z.enum(['MR', 'MS', 'MRS']),
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
});
const digest = (input) => createHash('sha256').update(JSON.stringify(input)).digest('hex');
const publicOrder = {
  id: true,
  source: true,
  hotelName: true,
  room: true,
  checkIn: true,
  checkOut: true,
  guests: true,
  currency: true,
  total: true,
  status: true,
  confirmation: true,
  orderId: true,
  policy: true,
};
function signRate(rate, hotelId, place, dates, provider) {
  const { offerId, ...fields } = rate;
  if (!rate.bookable) return fields;
  const payload = {
    ...rate,
    ...dates,
    hotelId,
    placeId: place.id,
    hotelName: place.name,
    source: provider,
  };
  return {
    ...fields,
    quote: jwt.sign(payload, secret, {
      expiresIn: '10m',
      issuer: 'stayhub-directory',
      algorithm: 'HS256',
    }),
  };
}
function readQuote(token) {
  try {
    return jwt.verify(token, secret, { issuer: 'stayhub-directory', algorithms: ['HS256'] });
  } catch {
    throw new Problem(409, 'This offer expired or is invalid. Search for rooms again.');
  }
}
export function orderRoutes(router, places) {
  const limit = rateLimit({
    windowMs: 60000,
    limit: 30,
    legacyHeaders: false,
    message: { error: 'Please wait a minute before checking rates again.' },
  });
  router.post('/directory/offers', limit, async (req, res) => {
    const { ids, demo } = searchInput.parse(req.body),
      dates = stay.parse(req.body);
    requireValue(dates.guests <= 9, 400, 'Select up to nine adults.');
    requireValue(
      demo ? demoAllowed : source !== 'offline',
      503,
      'This inventory source is unavailable.',
    );
    const selected = [...new Set(ids)].map((id) => places.get(id));
    requireValue(selected.every(Boolean), 400, 'Unknown directory listing.');
    const results = demo
      ? Object.fromEntries(selected.map((p) => [p.id, demoRate(p, dates)]))
      : await searchRates(selected, dates);
    for (const place of selected) {
      const group = results[place.id];
      if (group.rates)
        group.rates = group.rates.map((rate) =>
          signRate(rate, group.hotelId, place, dates, demo ? 'demo' : source),
        );
    }
    res.json(results);
  });
  router.get('/directory/orders', signedIn, async (req, res) => {
    res.json(
      await db.directoryOrder.findMany({
        where: { userId: req.user.id },
        select: publicOrder,
        orderBy: { createdAt: 'desc' },
      }),
    );
  });
  router.post('/directory/orders', signedIn, limit, async (req, res) => {
    const userId = req.user.id;
    const requestKey = z.string().uuid().parse(req.get('Idempotency-Key'));
    const token = z.string().min(1).max(32000).parse(req.body?.quote);
    const requestHash = digest([token, req.body.guest]);
    const existing = await db.directoryOrder.findUnique({
      where: { userId_requestKey: { userId, requestKey } },
      select: { ...publicOrder, requestHash: true },
    });
    if (existing) {
      requireValue(existing.requestHash === requestHash, 409, 'Request key already used.');
      const { requestHash: ignored, ...result } = existing;
      return res.json(result);
    }
    const quote = readQuote(token);
    const demo = quote.source === 'demo';
    requireValue(
      demo ? demoAllowed : quote.source === source && source !== 'offline',
      409,
      'Offer source changed. Search again.',
    );
    const dates = stay.parse(quote);
    const guest = demo
      ? null
      : nuiteeSource
        ? guestInput
            .pick({ firstName: true, lastName: true })
            .extend({ nationality: z.literal('ID') })
            .parse(req.body.guest)
        : guestInput.parse(req.body.guest);
    const checkout = nuiteeSource ? await prepareCheckout(quote) : null;
    if (!demo && !checkout) await recheck(quote);
    const { hotelId, hotelName, placeId, room, policy, currency, total } = quote;
    const stayKey = digest([quote.source, hotelId, dates.checkIn, dates.checkOut]);
    let record;
    try {
      record = await db.directoryOrder.create({
        data: {
          userId,
          requestKey,
          requestHash,
          stayKey,
          source: quote.source,
          placeId,
          hotelId,
          hotelName,
          room,
          guests: dates.guests,
          checkIn: new Date(dates.checkIn),
          checkOut: new Date(dates.checkOut),
          currency,
          total,
          policy: checkout?.terms ? policy + '\n' + checkout.terms : policy,
          ...(checkout && {
            status: 'AWAITING_PAYMENT',
            checkout: {
              prebookId: checkout.prebookId,
              transactionId: checkout.transactionId,
              firstName: guest.firstName,
              lastName: guest.lastName,
            },
          }),
        },
      });
    } catch (e) {
      if (e.code === 'P2002')
        throw new Problem(409, 'A reservation already exists for this stay. Check My trips.');
      throw e;
    }
    if (checkout) {
      // The one-time SDK client secret is returned only to the initiating browser.
      return res.status(201).json({
        id: record.id,
        status: record.status,
        policy: record.policy,
        source: record.source,
        paymentSession: checkout.secretKey,
      });
    }
    let update;
    try {
      update = demo
        ? { status: 'CONFIRMED', orderId: 'DEMO-' + randomUUID() }
        : await submitOrder(quote, guest, req.user.email);
    } catch (e) {
      // A timed-out submit may already have reserved a room. Keep the stay locked until reconciled.
      update = e.status === 422 ? { status: 'DECLINED', stayKey: null } : { status: 'REVIEW' };
    }
    const order = await db.directoryOrder.update({
      where: { id: record.id },
      data: update,
      select: publicOrder,
    });
    res.status(order.status === 'CONFIRMED' ? 201 : 202).json(order);
  });
  router.post('/directory/orders/:id/complete', signedIn, limit, async (req, res) => {
    const where = { id: req.params.id, userId: req.user.id };
    const record = await db.directoryOrder.findFirst({ where });
    requireValue(
      record && nuiteeSource && record.source === nuiteeSource,
      404,
      'Checkout not found.',
    );
    // The redirect is untrusted. Only the provider can confirm the stored transaction.
    const claimed = await db.directoryOrder.updateMany({
      where: { ...where, status: 'AWAITING_PAYMENT' },
      data: { status: 'SUBMITTING' },
    });
    if (!claimed.count)
      return res.json(await db.directoryOrder.findFirst({ where, select: publicOrder }));
    let update;
    try {
      update = await completeCheckout(record, req.user.email);
    } catch {
      // A timeout may mean payment or reservation succeeded. Do not automatically retry.
      update = { status: 'REVIEW' };
    }
    res.json(
      await db.directoryOrder.update({
        where: { id: record.id },
        data: {
          ...update,
          checkout: {
            prebookId: record.checkout.prebookId,
            transactionId: record.checkout.transactionId,
          },
        },
        select: publicOrder,
      }),
    );
  });
  router.post('/directory/orders/:id/abandon', signedIn, async (req, res) => {
    const updated = await db.directoryOrder.updateMany({
      where: { id: req.params.id, userId: req.user.id, status: 'AWAITING_PAYMENT' },
      data: { status: 'CANCELLED', stayKey: null, checkout: Prisma.DbNull },
    });
    requireValue(updated.count, 409, 'Checkout already closed. Check My trips.');
    res.sendStatus(204);
  });
  router.post('/directory/orders/:id/cancel-demo', signedIn, async (req, res) => {
    const order = await db.directoryOrder.updateMany({
      where: { id: req.params.id, userId: req.user.id, source: 'demo' },
      data: { status: 'CANCELLED', stayKey: null },
    });
    requireValue(order.count, 404, 'Demo order not found');
    res.sendStatus(204);
  });
}
