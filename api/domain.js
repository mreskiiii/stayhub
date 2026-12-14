import { z } from 'zod';
export const DAY = 86400000;
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const value = new Date(s);
    return !isNaN(value) && value.toISOString().slice(0, 10) === s;
  }, 'Choose a valid calendar date');
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function dateRange(start, end) {
  const days = (Date.parse(end) - Date.parse(start)) / DAY;
  return Array.from({ length: days }, (_, i) => new Date(Date.parse(start) + i * DAY));
}
export const stay = z
  .object({ checkIn: date, checkOut: date, guests: z.coerce.number().int().min(1).max(12) })
  .refine(
    (v) =>
      v.checkIn >= today() &&
      v.checkOut > v.checkIn &&
      Date.parse(v.checkOut) - Date.parse(v.checkIn) <= DAY * 30,
    'Choose a future stay of 1–30 nights',
  );
export const totalFor = (rate, nights) => rate * nights;
export function gatewayAction(status, fraud) {
  if (status === 'settlement' || (status === 'capture' && fraud === 'accept')) return 'paid';
  if (['deny', 'cancel', 'expire', 'failure'].includes(status)) return 'void';
  if (status === 'refund') return 'refund';
  return 'pending';
}
