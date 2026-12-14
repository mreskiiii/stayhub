import { z } from 'zod';
import { db, requireValue } from './config.js';
import { signedIn } from './auth.js';
import { stay, date, DAY, today } from './domain.js';
import { expireHolds } from './booking.js';
const feedback = {
  select: {
    stars: true,
    comment: true,
    createdAt: true,
    booking: { select: { user: { select: { name: true } } } },
  },
};
const query = z.object({
  q: z.string().max(120).optional(),
  category: z.string().max(40).optional(),
  sort: z.enum(['featured', 'price', 'rating']).default('featured'),
  maxPrice: z.coerce.number().int().positive().optional(),
  guests: z.coerce.number().int().min(1).max(12).default(1),
  checkIn: date.optional(),
  checkOut: date.optional(),
});
async function decorate(hotels) {
  const reviews = await db.review.findMany({
    where: { booking: { room: { hotelId: { in: hotels.map((h) => h.id) } } } },
    select: { stars: true, booking: { select: { room: { select: { hotelId: true } } } } },
  });
  return hotels.map((h) => {
    const scores = reviews.filter((v) => v.booking.room.hotelId === h.id);
    return {
      ...h,
      price: Math.min(...h.rooms.map((r) => r.nightlyRate)),
      rating: scores.length ? scores.reduce((s, v) => s + v.stars, 0) / scores.length : null,
      reviewCount: scores.length,
    };
  });
}
export function catalogRoutes(r) {
  r.get('/hotels', async (req, res) => {
    const input = query.parse(req.query);
    const rooms = {
      active: true,
      capacity: { gte: input.guests },
      nightlyRate: { lte: input.maxPrice },
    };
    if (input.checkIn || input.checkOut) {
      stay.parse(input);
      await expireHolds();
      rooms.nights = {
        none: { day: { gte: new Date(input.checkIn), lt: new Date(input.checkOut) } },
      };
    }
    const match = { contains: input.q, mode: 'insensitive' };
    const hotels = await decorate(
      await db.hotel.findMany({
        where: {
          active: true,
          category: input.category,
          OR: input.q ? ['name', 'city', 'region'].map((k) => ({ [k]: match })) : undefined,
          rooms: { some: rooms },
        },
        include: { rooms: { where: rooms, orderBy: { nightlyRate: 'asc' } } },
        orderBy: { id: 'asc' },
      }),
    );
    if (input.sort === 'price') hotels.sort((a, b) => a.price - b.price);
    if (input.sort === 'rating') hotels.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    res.json(hotels);
  });
  r.get('/hotels/:id', async (req, res) => {
    const hotel = await db.hotel.findFirst({
      where: { id: req.params.id, active: true },
      include: { rooms: { where: { active: true }, orderBy: { nightlyRate: 'asc' } } },
    });
    requireValue(hotel, 404, 'Hotel not found');
    const reviews = await db.review.findMany({
      where: { booking: { room: { hotelId: hotel.id } } },
      ...feedback,
      orderBy: { createdAt: 'desc' },
    });
    res.json({ ...(await decorate([hotel]))[0], reviews });
  });
  r.get('/rooms/:id/availability', async (req, res) => {
    const start = date.parse(req.query.from || today());
    const from = new Date(start),
      end = new Date(+from + 42 * DAY);
    await expireHolds();
    requireValue(
      await db.room.count({ where: { id: req.params.id, active: true, hotel: { active: true } } }),
      404,
      'Room unavailable',
    );
    const nights = await db.reservedNight.findMany({
      where: { roomId: req.params.id, day: { gte: from, lt: end } },
      select: { day: true },
    });
    res.json({
      from: start,
      days: 42,
      unavailable: nights.map((n) => n.day.toISOString().slice(0, 10)),
    });
  });
  r.get('/wishlist', signedIn, async (req, res) => {
    const hotels = await db.hotel.findMany({
      where: {
        active: true,
        rooms: { some: { active: true } },
        favorites: { some: { userId: req.user.id } },
      },
      include: { rooms: { where: { active: true } } },
    });
    res.json(await decorate(hotels));
  });
  r.put('/wishlist/:id', signedIn, async (req, res) => {
    const key = { userId: req.user.id, hotelId: req.params.id };
    requireValue(
      await db.hotel.count({ where: { id: key.hotelId, active: true } }),
      404,
      'Hotel not found',
    );
    await db.favorite.upsert({ where: { userId_hotelId: key }, create: key, update: {} });
    res.sendStatus(204);
  });
  r.delete('/wishlist/:id', signedIn, async (req, res) => {
    await db.favorite.deleteMany({ where: { userId: req.user.id, hotelId: req.params.id } });
    res.sendStatus(204);
  });
}
