import { db, mode, requireValue } from './config.js';
import { dateRange, totalFor, today } from './domain.js';
export const detail = { room: { include: { hotel: true } }, payment: true, review: true };
export async function lockBooking(tx, id) {
  const rows = await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;
  requireValue(rows.length, 404, 'Booking not found');
  return tx.booking.findUniqueOrThrow({ where: { id }, include: detail });
}
export async function release(tx, b, status) {
  await tx.reservedNight.deleteMany({ where: { bookingId: b.id } });
  await tx.booking.update({ where: { id: b.id }, data: { status } });
  await tx.payment.update({
    where: { bookingId: b.id },
    data: { status: b.payment.status === 'PAID' ? 'REFUND_DUE' : 'VOID' },
  });
}
export async function expireHolds() {
  await db.$transaction(async (tx) => {
    const rows =
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE status='HELD' AND "expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 200`;
    for (const { id } of rows)
      await release(
        tx,
        await tx.booking.findUniqueOrThrow({ where: { id }, include: { payment: true } }),
        'EXPIRED',
      );
  });
}
export async function reserve(userId, roomId, input, requestKey) {
  await expireHolds();
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
    const prior = await tx.booking.findUnique({
      where: { userId_requestKey: { userId, requestKey } },
      include: detail,
    });
    if (prior) {
      requireValue(
        prior.roomId === roomId &&
          prior.guests === input.guests &&
          +prior.checkIn === Date.parse(input.checkIn) &&
          +prior.checkOut === Date.parse(input.checkOut),
        409,
        'Request key already used for another stay',
      );
      return prior;
    }
    await tx.$queryRaw`SELECT r.id FROM "Room" r JOIN "Hotel" h ON h.id=r."hotelId" WHERE r.id=${roomId} FOR SHARE OF r,h`;
    const room = await tx.room.findUnique({ where: { id: roomId }, include: { hotel: true } });
    requireValue(room?.active && room.hotel.active, 404, 'Room unavailable');
    requireValue(input.guests <= room.capacity, 400, 'Guest count exceeds room capacity');
    const days = dateRange(input.checkIn, input.checkOut);
    const booking = await tx.booking.create({
      data: {
        userId,
        roomId,
        requestKey,
        guests: input.guests,
        checkIn: new Date(input.checkIn),
        checkOut: new Date(input.checkOut),
        nightlyRate: room.nightlyRate,
        total: totalFor(room.nightlyRate, days.length),
        expiresAt: new Date(Date.now() + 15 * 60000),
        payment: { create: { provider: mode } },
      },
    });
    await tx.reservedNight.createMany({
      data: days.map((day) => ({ roomId, day, bookingId: booking.id })),
    });
    return tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include: detail });
  });
}
export async function cancel(user, id) {
  return db.$transaction(async (tx) => {
    const b = await lockBooking(tx, id);
    requireValue(user.role === 'ADMIN' || user.id === b.userId, 404, 'Booking not found');
    if (b.status === 'CANCELLED') return;
    requireValue(
      ['HELD', 'CONFIRMED'].includes(b.status) && b.checkIn.toISOString().slice(0, 10) >= today(),
      409,
      'This stay can no longer be cancelled',
    );
    await release(tx, b, 'CANCELLED');
  });
}
