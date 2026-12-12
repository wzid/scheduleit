// Repeat visits are partly served by the service worker (src/service-worker.ts). What matters most
// is what it must not do: show old availability, or keep a page alive that no longer exists.
import { expect, test, type Page } from '@playwright/test';
import { openHydrated, seedEvent, testDb } from './helpers/db';

const workerActive = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state);

/** The first visit: afterwards the worker is in place and knows this event. */
async function visitOnce(page: Page, path: string) {
  await openHydrated(page, path);
  await expect.poll(() => workerActive(page)).toBe('activated');
}

const startInCache = (page: Page, path: string) =>
  page.evaluate(async (p) => (await caches.match(p))?.text(), path);

const firstSlot = (page: Page) => page.locator('[data-slot="0,0"]');

test('the create page opens without a network after the first visit', async ({ page, context }) => {
  await visitOnce(page, '/');
  await context.setOffline(true);
  await openHydrated(page, '/');
  await expect(page.getByRole('button', { name: 'Create event' })).toBeVisible();
});

test('a create page cached on an earlier day is not used: its calendar is old', async ({
  page
}) => {
  await visitOnce(page, '/');
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    const headers = { 'content-type': 'text/html', date: 'Thu, 01 Jan 2026 12:00:00 GMT' };
    await cache.put('/', new Response('<h1>old page</h1>', { headers }));
  });
  await openHydrated(page, '/');
  await expect(page.getByText('old page')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create event' })).toBeVisible();
});

test('a repeat visit to an event shows availability saved in the meantime', async ({ page }) => {
  const { id, userIds } = await seedEvent({ users: [{ name: 'Ana', availability: null }] });
  await visitOnce(page, `/e/${id}`);
  await expect(firstSlot(page)).toContainText('0/1 available');

  const start = await startInCache(page, `/e/${id}`);
  expect(start).toContain('E2E event');
  expect(start, 'nothing about people is stored').not.toMatch(/>\s*Ana|\d available|data-slot=/);

  const db = await testDb();
  await db.execute({
    sql: 'UPDATE users SET availability = ? WHERE id = ?',
    args: ['11111111,00000000,00000000', userIds[0]]
  });
  db.close();
  await openHydrated(page, `/e/${id}`);
  await expect(firstSlot(page)).toContainText('1/1 available');
});

test('a stored start that no longer fits is thrown away', async ({ page }) => {
  const { id } = await seedEvent();
  await visitOnce(page, `/e/${id}`);
  await page.evaluate(async (path) => {
    const cache = await caches.open((await caches.keys())[0]);
    await cache.put(path, new Response('<!doctype html><h1>start of an older version</h1>'));
  }, `/e/${id}`);
  await page.goto(`/e/${id}`);
  await expect(page.getByRole('button', { name: 'Record availability' })).toBeVisible();
  await expect(page.getByText('older version')).toHaveCount(0);
});

test('an event that is gone gives the error page, not its stored start', async ({ page }) => {
  const { id } = await seedEvent();
  await visitOnce(page, `/e/${id}`);
  const db = await testDb();
  await db.execute({ sql: 'DELETE FROM events WHERE id = ?', args: [id] });
  db.close();
  await page.goto(`/e/${id}`);
  await expect(page.getByText("This event doesn't exist")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record availability' })).toHaveCount(0);
});

test('without a connection an event page says so', async ({ page, context, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright does not take its service workers offline');
  const { id } = await seedEvent();
  await visitOnce(page, `/e/${id}`);
  await context.setOffline(true);
  await page.goto(`/e/${id}`);
  await expect(page.getByText('E2E event').first()).toBeVisible();
  await expect(page.getByText('Check your connection')).toBeVisible();
});
