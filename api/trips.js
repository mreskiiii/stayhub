import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { db, requireValue } from './config.js';
import { signedIn } from './auth.js';
import { reserve, cancel, detail, expireHolds } from './booking.js';
import { stay, today } from './domain.js';
export function tripRoutes(r) {
  r.post('/bookings', signedIn, async (req, res) => {
    const key = z.string().uuid().parse(req.get('Idempotency-Key'));
    const input = stay.parse(req.body),
      roomId = z.string().min(1).max(80).parse(req.body.roomId);
    res.status(201).json(await reserve(req.user.id, roomId, input, key));
  });
  r.get('/bookings', signedIn, async (req, res) => {
    await expireHolds();
    res.json(
      await db.booking.findMany({
        where: { userId: req.user.id },
        include: detail,
        orderBy: { createdAt: 'desc' },
      }),
    );
  });
  r.post('/bookings/:id/cancel', signedIn, async (req, res) => {
    await cancel(req.user, req.params.id);
    res.sendStatus(204);
  });
  r.post('/bookings/:id/review', signedIn, async (req, res) => {
    const data = z
      .object({
        stars: z.number().int().min(1).max(5),
        comment: z.string().trim().min(5).max(1500),
      })
      .parse(req.body);
    const b = await db.booking.findFirst({
      where: {
        id: req.params.id,
        userId: req.user.id,
        status: 'CONFIRMED',
        checkOut: { lte: new Date(today()) },
      },
    });
    requireValue(b, 403, 'Reviews open after a completed stay');
    res.status(201).json(await db.review.create({ data: { bookingId: b.id, ...data } }));
  });
  r.get('/bookings/:id/invoice', signedIn, async (req, res) => {
    const b = await db.booking.findFirst({
      where: { id: req.params.id, ...(req.user.role === 'ADMIN' ? {} : { userId: req.user.id }) },
      include: { ...detail, user: { select: { name: true } } },
    });
    requireValue(b, 404, 'Booking not found');
    requireValue(b.payment.paidAt, 409, 'Invoice available after payment');
    const doc = new PDFDocument({
      margin: 58,
      size: 'A4',
      info: { Title: 'StayHub invoice ' + b.id },
    });
    res.type('application/pdf').attachment('StayHub-' + b.id + '.pdf');
    doc.pipe(res);
    const money = (v) => 'IDR ' + v.toLocaleString('en-US');
    doc.fillColor('#0D9488').font('Times-Bold').fontSize(34).text('StayHub').moveDown();
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(20).text('Booking invoice').moveDown();
    doc
      .font('Helvetica')
      .fontSize(12)
      .text('Reference  ' + b.id)
      .text('Issued  ' + b.payment.paidAt.toISOString().slice(0, 10))
      .text('Guest  ' + b.user.name)
      .moveDown();
    doc
      .fontSize(18)
      .text(b.room.hotel.name)
      .fontSize(12)
      .text(b.room.name + '  |  ' + b.room.hotel.city)
      .text(b.checkIn.toISOString().slice(0, 10) + ' to ' + b.checkOut.toISOString().slice(0, 10))
      .moveDown();
    doc
      .text(b.total / b.nightlyRate + ' nights at ' + money(b.nightlyRate))
      .text('Total paid  ' + money(b.total))
      .text('Payment status  ' + b.payment.status)
      .end();
  });
}
