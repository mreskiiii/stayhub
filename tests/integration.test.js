import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../api/app.js';
import { db } from '../api/config.js';
import { today, DAY } from '../api/domain.js';
const run = randomUUID(),
  password = randomUUID(),
  owner = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app);
const when = (n) => new Date(Date.parse(today()) + DAY * n).toISOString().slice(0, 10);
let hotel, room, user, second, booking;
const hold = (agent, key = randomUUID(), offset = 8) =>
  agent
    .post('/api/bookings')
    .set('Idempotency-Key', key)
    .send({ roomId: room.id, checkIn: when(offset), checkOut: when(offset + 2), guests: 2 });
before(async () => {
  const create = async (agent) => {
    const r = await agent
      .post('/api/auth/register')
      .send({ name: 'Test guest', email: randomUUID() + '@example.invalid', password });
    assert.equal(r.status, 201);
    return r.body;
  };
  user = await create(owner);
  second = await create(other);
  await admin
    .post('/api/auth/login')
    .send({ email: 'admin@stayhub.test', password: process.env.DEMO_PASSWORD })
    .expect(200);
  const result = await admin
    .post('/api/admin/hotels')
    .send({
      name: 'Test ' + run,
      city: 'Medan',
      region: 'Sumatra',
      category: 'City',
      description: 'An integration test property.',
      images: ['/images/suite.jpg'],
      amenities: ['Pool'],
    })
    .expect(201);
  hotel = result.body;
  room = (
    await admin
      .post('/api/admin/rooms')
      .send({ hotelId: hotel.id, name: 'Test suite', capacity: 2, nightlyRate: 123456 })
      .expect(201)
  ).body;
});
after(async () => {
  if (hotel) {
    const where = { booking: { room: { hotelId: hotel.id } } };
    await db.paymentEvent.deleteMany({ where: { payment: where } });
    await db.review.deleteMany({ where });
    await db.payment.deleteMany({ where });
    await db.booking.deleteMany({ where: { room: { hotelId: hotel.id } } });
    await db.favorite.deleteMany({ where: { hotelId: hotel.id } });
    await db.room.deleteMany({ where: { hotelId: hotel.id } });
    await db.hotel.delete({ where: { id: hotel.id } });
  }
  await db.user.deleteMany({ where: { id: { in: [user?.id, second?.id].filter(Boolean) } } });
  await db.$disconnect();
});
test('authentication, search, wishlist and administrator restrictions', async () => {
  await request(app).get('/api/bookings').expect(401);
  await owner.get('/api/admin/reports').expect(403);
  await owner
    .put('/api/wishlist/' + hotel.id)
    .send({})
    .expect(204);
  assert.ok((await owner.get('/api/wishlist')).body.some((h) => h.id === hotel.id));
  await owner.delete('/api/wishlist/' + hotel.id).expect(204);
  assert.equal(
    (await owner.get('/api/hotels').query({ q: run, sort: 'price', maxPrice: 123456 })).body[0].id,
    hotel.id,
  );
  await owner.post('/api/auth/logout').set('Origin', 'https://elsewhere.test').send({}).expect(403);
});
test('concurrent overlapping holds, request replay, adjacent dates and cancellation', async () => {
  const key = randomUUID();
  const group = await Promise.all([hold(owner, key), hold(other)]);
  assert.deepEqual(group.map((v) => v.status).sort(), [201, 409]);
  const win = group[0].status === 201 ? owner : other;
  booking = group.find((v) => v.status === 201).body;
  assert.equal(booking.total, 246912);
  assert.equal(await db.reservedNight.count({ where: { bookingId: booking.id } }), 2);
  if (win === owner) {
    assert.equal((await hold(owner, key)).body.id, booking.id);
    await hold(owner, key, 15).expect(409);
  }
  const dates = (
    await owner.get('/api/rooms/' + room.id + '/availability').query({ from: when(8) })
  ).body.unavailable;
  assert.deepEqual(dates.sort(), [when(8), when(9)]);
  const adjacent = await hold(owner, randomUUID(), 10).expect(201);
  await owner
    .post('/api/bookings/' + adjacent.body.id + '/cancel')
    .send({})
    .expect(204);
  await win
    .post('/api/bookings/' + booking.id + '/cancel')
    .send({})
    .expect(204);
  assert.equal(await db.reservedNight.count({ where: { roomId: room.id } }), 0);
});
test('checkout, receipt ownership, duplicate settlement and refund accounting', async () => {
  const key = randomUUID();
  const held = await hold(owner, key).expect(201);
  const id = held.body.id;
  assert.equal((await hold(owner, key)).body.id, id);
  await other
    .post('/api/bookings/' + id + '/checkout')
    .send({})
    .expect(404);
  await owner
    .post('/api/bookings/' + id + '/checkout')
    .send({})
    .expect(200, { provider: 'mock' });
  for (let i = 0; i < 2; i++)
    await owner
      .post('/api/bookings/' + id + '/mock-pay')
      .send({})
      .expect(200, { status: 'CONFIRMED' });
  assert.equal(await db.paymentEvent.count({ where: { paymentId: id } }), 1);
  await other.get('/api/bookings/' + id + '/invoice').expect(404);
  await other.get('/api/bookings/' + id + '/voucher').expect(404);
  await owner.get('/api/bookings/' + id + '/voucher').expect(200);
  await admin.get('/api/bookings/' + id + '/voucher').expect(200);
  const pdf = await owner
    .get('/api/bookings/' + id + '/invoice')
    .expect('Content-Type', /pdf/)
    .expect(200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  await owner
    .post('/api/bookings/' + id + '/review')
    .send({ stars: 5, comment: 'Too early' })
    .expect(403);
  await owner
    .post('/api/bookings/' + id + '/cancel')
    .send({})
    .expect(204);
  assert.equal((await db.payment.findUnique({ where: { bookingId: id } })).status, 'REFUND_DUE');
  await owner.get('/api/bookings/' + id + '/voucher').expect(409);
  await admin
    .post('/api/admin/payments/' + id + '/refund')
    .send({ reference: 'TEST-REFUND' })
    .expect(204);
});
test('expired holds release nights and completed guests can review once', async () => {
  const { body: b } = await hold(owner).expect(201);
  await db.booking.update({ where: { id: b.id }, data: { expiresAt: new Date(0) } });
  await owner.get('/api/bookings').expect(200);
  assert.equal(await db.reservedNight.count({ where: { bookingId: b.id } }), 0);
  const past = await db.booking.create({
    data: {
      roomId: room.id,
      userId: user.id,
      guests: 1,
      total: 123456,
      nightlyRate: 123456,
      checkIn: new Date(when(-2)),
      checkOut: new Date(when(-1)),
      expiresAt: new Date(0),
      requestKey: randomUUID(),
      status: 'CONFIRMED',
    },
  });
  await owner
    .post('/api/bookings/' + past.id + '/review')
    .send({ stars: 4, comment: 'A very pleasant room.' })
    .expect(201);
  await owner
    .post('/api/bookings/' + past.id + '/review')
    .send({ stars: 5, comment: 'Second review' })
    .expect(409);
  assert.equal((await owner.get('/api/hotels/' + hotel.id)).body.rating, 4);
  await admin
    .patch('/api/admin/customers/' + second.id)
    .send({ active: false })
    .expect(200);
  await other.get('/api/auth/me').expect(401);
  await admin
    .patch('/api/admin/rooms/' + room.id)
    .send({ active: false })
    .expect(200);
  assert.equal((await owner.get('/api/hotels').query({ q: run })).body.length, 0);
  await admin.get('/api/admin/reports').expect(200);
});
