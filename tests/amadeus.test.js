import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { today, DAY } from '../api/domain.js';

Object.assign(process.env, {
  NUITEE_API_KEY: '',
  AMADEUS_CLIENT_ID: randomUUID(),
  AMADEUS_CLIENT_SECRET: randomUUID(),
  AMADEUS_ENV: 'test',
  AMADEUS_AGENT_EMAIL: 'agency@example.invalid',
  AMADEUS_BOOKING_ENABLED: 'true',
});
const { app } = await import('../api/app.js');
const { db } = await import('../api/config.js');
const { matchHotel } = await import('../api/amadeus.js');
const realFetch = globalThis.fetch;
const agent = request.agent(app);
const plus = (n) => new Date(Date.parse(today()) + n * DAY).toISOString().slice(0, 10);
const dates = { checkIn: plus(10), checkOut: plus(13), guests: 2 };
const guest = { title: 'MS', firstName: 'Test', lastName: 'Guest', phone: '+628123456789' };
let place,
  user,
  authCalls = 0,
  orderCalls = 0,
  price = '1470000',
  failSubmit = false,
  paymentType = 'NONE';
const hotelId = 'TEST0001';
const offerId = randomUUID();
const sample = () => ({
  hotel: { hotelId },
  available: true,
  offers: [
    {
      id: offerId,
      guests: { adults: 2 },
      roomQuantity: 1,
      checkInDate: dates.checkIn,
      checkOutDate: dates.checkOut,
      price: { total: price, currency: 'IDR' },
      room: { description: { text: 'Twin suite' } },
      policies: { paymentType },
    },
  ],
});
function submit(quote, key = randomUUID()) {
  return agent.post('/api/directory/orders').set('Idempotency-Key', key).send({ quote, guest });
}
async function search() {
  const result = await request(app)
    .post('/api/directory/offers')
    .send({ ids: [place.id], ...dates })
    .expect(200);
  return result.body[place.id].rates[0];
}
before(async () => {
  user = (
    await agent
      .post('/api/auth/register')
      .send({
        name: 'Travel test',
        email: randomUUID() + '@example.invalid',
        password: randomUUID(),
      })
      .expect(201)
  ).body;
  place = (await request(app).get('/api/directory?q=Bandung').expect(200)).body.items[0];
  globalThis.fetch = async (url, options) => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, 'https://test.travel.api.amadeus.com');
    if (pathname === '/v1/security/oauth2/token') {
      authCalls++;
      assert.equal(options.body.get('grant_type'), 'client_credentials');
      return Response.json({ access_token: 'test-access', expires_in: 1800 });
    }
    assert.equal(options.headers.Authorization, 'Bearer test-access');
    if (pathname.endsWith('/by-geocode'))
      return Response.json({
        data: [
          { hotelId, name: place.name, geoCode: { latitude: place.lat, longitude: place.lon } },
        ],
      });
    if (pathname === '/v3/shopping/hotel-offers') {
      assert.equal(searchParams.get('hotelIds'), hotelId);
      assert.equal(searchParams.get('adults'), '2');
      return Response.json({ data: [sample()] });
    }
    if (pathname.endsWith('/' + offerId)) return Response.json({ data: sample() });
    assert.equal(pathname, '/v2/booking/hotel-orders');
    const { data } = JSON.parse(options.body);
    assert.equal(data.guests[0].email, user.email);
    assert.equal(data.payment.method, 'TRAVEL_AGENT_ID');
    assert.equal(data.roomAssociations[0].hotelOfferId, offerId);
    orderCalls++;
    if (failSubmit) throw Error('Lost connection');
    return Response.json({
      data: {
        id: 'order-' + randomUUID(),
        hotelBookings: [
          {
            bookingStatus: 'CONFIRMED',
            hotelProviderInformation: [{ confirmationNumber: 'TEST-123' }],
          },
        ],
      },
    });
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  if (user) {
    await db.directoryOrder.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});
test('geographic match rejects distant, ambiguous and unrelated properties', () => {
  const row = { name: place.name, hotelId, geoCode: { latitude: place.lat, longitude: place.lon } };
  assert.equal(matchHotel(place, [row]), hotelId);
  assert.equal(matchHotel(place, [row, row]), null);
  assert.equal(matchHotel(place, [{ ...row, name: 'Another property' }]), null);
  assert.equal(
    matchHotel(place, [{ ...row, geoCode: { latitude: place.lat + 1, longitude: place.lon } }]),
    null,
  );
});
test('offers check signed price, guest and policy before idempotent placement', async () => {
  paymentType = 'GUARANTEE';
  const restricted = await search();
  assert.equal(restricted.bookable, false);
  assert.equal(restricted.quote, undefined);
  paymentType = 'NONE';
  const rate = await search();
  assert.equal(rate.total, price);
  assert.equal(rate.bookable, true);
  await submit(rate.quote + 'invalid').expect(409);
  price = '1480000';
  await submit(rate.quote).expect(409);
  assert.equal(orderCalls, 0);
  price = rate.total;
  const key = randomUUID();
  const created = await submit(rate.quote, key).expect(201);
  assert.equal(created.body.confirmation, 'TEST-123');
  assert.equal((await submit(rate.quote, key).expect(200)).body.id, created.body.id);
  await submit(rate.quote).expect(409);
  assert.equal(orderCalls, 1);
  assert.equal(authCalls, 1);
  await request(app).get('/api/directory/orders').expect(401);
  const trips = await agent.get('/api/directory/orders').expect(200);
  assert.equal(trips.body[0].source, 'test');
  await agent
    .post('/api/directory/orders/' + created.body.id + '/cancel-demo')
    .send({})
    .expect(404);
});
test('a lost provider response keeps the booking in review and blocks a second submit', async () => {
  dates.checkIn = plus(20);
  dates.checkOut = plus(22);
  failSubmit = true;
  const rate = await search(),
    key = randomUUID();
  const first = await submit(rate.quote, key).expect(202);
  assert.equal(first.body.status, 'REVIEW');
  await submit(rate.quote, key).expect(200);
  await submit(rate.quote).expect(409);
  assert.equal(orderCalls, 2);
});
