import { z } from 'zod';
import { db, requireValue } from './config.js';
import { signedIn, adminOnly } from './auth.js';
import { detail, lockBooking, expireHolds } from './booking.js';
import { date, DAY, today } from './domain.js';
const name = z.string().trim().min(2).max(100);
const image = z
  .string()
  .max(2048)
  .regex(/^(\/images\/[\w.-]+|https:\/\/[^\s]+)$/);
const hotel = z.object({
  name,
  city: name,
  region: name,
  description: z.string().trim().min(10).max(3000),
  category: z.enum(['Beachfront', 'Nature', 'Heritage', 'City']),
  images: z.array(image).min(1).max(12),
  amenities: z.array(name).max(16),
  active: z.boolean().optional(),
});
const room = z.object({
  hotelId: z.string().min(1),
  name,
  capacity: z.number().int().min(1).max(12),
  nightlyRate: z.number().int().min(10000).max(50000000),
  active: z.boolean().optional(),
});
export function adminRoutes(r) {
  r.use('/admin', signedIn, adminOnly);
  r.get('/admin/hotels', async (req, res) =>
    res.json(await db.hotel.findMany({ include: { rooms: true }, orderBy: { name: 'asc' } })),
  );
  r.post('/admin/hotels', async (req, res) =>
    res.status(201).json(await db.hotel.create({ data: hotel.parse(req.body) })),
  );
  r.patch('/admin/hotels/:id', async (req, res) =>
    res.json(
      await db.hotel.update({
        where: { id: req.params.id },
        data: hotel.partial().parse(req.body),
      }),
    ),
  );
  r.post('/admin/rooms', async (req, res) =>
    res.status(201).json(await db.room.create({ data: room.parse(req.body) })),
  );
  r.patch('/admin/rooms/:id', async (req, res) =>
    res.json(
      await db.room.update({
        where: { id: req.params.id },
        data: room.omit({ hotelId: true }).partial().parse(req.body),
      }),
    ),
  );
  r.get('/admin/bookings', async (req, res) => {
    await expireHolds();
    res.json(
      await db.booking.findMany({
        include: { ...detail, user: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    );
  });
  r.get('/admin/customers', async (req, res) =>
    res.json(
      await db.user.findMany({
        where: { role: 'CUSTOMER' },
        select: {
          id: true,
          name: true,
          email: true,
          active: true,
          _count: { select: { bookings: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ),
  );
  r.patch('/admin/customers/:id', async (req, res) =>
    res.json(
      await db.user.update({
        where: { id: req.params.id, role: 'CUSTOMER' },
        data: z.object({ active: z.boolean() }).parse(req.body),
        select: { id: true, active: true },
      }),
    ),
  );
  r.get('/admin/payments', async (req, res) =>
    res.json(
      await db.payment.findMany({
        include: {
          booking: { select: { total: true, createdAt: true, user: { select: { name: true } } } },
        },
        orderBy: { booking: { createdAt: 'desc' } },
      }),
    ),
  );
  r.post('/admin/payments/:id/refund', async (req, res) => {
    const { reference } = z
      .object({ reference: z.string().trim().min(3).max(100) })
      .parse(req.body);
    await db.$transaction(async (tx) => {
      const b = await lockBooking(tx, req.params.id);
      if (b.payment.status === 'REFUNDED' && b.payment.refundReference === reference) return;
      requireValue(b.payment.status === 'REFUND_DUE', 409, 'Payment is not awaiting a refund');
      await tx.payment.update({
        where: { bookingId: b.id },
        data: { status: 'REFUNDED', refundReference: reference },
      });
      await tx.paymentEvent.create({
        data: { id: 'refund-' + b.id, paymentId: b.id, kind: 'refund-recorded' },
      });
    });
    res.sendStatus(204);
  });
  r.get('/admin/reports', async (req, res) => {
    const end = date.parse(req.query.to || today());
    const start = date.parse(
      req.query.from || new Date(Date.parse(end) - 29 * DAY).toISOString().slice(0, 10),
    );
    const from = new Date(start),
      until = new Date(Date.parse(end) + DAY),
      days = (until - from) / DAY;
    requireValue(days >= 1 && days <= 366, 400, 'Choose a report period of 1–366 days');
    const hotels = await db.hotel.findMany({ include: { rooms: true }, orderBy: { name: 'asc' } });
    const [payments, nights, bookings] = await Promise.all([
      db.payment.findMany({
        where: { paidAt: { gte: from, lt: until }, status: 'PAID' },
        include: { booking: { select: { total: true, room: { select: { hotelId: true } } } } },
      }),
      db.reservedNight.groupBy({
        by: ['roomId'],
        where: { day: { gte: from, lt: until }, booking: { status: 'CONFIRMED' } },
        _count: true,
      }),
      db.booking.count({ where: { createdAt: { gte: from, lt: until } } }),
    ]);
    const rows = hotels.map((h) => {
      const capacity = h.rooms.length * days,
        occupied = h.rooms.reduce(
          (s, r) => s + (nights.find((n) => n.roomId === r.id)?._count || 0),
          0,
        );
      const revenue = payments
        .filter((p) => p.booking.room.hotelId === h.id)
        .reduce((s, p) => s + p.booking.total, 0);
      return {
        name: h.name,
        revenue,
        occupied,
        capacity,
        occupancy: capacity ? occupied / capacity : 0,
      };
    });
    res.json({
      from: start,
      to: end,
      bookings,
      revenue: rows.reduce((s, v) => s + v.revenue, 0),
      occupied: rows.reduce((s, v) => s + v.occupied, 0),
      capacity: rows.reduce((s, v) => s + v.capacity, 0),
      rows,
    });
  });
}
