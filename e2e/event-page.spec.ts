// The real event page against the local SQLite database: record availability
// by dragging (mouse on desktop, real CDP touch on Pixel), save, then open the
// event from a different time zone and check the same instants are shown.
import { expect, test, type Browser } from '@playwright/test';
import { createClient } from '@libsql/client';
import { E2E_DB_FILE } from './env';
import { oracleSlot } from '../src/lib/test/temporalOracle';
import { nameFormOpened } from './helpers/db';
import { CdpTouch, cell, centerOf, isTouchProject, mouseDrag, stableCenter } from './helpers/input';

async function db() {
  const c = createClient({ url: 'file:' + E2E_DB_FILE });
  await c.execute('PRAGMA busy_timeout = 5000');
  return c;
}

async function createEvent(id: string) {
  const c = await db();
  await c.execute({
    sql: `INSERT INTO events (id, name, date_type, time_zone, start_time, end_time, dates, days)
          VALUES (?, 'E2E event', 'dates', 'America/Chicago', 9, 11, ?, '[]')`,
    args: [id, JSON.stringify(['2027-01-04', '2027-01-05'])]
  });
  c.close();
}

async function storedAvailability(id: string) {
  const c = await db();
  const r = await c.execute({
    sql: 'SELECT name, availability FROM users WHERE event_id = ?',
    args: [id]
  });
  c.close();
  return r.rows.map((row) => ({ name: row.name, availability: row.availability }));
}

async function viewAs(browser: Browser, timezoneId: string, id: string) {
  const ctx = await browser.newContext({ timezoneId });
  const page = await ctx.newPage();
  await page.goto(`/e/${id}`);
  return { ctx, page };
}

test('availability recorded in one zone shows at the same instants in another', async ({
  browser
}, testInfo) => {
  test.skip(
    testInfo.project.name === 'iphone',
    'no real touch drag in WebKit; covered by the pixel project'
  );
  test.skip(
    testInfo.project.name.includes('firefox') || testInfo.project.name.includes('webkit'),
    'one desktop engine is enough here'
  );
  const id = `e2e-${testInfo.project.name}-${Date.now()}`.slice(0, 30);
  await createEvent(id);

  // Recorder is in Kolkata (+5:30): the 9:00 Chicago slot shows as 8:30 PM.
  const recorder = await browser.newContext({
    ...testInfo.project.use,
    timezoneId: 'Asia/Kolkata'
  });
  const p = await recorder.newPage();
  await p.goto(`/e/${id}`);
  await p.getByRole('button', { name: 'Record availability' }).click();
  await nameFormOpened(p);
  await p.getByPlaceholder('Your name').fill('Ana');
  await p.getByRole('button', { name: 'Continue' }).click();
  await expect(cell(p, 0, 0)).toBeVisible();
  await expect(cell(p, 0, 0)).toHaveAttribute('aria-label', 'Jan 4 8:30 PM');

  // the Save/Cancel panel slides in above the grid on mobile: wait for layout to settle
  const from = await stableCenter(cell(p, 0, 0));
  const to = await centerOf(cell(p, 0, 3));
  if (isTouchProject(testInfo)) await (await CdpTouch.create(p)).drag(from, to);
  else await mouseDrag(p, from, to);

  const saved = p.waitForResponse((r) => r.url().endsWith('/api/availability') && r.ok());
  await p.getByRole('button', { name: 'Save' }).click();
  await saved;
  await recorder.close();

  // Stored indices are relative to the EVENT's grid, independent of the recorder's zone.
  expect(await storedAvailability(id)).toEqual([
    { name: 'Ana', availability: '11110000,00000000' }
  ]);

  // A viewer in Auckland sees Ana on the four slots starting Jan 5 4:00 AM.
  const { ctx, page: viewer } = await viewAs(browser, 'Pacific/Auckland', id);
  const slots = await viewer.evaluate(() =>
    [...document.querySelectorAll('[data-slot]')].map((e) => ({
      slot: e.getAttribute('data-slot'),
      label: e.querySelector('[data-testid="slot-label"]')!.textContent!.trim(),
      available: e.textContent!.includes('1/1 available')
    }))
  );
  const availableLabels = slots.filter((s) => s.available).map((s) => s.label);
  const expected = [0, 1, 2, 3].map(
    (t) => oracleSlot('2027-01-04', 9, t, 'America/Chicago', 'Pacific/Auckland')!.dateLabel
  );
  expect(expected[0]).toBe('Jan 5 4:00 AM');
  expect(availableLabels).toEqual(expected);
  await ctx.close();
});
