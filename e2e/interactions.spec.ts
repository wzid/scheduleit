// How the components behave together on the real pages (create -> event ->
// record -> save), including slow and failing networks.
import { expect, test, type Page } from '@playwright/test';
import { openHydrated, readAvailability, seedEvent, startRecording, testDb } from './helpers/db';
import {
  CdpTouch,
  cell,
  centerOf,
  isTouchProject,
  mouseDrag,
  stableCenter,
  touchDrag
} from './helpers/input';

test.use({ timezoneId: 'America/Chicago' });

const selected = (page: Page) => page.locator('[data-day-index][aria-checked="true"]');
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function dragFirstFour(page: Page) {
  const from = await stableCenter(cell(page, 0, 0));
  const to = await centerOf(cell(page, 0, 3));
  if (isTouchProject(test.info())) await touchDrag(page, from, to, test.info());
  else await mouseDrag(page, from, to);
}

test.describe('recording availability', () => {
  test('a background data refresh does not wipe what was just selected', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    // Saving refetches the page data. Make that slow, like a phone network.
    let refreshed = false;
    await page.route('**/__data.json*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    page.on('response', (r) => {
      if (r.url().includes('__data.json')) refreshed = true;
    });
    await startRecording(page, 'Ana');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: "Edit Ana's availability" }).click();
    await dragFirstFour(page);
    await expect(selected(page)).toHaveCount(4);
    await expect.poll(() => refreshed, { timeout: 6000 }).toBe(true);
    await page.waitForTimeout(200);
    await expect(selected(page)).toHaveCount(4);
  });

  test('a failed save says so, keeps the selection, and can be retried', async ({ page }) => {
    const { id } = await seedEvent();
    const uncaught: string[] = [];
    page.on('pageerror', (e) => uncaught.push(e.message));
    await openHydrated(page, `/e/${id}`);
    await startRecording(page, 'Ana');
    await dragFirstFour(page);

    const save = page.getByRole('button', { name: 'Save' });
    await page.route('**/api/availability', (r) => r.abort());
    await save.click();
    await expect(page.getByRole('alert')).toContainText(/not saved/i);
    await expect(selected(page)).toHaveCount(4);

    await page.unroute('**/api/availability');
    await page.route('**/api/availability', (r) => r.fulfill({ status: 500, body: '{}' }));
    await save.click();
    await expect(page.getByRole('alert')).toContainText(/not saved/i);

    await page.unroute('**/api/availability');
    await save.click();
    await expect(save).toHaveCount(0);
    expect(await readAvailability(id, 'Ana')).toBe('11110000,00000000,00000000');
    expect(uncaught).toEqual([]);
  });

  test('switching to another person loads that person, not the previous one', async ({ page }) => {
    const { id } = await seedEvent({
      users: [
        { name: 'Alfa', availability: '11110000,00000000,00000000' },
        { name: 'Bravo', availability: '00000000,00000000,00000011' }
      ]
    });
    await openHydrated(page, `/e/${id}`);
    await page.locator('li', { hasText: 'Alfa' }).locator('button').click();
    await expect(selected(page)).toHaveCount(4);
    await page.locator('li', { hasText: 'Bravo' }).locator('button').click();
    await expect(selected(page)).toHaveCount(2);
    await expect(cell(page, 2, 7)).toHaveAttribute('aria-checked', 'true');
  });

  test('Cancel discards the edit', async ({ page }) => {
    const { id } = await seedEvent({
      users: [{ name: 'Alfa', availability: '11000000,00000000,00000000' }]
    });
    await openHydrated(page, `/e/${id}`);
    const edit = page.locator('li', { hasText: 'Alfa' }).locator('button');
    await edit.click();
    await stableCenter(cell(page, 2, 5));
    await cell(page, 2, 5).click();
    await expect(selected(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await edit.click();
    await expect(selected(page)).toHaveCount(2);
  });

  test('dragging to the bottom edge scrolls to slots below the screen', async ({ page }) => {
    const { id } = await seedEvent({ start: 0, end: 24 });
    await openHydrated(page, `/e/${id}`);
    await startRecording(page, 'Ana');
    const from = await stableCenter(cell(page, 0, 4));
    const edge = { x: from.x, y: page.viewportSize()!.height - 8 };
    const last = cell(page, 0, 95);
    const done = () => expect(last).toHaveAttribute('aria-checked', 'true', { timeout: 8000 });
    if (test.info().project.name === 'pixel') {
      const touch = await CdpTouch.create(page);
      await touch.send('touchStart', [from]);
      for (let i = 1; i <= 15; i++) {
        await touch.send('touchMove', [{ x: from.x, y: from.y + ((edge.y - from.y) * i) / 15 }]);
        await page.waitForTimeout(16);
      }
      await done();
      await touch.send('touchEnd', []);
    } else {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(edge.x, edge.y, { steps: 15 });
      await done();
      await page.mouse.up();
    }
    await expect(selected(page)).toHaveCount(92); // slots 4..95 of day 0, nothing else
  });
});

