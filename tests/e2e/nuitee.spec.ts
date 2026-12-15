import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('Semarang discovery on mobile includes mapped hotels, without auto-loading synthetic rates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByPlaceholder('Where are you going?').fill('Semarang');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.directory-meta')).toContainText('Semarang');
  await expect(page.locator('.directory-list article')).toHaveCount(24);
  await expect(page.getByText('No matching stays')).toHaveCount(0);
  await expect(page.getByText('Demo rate', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('.directory-list')).toHaveCount(0);
});

test('directory carries stay details through Nuitée test checkout and confirmation', async ({
  page,
}) => {
  const created = await page.request.post('/api/auth/register', {
    data: {
      name: 'Guest Example',
      email: randomUUID() + '@example.invalid',
      password: randomUUID(),
    },
  });
  expect(created.status()).toBe(201);
  const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const checkIn = iso(15),
    checkOut = iso(17);
  const order = {
    id: 'testcheckout',
    source: 'nuitee-test',
    hotelName: 'Test Hotel',
    room: 'Twin',
    status: 'AWAITING_PAYMENT',
    checkIn,
    checkOut,
    guests: 2,
    policy: 'Non-refundable',
    currency: 'IDR',
    total: '890000',
  };
  let opened = false;
  await page.route('**/api/directory?*', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      response,
      json: {
        ...data,
        items: [{ ...data.items[0], name: order.hotelName }],
        source: 'nuitee-test',
        demoAllowed: false,
      },
    });
  });
  await page.route('**/api/directory/offers', async (route) => {
    const data = route.request().postDataJSON();
    expect(data).toMatchObject({ checkIn, checkOut, guests: 2, demo: false });
    await route.fulfill({
      json: {
        [data.ids[0]]: {
          state: 'available',
          rates: [{ ...order, bookable: true, quote: 'test', paymentType: 'NUITEE_SDK' }],
        },
      },
    });
  });
  await page.route('**/api/directory/orders', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: opened ? [order] : [] });
    expect(route.request().postDataJSON().guest).toEqual({
      firstName: 'Test',
      lastName: 'Guest',
      nationality: 'ID',
    });
    opened = true;
    await route.fulfill({ json: { ...order, paymentSession: 'checkout-session' } });
  });
  await page.route('**/api/directory/orders/testcheckout/complete', async (route) => {
    order.status = 'CONFIRMED';
    await route.fulfill({ json: order });
  });
  await page.route('https://payment-wrapper.liteapi.travel/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
 window.LiteAPIPayment=class {constructor(options){this.o=options}
 handlePayment(){
 if(this.o.publicKey!=='sandbox'||this.o.secretKey!=='checkout-session')throw Error();
 const button=document.createElement('button');button.textContent='Test authorization';
 button.onclick=()=>location.assign(this.o.returnUrl);
 document.querySelector(this.o.targetElement).append(button)
 }}`,
    }),
  );
  await page.goto('/');
  await page.getByPlaceholder('Where are you going?').fill('Semarang');
  await page.getByLabel('Check-in', { exact: true }).fill(checkIn);
  await page.getByLabel('Check-out', { exact: true }).fill(checkOut);
  await page.locator('.search-panel select').selectOption('2');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.offer-row')).toContainText('Test rate');
  await page.getByText('Review offer').click();
  await page.getByLabel(/Indonesian national/).check();
  await page.getByLabel('First name').fill('Test');
  await page.getByLabel('Last name').fill('Guest');
  await page.getByText('Recheck price and continue').click();
  await page.getByText('Test authorization').click();
  await page.getByRole('button', { name: 'Finish booking' }).click();
  await expect(page.locator('#order-testcheckout')).toContainText('CONFIRMED');
  await expect(page.locator('#order-testcheckout')).toContainText('NUITÉE TEST');
});
