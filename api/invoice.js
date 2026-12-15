import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
const resolve = createRequire(import.meta.url).resolve;
const navy = '#102A30',
  teal = '#126C63',
  ink = '#192F35',
  muted = '#51666B',
  line = '#D9E4E2';
const money = (v) => 'Rp ' + v.toLocaleString('id-ID');
const day = (date, zone = 'UTC') =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: zone,
  }).format(date);
const statuses = { PAID: 'Paid', REFUND_DUE: 'Refund pending', REFUNDED: 'Refunded' };
export function bookingInvoice(b) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: { Title: 'StayHub booking invoice ' + b.id, Author: 'StayHub' },
  });
  doc.registerFont(
    'Display',
    resolve('@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff'),
  );
  for (const [name, weight] of [
    ['Body', 400],
    ['Bold', 600],
  ])
    doc.registerFont(
      name,
      resolve('@fontsource/inter/files/inter-latin-' + weight + '-normal.woff'),
    );
  const { width, height } = doc.page,
    left = 44,
    right = width - left,
    inner = right - left;
  function text(value, x, y, w, size = 11, font = 'Body', color = ink, align = 'left') {
    const content = String(value).replace(/\s+/g, ' ').trim();
    doc.font(font).fontSize(size);
    while (size > 9 && doc.heightOfString(content, { width: w, lineGap: 1 }) > size * 3.7) {
      size -= 1;
      doc.fontSize(size);
    }
    doc
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(content, x, y, { width: w, align, lineGap: 1 });
    return doc.y;
  }
  const label = (value, x, y, w, align = 'left') => text(value, x, y, w, 8, 'Bold', muted, align);
  const rule = (y) =>
    doc.save().lineWidth(0.7).strokeColor(line).moveTo(left, y).lineTo(right, y).stroke().restore();
  doc.rect(0, 0, width, 108).fill(navy);
  doc.rect(left, 85, 28, 2).fill('#D4AF37');
  text('StayHub.', left, 30, 210, 30, 'Display', '#FFFFFF');
  text('Booking invoice', width - 280, 39, 236, 21, 'Display', '#FFFFFF', 'right');
  const y = 138,
    col = inner * 0.59;
  label('BOOKING REFERENCE', left, y, col);
  text(b.id, left, y + 17, col, 11, 'Bold');
  label('PAYMENT DATE', left + col, y, inner - col, 'right');
  text(
    day(b.payment.paidAt, 'Asia/Jakarta'),
    left + col,
    y + 17,
    inner - col,
    11,
    'Body',
    ink,
    'right',
  );
  rule(190);
  label('BILLED TO', left, 212, col - 14);
  label('PAYMENT STATUS', left + col, 212, inner - col, 'right');
  const guestEnd = text(b.user.name, left, 228, col - 14, 14, 'Bold');
  const state = statuses[b.payment.status] || b.payment.status;
  const statusEnd = text(state, left + col, 228, inner - col, 14, 'Bold', teal, 'right');
  let next = Math.max(guestEnd, statusEnd) + 24;
  doc.roundedRect(left, next, inner, 4, 2).fill(teal);
  next += 15;
  label('STAY DETAILS', left, next, inner);
  next = text(b.room.hotel.name, left, next + 16, inner, 19, 'Display') + 3;
  next = text(b.room.name + '  ·  ' + b.room.hotel.city, left, next, inner, 11, 'Body', muted) + 18;
  const nights = b.total / b.nightlyRate;
  for (const [i, [key, value]] of [
    ['CHECK-IN', day(b.checkIn)],
    ['CHECK-OUT', day(b.checkOut)],
    ['PARTY SIZE', b.guests + ' ' + (b.guests === 1 ? 'guest' : 'guests')],
  ].entries()) {
    const x = left + (i * inner) / 3;
    label(key, x, next, inner / 3);
    text(value, x, next + 15, inner / 3, 11, 'Bold');
  }
  next += 64;
  doc.rect(left, next, inner, 28).fill('#EAF3EF');
  const xs = [left + 10, left + 197, left + 266, left + 375],
    ws = [180, 55, 96, right - xs[3] - 10];
  for (const [i, heading] of ['DESCRIPTION', 'NIGHTS', 'NIGHTLY RATE', 'AMOUNT'].entries())
    label(heading, xs[i], next + 8, ws[i], i ? 'right' : 'left');
  next += 41;
  for (const [i, v] of [
    'Room accommodation',
    String(nights),
    money(b.nightlyRate),
    money(b.total),
  ].entries())
    text(v, xs[i], next, ws[i], 10, i === 3 ? 'Bold' : 'Body', ink, i ? 'right' : 'left');
  next += 36;
  rule(next);
  next += 16;
  doc.roundedRect(left, next, inner, 54, 8).fill(navy);
  text('Total paid', left + 16, next + 18, 155, 13, 'Bold', '#FFFFFF');
  text(money(b.total), left + 170, next + 11, inner - 188, 22, 'Display', '#FFFFFF', 'right');
  next += 68;
  text(
    b.payment.provider === 'mock'
      ? 'Demo payment · No funds were charged.'
      : 'Payment via Midtrans Sandbox.',
    left,
    next,
    inner,
    10,
    'Body',
    muted,
  );
  if (b.payment.refundReference)
    text(
      'Refund reference  ' + b.payment.refundReference,
      left,
      doc.y + 6,
      inner,
      9,
      'Body',
      muted,
    );
  rule(height - 70);
  text('StayHub', left, height - 56, 110, 12, 'Display', teal);
  text('Booking invoice   /   1', right - 190, height - 54, 190, 9, 'Body', muted, 'right');
  return doc;
}