test('a quick drag that ends near the screen edge does not scroll past where it ended', async ({
  page
}) => {
  // found in iOS Safari: stopping at 11:30 near the bottom selected through 1:00
  const { id } = await seedEvent({ start: 0, end: 24 });
  await openHydrated(page, `/e/${id}`);
  await startRecording(page, 'Ana');
  const grid = page.getByTestId('slot-grid').first();
  await stableCenter(cell(page, 0, 0));
  // put a slot 25px above the bottom edge (the bar with Save), inside the auto-scroll zone
  const height = (await page.getByRole('region', { name: 'Your times' }).boundingBox())!.y;
  const top = (await grid.boundingBox())!.y;
  const target = Math.floor((height - 25 - top) / 10);
  const from = await centerOf(cell(page, 0, target - 8));
  const to = await centerOf(cell(page, 0, target));
  const y = await page.evaluate(() => scrollY);
  if (isTouchProject(test.info())) await touchDrag(page, from, to, test.info());
  else await mouseDrag(page, from, to);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await expect(selected(page)).toHaveCount(9);
});

test.describe('phone-sized grid (days split into blocks of 3)', () => {
  test.use({ viewport: { width: 412, height: 839 } });

  test('drifting into the block below keeps the selection in the block where it began', async ({
    page
  }) => {
    const { id } = await seedEvent({ dates: ['04', '05', '06', '07'].map((d) => `2027-01-${d}`) });
    await openHydrated(page, `/e/${id}`);
    await startRecording(page, 'Ana');
    const from = await stableCenter(cell(page, 0, 2));
    const to = await centerOf(cell(page, 3, 0));
    if (isTouchProject(test.info())) await touchDrag(page, from, to, test.info());
    else await mouseDrag(page, from, to);
    // dragged straight down column 0, off its end: slots 2..7, and nothing on the other days
    await expect(page.locator('[data-day-index="0"][aria-checked="true"]')).toHaveCount(6);
    await expect(selected(page)).toHaveCount(6);
  });
});

test('a password typed with a trailing space still logs in', async ({ request }) => {
  test.skip(test.info().project.name !== 'desktop-chromium', 'server-only');
  const { hash } = await import('argon2');
  const { userIds } = await seedEvent({ users: [{ name: 'A', availability: null }] });
  const c = await testDb();
  // sign-up trims the password before hashing it
  await c.execute({
    sql: 'UPDATE users SET password = ? WHERE id = ?',
    args: [await hash('pw1'), userIds[0]]
  });
  c.close();
  const login = (password: string) =>
    request.post('/api/login', { data: { userId: userIds[0], password } }).then((r) => r.status());
  expect(await login('wrong')).toBe(401);
  expect(await login('pw1')).toBe(200);
  expect(await login('pw1 ')).toBe(200);
});

test.describe('buttons and form controls', () => {
  test('buttons work from the keyboard and ignore right-click', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    const record = page.getByRole('button', { name: 'Record availability' });
    await record.click({ button: 'right' });
    await page.waitForTimeout(200);
    await expect(page.getByPlaceholder('Your name')).toHaveCount(0);
    await record.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByPlaceholder('Your name')).toBeVisible();
  });

  test('the date type dropdown does not trap Tab, and Space opens it', async ({ page }) => {
    await openHydrated(page, '/');
    const trigger = page.locator('button', { hasText: 'Specific dates' });
    await trigger.focus();
    // Dispatch instead of relying on the OS: Safari skips buttons when tabbing by default.
    const prevented = await trigger.evaluate(
      (el) =>
        !el.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
        )
    );
    expect(prevented).toBe(false);
    await page.keyboard.press('Space');
    await expect(page.getByRole('option', { name: 'Days of the week' })).toBeVisible();
  });

  test('the optional password is not shown on screen', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await page.getByRole('button', { name: 'Record availability' }).click();
    await expect(page.getByPlaceholder('Password (optional)')).toHaveAttribute('type', 'password');
  });

  test('submitting with no dates explains what is missing', async ({ page }) => {
    await openHydrated(page, '/');
    await page.getByPlaceholder('Your event name...').fill('No dates');
    await page.getByRole('button', { name: 'Create event' }).click();
    await expect(page.getByText('Please select at least one date.')).toBeVisible();
  });

  test('a form error is scrolled into view', async ({ page }) => {
    // found in iOS Safari: "Create event" looked dead, the message was off the top of the screen
    await page.setViewportSize({ width: 402, height: 714 });
    await openHydrated(page, '/');
    const submit = page.getByRole('button', { name: 'Create event' });
    await submit.scrollIntoViewIfNeeded();
    await submit.click();
    await expect(page.getByText('Please enter an event name.')).toBeInViewport();
    await page.getByPlaceholder('Your event name...').fill('Named');
    await submit.scrollIntoViewIfNeeded();
    await submit.click();
    await expect(page.getByText('Please select at least one date.')).toBeInViewport();
  });

  test('a finger drifting diagonally keeps control of the time slider', async ({ page }) => {
    test.skip(test.info().project.name !== 'pixel', 'needs real gesture recognition (CDP)');
    await openHydrated(page, '/');
    const thumb = page.getByRole('slider').first();
    await thumb.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(60); // room for the page to scroll if the browser takes the gesture
    const a = await centerOf(thumb);
    await (await CdpTouch.create(page)).drag(a, { x: a.x - 60, y: a.y + 60 }, { steps: 15 });
    expect(Number(await thumb.getAttribute('aria-valuenow'))).toBeLessThan(9);
    expect(await page.evaluate(() => scrollY)).toBe(y);
  });
});

