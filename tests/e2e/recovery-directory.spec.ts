import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, unlink } from 'node:fs/promises';

test('search and paginate the national hotel directory', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Hotel directory', exact: true }).click();
  await expect(page.locator('.directory-list article')).toHaveCount(24);
  const initial = await page.locator('.directory-list a').first().getAttribute('href');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.directory-list article')).toHaveCount(24);
  await expect(page.locator('.directory-list a').first()).not.toHaveAttribute('href', initial!);
  await page.getByLabel('Search the hotel directory').fill('Bandung');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.directory-meta')).toContainText('Bandung');
  await expect(page.locator('.directory-list article').first()).toContainText(/Bandung/i);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('local reset link changes password once and signs out old sessions', async ({
  page,
  request,
}) => {
  test.skip(!!process.env.SMTP_URL, 'Requires local message delivery');
  const email = 'test-' + randomUUID() + '@example.invalid';
  const password = randomUUID();
  const signup = await request.post('/api/auth/register', {
    data: { name: 'Reset test', email, password: randomUUID() },
  });
  expect(signup.status()).toBe(201);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('heading', { name: 'Check the local inbox' })).toBeVisible();
  let url = '';
  await expect
    .poll(async () => {
      const files = await readdir('.local/mail').catch(() => [] as string[]);
      for (const file of files) {
        const path = '.local/mail/' + file;
        const message = await readFile(path, 'utf8');
        if (!message.startsWith('To: ' + email + '\n')) continue;
        url = message.split('\n').find((row) => row.includes('/reset-password#token=')) || '';
        if (url) await unlink(path);
        return !!url;
      }
      return false;
    })
    .toBe(true);
  await page.goto(url);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm new password').fill(password);
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  expect((await request.get('/api/auth/me')).status()).toBe(401);
  const token = new URLSearchParams(new URL(url).hash.slice(1)).get('token');
  expect(
    (await request.post('/api/auth/reset-password', { data: { token, password } })).status(),
  ).toBe(400);
  expect((await request.post('/api/auth/login', { data: { email, password } })).status()).toBe(200);
});
