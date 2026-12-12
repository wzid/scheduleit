// The answer to creating an event already contains the event page's data (src/routes/+page.server.ts).
import { expect, test } from '@playwright/test';
import { openHydrated } from './helpers/db';

test('creating an event opens it without asking the server again', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('__data.json')) asked.push(request.url());
  });
  await openHydrated(page, '/');
  await page.getByPlaceholder('Your event name...').fill('One trip');
  await page.locator('[data-melt-calendar-cell]:not([data-disabled])').last().click();
  await page.evaluate(() => ((window as unknown as { original: unknown }).original = window.fetch));
  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page).toHaveURL(/\/e\/.+/);
  await expect(page.getByRole('button', { name: 'Record availability' })).toBeVisible();
  expect(asked).toEqual([]);

  // only that one request was answered: the next ones go to the server again
  expect(
    await page.evaluate(
      () => (window as unknown as { original: unknown }).original === window.fetch
    )
  ).toBe(true);
});