test.describe('create an event, then open it', () => {
  for (const type of ['dates', 'days'] as const) {
    test(`${type} event`, async ({ page }) => {
      await openHydrated(page, '/');
      await page.getByPlaceholder('Your event name...').fill(`Created ${type}`);
      if (type === 'days') {
        await page.locator('button', { hasText: 'Specific dates' }).click();
        await page.getByRole('option', { name: 'Days of the week' }).click();
        await page.locator('[data-day="M"]').click();
        await page.locator('[data-day="W"]').click();
      } else {
        await page.locator('[data-melt-calendar-nextbutton]').click();
        await page
          .locator('[data-melt-calendar-cell]:not([data-disabled])', { hasText: /^15$/ })
          .click();
      }
      await page.getByRole('button', { name: 'Create event' }).click();
      await expect(page).toHaveURL(/\/e\//);
      await expect(page.getByRole('heading', { name: `Created ${type}` })).toBeVisible();
      await expect(page.getByTestId('column-label')).toHaveCount(type === 'days' ? 2 : 1);
      await startRecording(page, 'Ana');
      await dragFirstFour(page);
      await expect(selected(page)).toHaveCount(4);
    });
  }
});

test.describe('layout on small screens', () => {
  test('a long unbroken event name does not push the page sideways', async ({ page }) => {
    const { id } = await seedEvent({ name: 'W'.repeat(60) });
    await openHydrated(page, `/e/${id}`);
    expect(await overflow(page)).toBe(0);
  });

  const WEEK = ['04', '05', '06', '07', '08', '09', '10'].map((d) => `2027-01-${d}`);

  test.describe('before JavaScript loads', () => {
    test.use({ javaScriptEnabled: false });

    test('the server HTML fits the screen', async ({ page }) => {
      const { id } = await seedEvent({ dates: WEEK });
      await page.goto(`/e/${id}`);
      const width = page.viewportSize()!.width;
      for (const label of await page.getByTestId('column-label').all()) {
        const box = (await label.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });

    test('the server never claims UTC is "your time zone"', async ({ page }) => {
      const { id } = await seedEvent();
      await page.goto(`/e/${id}`);
      await expect(page.getByText('your time zone (UTC)')).toHaveCount(0);
      // no location known: the event's own times
      await expect(page.getByTestId('slot-label').first()).toHaveText('Jan 4 9:00 AM');
    });

    test('the server uses the zone Vercel detected for the visitor', async ({ browser }) => {
      const { id } = await seedEvent();
      const ctx = await browser.newContext({
        javaScriptEnabled: false,
        extraHTTPHeaders: { 'x-vercel-ip-timezone': 'Asia/Kolkata' }
      });
      const p = await ctx.newPage();
      await p.goto(`/e/${id}`);
      await expect(p.getByTestId('slot-label').first()).toHaveText('Jan 4 8:30 PM');
      await ctx.close();
    });
  });

  test('the browser zone wins over a wrong server guess', async ({ browser }) => {
    const { id } = await seedEvent();
    const ctx = await browser.newContext({
      timezoneId: 'Pacific/Auckland',
      extraHTTPHeaders: { 'x-vercel-ip-timezone': 'Asia/Kolkata' }
    });
    const p = await ctx.newPage();
    await p.goto(`/e/${id}`);
    await expect(p.getByTestId('slot-label').first()).toHaveText('Jan 5 4:00 AM');
    await expect(p.getByTestId('column-label').first()).toHaveText('Jan 5');
    await ctx.close();
  });
});

test.describe('the server rejects bad data', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop-chromium', 'server-only');
  });

  for (const [name, availability] of [
    ['not 0/1', 'abcdefgh,00000000,00000000'],
    ['too few days', '00000000'],
    ['wrong slot count', '000,000,000'],
    ['not a string', 5]
  ] as const) {
    test(`availability: ${name}`, async ({ request }) => {
      const { id, userIds } = await seedEvent({ users: [{ name: 'A', availability: null }] });
      const r = await request.post('/api/availability', {
        data: { eventId: id, userId: userIds[0], availability }
      });
      expect(r.status()).toBe(400);
      expect(await readAvailability(id, 'A')).toBeNull();
    });
  }
});
