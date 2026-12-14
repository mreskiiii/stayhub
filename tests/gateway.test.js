import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import request from 'supertest';
// This test file gets its own Node test process and isolated payment configuration.
process.env.PAYMENT_MODE = 'midtrans';
process.env.MIDTRANS_SERVER_KEY = randomUUID();
const { app } = await import('../api/app.js');
const { db } = await import('../api/config.js');
const { today, DAY } = await import('../api/domain.js');
const agent = request.agent(app),
  run = randomUUID();
let user,
  hotel,
  room,
  b,
  originalFetch,
  gatewayStatus = 'pending',
  calls = 0;
before(async () => {
  user = (
    await agent
      .post('/api/auth/register')
      .send({ name: 'Gateway tester', email: run + '@example.invalid', password: randomUUID() })
      .expect(201)
  ).body;
  hotel = await db.hotel.create({
    data: {
      name: 'Gateway fixture',
      city: 'Solo',
      region: 'Java',
      category: 'City',
      description: 'Gateway test',
      images: [],
      amenities: [],
    },
  });
  room = await db.room.create({
    data: { hotelId: hotel.id, name: 'Suite', capacity: 2, nightlyRate: 100000 },
  });
  const checkIn = today(),
    checkOut = new Date(Date.parse(checkIn) + DAY).toISOString().slice(0, 10);
  b = (
    await agent
      .post('/api/bookings')
      .set('Idempotency-Key', run)
      .send({ roomId: room.id, checkIn, checkOut, guests: 1 })
      .expect(201)
  ).body;
  originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.match(options.headers.Authorization, /^Basic /);
    if (url.includes('/snap/v1/transactions')) {
      calls++;
      assert.equal(JSON.parse(options.body).transaction_details.gross_amount, b.total);
      return Response.json({ redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/test' });
    }
    assert.equal(url, 'https://api.sandbox.midtrans.com/v2/' + b.id + '/status');
    return Response.json({
      order_id: b.id,
      transaction_id: run,
      currency: 'IDR',
      gross_amount: b.total + '.00',
      transaction_status: gatewayStatus,
    });
  };
});
after(async () => {
  if (originalFetch) globalThis.fetch = originalFetch;
  if (b) {
    await db.paymentEvent.deleteMany({ where: { paymentId: b.id } });
    await db.payment.delete({ where: { bookingId: b.id } });
    await db.booking.delete({ where: { id: b.id } });
  }
  if (room) await db.room.delete({ where: { id: room.id } });
  if (hotel) await db.hotel.delete({ where: { id: hotel.id } });
  if (user) await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
});
test('Snap session reuse, verified callbacks, replay and late settlement', async () => {
  for (let i = 0; i < 2; i++)
    await agent
      .post('/api/bookings/' + b.id + '/checkout')
      .send({})
      .expect(200);
  assert.equal(calls, 1);
  await agent
    .post('/api/bookings/' + b.id + '/mock-pay')
    .send({})
    .expect(404);
  const notification = {
    order_id: b.id,
    status_code: '200',
    gross_amount: b.total + '.00',
    signature_key: 'invalid',
  };
  const notify = () => request(app).post('/api/payments/webhook').send(notification);
  await notify().expect(403);
  notification.signature_key = createHash('sha512')
    .update(b.id + '200' + notification.gross_amount + process.env.MIDTRANS_SERVER_KEY)
    .digest('hex');
  await notify().expect(200);
  assert.equal((await db.booking.findUnique({ where: { id: b.id } })).status, 'HELD');
  await agent
    .post('/api/bookings/' + b.id + '/cancel')
    .send({})
    .expect(204);
  gatewayStatus = 'settlement';
  await Promise.all([notify().expect(200), notify().expect(200)]);
  assert.equal((await db.payment.findUnique({ where: { bookingId: b.id } })).status, 'REFUND_DUE');
  assert.equal(await db.reservedNight.count({ where: { bookingId: b.id } }), 0);
  assert.equal(await db.paymentEvent.count({ where: { paymentId: b.id, kind: 'paid' } }), 1);
  gatewayStatus = 'refund';
  await notify().expect(200);
  assert.equal((await db.payment.findUnique({ where: { bookingId: b.id } })).status, 'REFUNDED');
});
