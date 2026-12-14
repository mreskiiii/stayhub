import test from 'node:test';
import assert from 'node:assert/strict';
import { date, dateRange, totalFor, gatewayAction, stay, today, DAY } from '../api/domain.js';
test('calendar rejects invalid leap dates', () => {
  assert.equal(date.safeParse('2026-02-29').success, false);
  assert.equal(date.parse('2028-02-29'), '2028-02-29');
});
test('price and inventory exclude checkout day', () => {
  const nights = dateRange('2028-02-28', '2028-03-01');
  assert.equal(nights.length, 2);
  assert.equal(totalFor(1850000, nights.length), 3700000);
});
test('stay requires ordered dates, capacity and a maximum 30-night duration', () => {
  const checkIn = today(),
    after = (n) => new Date(Date.parse(checkIn) + n * DAY).toISOString().slice(0, 10);
  for (const [n, guests, valid] of [
    [1, 1, true],
    [30, 12, true],
    [31, 1, false],
    [0, 1, false],
    [1, 0, false],
  ])
    assert.equal(stay.safeParse({ checkIn, checkOut: after(n), guests }).success, valid);
});
test('only accepted captures and settlements confirm payment', () => {
  assert.equal(gatewayAction('capture', 'challenge'), 'pending');
  assert.equal(gatewayAction('capture', 'accept'), 'paid');
  assert.equal(gatewayAction('settlement'), 'paid');
  assert.equal(gatewayAction('expire'), 'void');
  assert.equal(gatewayAction('refund'), 'refund');
});
