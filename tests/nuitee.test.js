import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { today, DAY } from '../api/domain.js';

Object.assign(process.env, {
  AMADEUS_CLIENT_ID: '',
  AMADEUS_CLIENT_SECRET: '',
  NUITEE_API_KEY: 'sand_' + randomUUID(),
  NUITEE_BOOKING_ENABLED: 'true',
});
const { app } = await import('../api/app.js');
const { db } = await import('../api/config.js');
const original = globalThis.fetch;
const agent = request.agent(app);
let place,
  user,
  bookingCalls = 0,
  fail = false,
  price = 890000,
  available = true,
  changed = false;
const hotelId = 'lp1234';
const plus = (n) => new Date(Date.parse(today()) + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: plus(20), checkOut: plus(22), guests: 2 };
const guest = { firstName: 'Example', lastName: 'Guest', nationality: 'ID' };
const offer = () => ({
  offerId: 'room-offer',
  rates: [
    {
      name: 'Superior Twin',
      boardName: 'Breakfast',
      adultCount: 2,
      cancellationPolicies: { refundableTag: 'NRFN' },
      retailRate: {
        total: [{ amount: price, currency: 'IDR' }],
        taxesAndFees: [{ included: true }],
      },
    },
  ],
});
before(async () => {
  user = (
    await agent
      .post('/api/auth/register')
      .send({
        name: 'Guest User',
        email: randomUUID() + '@example.invalid',
        password: randomUUID(),
      })
      .expect(201)
  ).body;
  const found = (await request(app).get('/api/directory?q=Semarang').expect(200)).body;
  assert.equal(found.source, 'nuitee-test');
  assert.equal(found.demoAllowed, false);
  place = found.items[0];
  globalThis.fetch = async (url, opts) => {
    const { hostname, pathname, searchParams } = new URL(url);
    assert.equal(opts.headers['X-API-Key'], process.env.NUITEE_API_KEY);
    const body = opts.body && JSON.parse(opts.body);
    const ok = (data) => Response.json({ data });
    if (pathname === '/v3.0/data/hotels') {
      assert.equal(hostname, 'api.liteapi.travel');
      assert.equal(searchParams.get('countryCode'), 'ID');
      return ok([
        { id: hotelId, name: place.name, location: { latitude: place.lat, longitude: place.lon } },
      ]);
    }
    if (pathname === '/v3.0/hotels/rates') {
      assert.deepEqual(body.hotelIds, [hotelId]);
      assert.equal(body.checkin, stay.checkIn);
      assert.equal(body.checkout, stay.checkOut);
      assert.equal(body.occupancies[0].adults, 2);
      assert.equal(body.guestNationality, 'ID');
      assert.equal(body.currency, 'IDR');
      return ok(available ? [{ hotelId, roomTypes: [offer()] }] : []);
    }
    assert.equal(hostname, 'book.liteapi.travel');
    if (pathname === '/v3.0/rates/prebook') {
      assert.deepEqual(body, { offerId: 'room-offer', usePaymentSdk: true });
      const room = offer();
      if (changed) room.rates[0].cancellationPolicies.refundableTag = 'RFN';
      return ok({
        hotelId,
        roomTypes: [room],
        price,
        currency: 'IDR',
        checkin: stay.checkIn,
        checkout: stay.checkOut,
        prebookId: 'prebook-test',
        transactionId: 'payment-test',
        secretKey: 'sdk-session',
        termsAndConditions: 'Hotel rules',
      });
    }
    assert.equal(pathname, '/v3.0/rates/book');
    assert.deepEqual(body.payment, { method: 'TRANSACTION_ID', transactionId: 'payment-test' });
    assert.equal(body.prebookId, 'prebook-test');
    assert.equal(body.guests[0].firstName, guest.firstName);
    assert.equal(body.holder.email, user.email);
    bookingCalls++;
    if (fail) throw Error('Response lost');
    return ok({ bookingId: 'test-order', hotelConfirmationCode: 'test-code', status: 'CONFIRMED' });
  };
});
after(async () => {
  globalThis.fetch = original;
  if (user) {
    await db.directoryOrder.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});
const search = async () => {
  const res = await request(app)
    .post('/api/directory/offers')
    .send({ ids: [place.id], ...stay })
    .expect(200);
  assert.ok(!res.text.includes(process.env.NUITEE_API_KEY));
  return res.body[place.id];
};
const checkout = (quote, key = randomUUID()) =>
  agent.post('/api/directory/orders').set('Idempotency-Key', key).send({ quote, guest });
const complete = (id) =>
  agent.post('/api/directory/orders/' + id + '/complete').send({ transactionId: 'ignored' });
test('Nuitée shows no invented rate, refuses changed prices and terms', async () => {
  available = false;
  assert.equal((await search()).state, 'no-offer');
  available = true;
  const rate = (await search()).rates[0];
  assert.equal(rate.total, '890000');
  assert.equal(rate.bookable, true);
  price++;
  await checkout(rate.quote).expect(409);
  price--;
  changed = true;
  await checkout(rate.quote).expect(409);
  changed = false;
  assert.equal(bookingCalls, 0);
});
test('an abandoned checkout cannot book, a lost response stays locked', async () => {
  const { quote } = (await search()).rates[0];
  const a = (await checkout(quote).expect(201)).body;
  await agent
    .post('/api/directory/orders/' + a.id + '/abandon')
    .send({})
    .expect(204);
  assert.equal((await complete(a.id)).body.status, 'CANCELLED');
  assert.equal(bookingCalls, 0);
  fail = true;
  const b = (await checkout(quote).expect(201)).body;
  assert.equal((await complete(b.id)).body.status, 'REVIEW');
  await checkout(quote).expect(409);
  assert.equal(bookingCalls, 1);
  fail = false;
});
test('Nuitée uses the stored SDK transaction once and preserves the supplier reference', async () => {
  stay.checkIn = plus(25);
  stay.checkOut = plus(27);
  const { quote } = (await search()).rates[0];
  const key = randomUUID();
  const { body } = await checkout(quote, key).expect(201);
  assert.equal(body.status, 'AWAITING_PAYMENT');
  assert.equal(body.paymentSession, 'sdk-session');
  assert.equal((await checkout(quote, key)).body.paymentSession, undefined);
  const beforeCalls = bookingCalls;
  await Promise.all([complete(body.id).expect(200), complete(body.id).expect(200)]);
  const done = await complete(body.id).expect(200);
  assert.equal(done.body.status, 'CONFIRMED');
  assert.equal(done.body.confirmation, 'test-code');
  assert.equal(bookingCalls, beforeCalls + 1);
  const list = await agent.get('/api/directory/orders').expect(200);
  assert.doesNotMatch(list.text, /sdk-session|payment-test|prebook-test/);
});
