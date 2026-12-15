import { expect, test, type Locator } from '@playwright/test';

async function totals(locator: Locator) {
  return locator.evaluateAll((nodes) =>
    nodes.map((node) => Number(node.textContent?.replace(/\D/g, ''))),
  );
}

test('curated stays default to the lowest nightly price', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Sort hotels')).toHaveValue('price');
  const nightly = page.locator('.hotel-card .rate strong');
  await expect(nightly.first()).toBeVisible();
  const prices = await totals(nightly);
  expect(prices.length).toBeGreaterThan(1);
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
});

test('Semarang demo rates stay in ascending order across pages', async ({ page }) => {
  const config = await (await page.request.get('/api/directory')).json();
  test.skip(!config.demoAllowed, 'Local demo only');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByPlaceholder('Where are you going?').fill('Semarang');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const sort = page.getByLabel('Sort directory hotels');
  await expect(sort).toHaveValue('price');
  const first = await page.locator('.directory-list h2').first().innerText();
  await page.getByRole('button', { name: 'Preview demo rates' }).click();
  const rates = page.locator('.offer-row strong');
  await expect(rates).toHaveCount(24);
  const prices = await totals(rates);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.directory-pages span')).toHaveText(/^2 \/ /);
  await expect(rates).toHaveCount(24);
  prices.push(...(await totals(rates)));
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
  await sort.selectOption('name');
  await expect(page.locator('.directory-list h2').first()).toHaveText(first);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('partner rates use the cheapest room, put missing rates last and reuse existing offers', async ({
  page,
}) => {
  let calls = 0;
  const items = ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((name, i) => ({
    name,
    id: String(i),
    lat: -7,
    lon: 110,
    address: 'Semarang',
  }));
  await page.route('**/api/directory?*', (route) =>
    route.fulfill({
      json: {
        source: 'test',
        demoAllowed: false,
        items,
        page: 1,
        pageSize: 24,
        total: 4,
        updated: '2026-12-15',
      },
    }),
  );
  const group = (...prices: number[]) => ({
    state: 'available',
    rates: prices.map((n) => ({
      room: 'Room',
      currency: 'IDR',
      total: String(n),
      bookable: false,
      paymentType: 'NONE',
    })),
  });
  await page.route('**/api/directory/offers', (route) => {
    calls++;
    return route.fulfill({
      json: {
        0: { state: 'no-offer' },
        1: group(1200000),
        2: group(1700000, 650000),
        3: group(900000),
      },
    });
  });
  await page.goto('/directory?q=Semarang');
  await page.getByRole('button', { name: 'Check availability' }).click();
  const hotels = page.locator('.directory-list h2');
  await expect(hotels).toHaveText(['Charlie', 'Delta', 'Bravo', 'Alpha']);
  expect(
    await totals(page.locator('.directory-list article').first().locator('.offer-row strong')),
  ).toEqual([650000, 1700000]);
  await page.getByLabel('Sort directory hotels').selectOption('name');
  await expect(hotels).toHaveText(['Alpha', 'Bravo', 'Charlie', 'Delta']);
  expect(calls).toBe(1);
});
