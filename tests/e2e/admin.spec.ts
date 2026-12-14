import 'dotenv/config';
import { test, expect } from '@playwright/test';
test('administrator signs in and inspects inventory, ledger and occupancy', async ({ page }) => {
  await page.goto('/login?next=/admin');
  await page.getByLabel('Email address').fill('admin@stayhub.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Management dashboard' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Room nights sold' })).toBeVisible();
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await page.getByRole('button', { name: 'Edit hotel' }).first().click();
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Add hotel' })).toBeVisible();
  await page.getByRole('button', { name: 'Payments', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Refund reference' })).toBeVisible();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await expect(page.getByText('guest@stayhub.test')).toBeVisible();
});
test('interactive API documentation loads through the web proxy', async ({ page }) => {
  await page.goto('/api/docs');
  await expect(page.getByRole('heading', { name: /StayHub API/ })).toBeVisible();
  await expect(page.locator('.opblock').first()).toBeVisible();
});
