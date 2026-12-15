import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
test('guest registers, saves a hotel, books, pays, downloads an invoice and cancels', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'The hotel collection' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: /New to StayHub/ }).click();
  await page.getByLabel('Full name').fill('E2E Traveler');
  await page.getByLabel('Email address').fill('e2e-' + randomUUID() + '@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill(randomUUID());
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByPlaceholder('Where are you going?').fill('Ubud');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.hotel-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save Telaga House' }).click();
  await page.getByRole('link', { name: 'Wishlist', exact: true }).click();
  await page.getByRole('link', { name: 'View Telaga House' }).click();
  await page.getByRole('button', { name: 'Reserve room' }).click();
  await page.getByRole('button', { name: 'Confirm demo payment' }).click();
  await expect(page.getByText('CONFIRMED', { exact: true })).toBeVisible();
  const file = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Invoice' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('link', { name: 'Print e-booking' }).click();
  await expect(page.locator('.voucher-sheet')).toContainText('Telaga House');
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', 'yes');
  });
  await page.getByRole('button', { name: 'Print e-booking' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.voucher-actions')).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.voucher-reference')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('link', { name: 'Bookings', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('CANCELLED', { exact: true })).toBeVisible();
});
test('mobile layout, destination controls and filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Next destination' }).click();
  await expect(page.locator('.hero-controls')).toContainText('Ubud');
  await page.getByRole('button', { name: 'Beachfront', exact: true }).click();
  await expect(page.locator('.hotel-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Nightly budget').selectOption('1500000');
  await expect(page.getByText('No matching stays')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await expect(page.getByRole('link', { name: 'Explore', exact: true })).toBeVisible();
});
