import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
test('opt-in directory simulation is identified throughout booking and cancellation', async ({
  page,
}) => {
  const config = await (await page.request.get('/api/directory')).json();
  test.skip(!config.demoAllowed, 'Simulation available only in an unconnected mock environment');
  const signup = await page.request.post('/api/auth/register', {
    data: {
      name: 'Directory tester',
      email: randomUUID() + '@example.invalid',
      password: randomUUID(),
    },
  });
  expect(signup.status()).toBe(201);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/directory?q=Bandung');
  await page.getByRole('button', { name: 'Preview demo rates' }).click();
  await expect(page.getByText('Demo rate', { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Try booking' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Simulation only');
  await page.getByRole('button', { name: 'Confirm demo booking' }).click();
  await expect(page.getByText('SIMULATION', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel simulation' }).click();
  await expect(page.getByText('CANCELLED', { exact: true })).toBeVisible();
});
