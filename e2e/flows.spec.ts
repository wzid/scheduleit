// What people run into around the grid: losing picks, coming back later, new events, dead links,
// long days and the time zone list.
import { expect, test, type Page } from '@playwright/test';
import { nameFormOpened, openHydrated, readAvailability, seedEvent, testDb } from './helpers/db';
import { cell, centerOf, stableCenter } from './helpers/input';

test.use({ timezoneId: 'America/Chicago' });

const selected = (page: Page) => page.locator('[data-day-index][aria-checked="true"]');
const bar = (page: Page) => page.getByRole('region', { name: 'Your times' });
const people = async (eventId: string) => {
  const c = await testDb();
  const r = await c.execute({ sql: 'SELECT name FROM users WHERE event_id = ?', args: [eventId] });
  c.close();
  return r.rows.map((row) => row.name);
};

async function openNameForm(page: Page) {
  await page.getByRole('button', { name: 'Record availability' }).click();
  await nameFormOpened(page);
}

async function start(page: Page, name: string) {
  await openNameForm(page);
  await page.getByPlaceholder('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(bar(page)).toBeVisible();
}

async function pick(page: Page, day: number, time: number) {
  await stableCenter(cell(page, day, time));
  await cell(page, day, time).click();
}

const TWO = [
  { name: 'Alfa', availability: '11110000,00000000,00000000' },
  { name: 'Bravo', availability: '00000000,00000000,00000011' }
];

test.describe('picked times are hard to lose', () => {
  test('Save stays on screen however far down the grid goes', async ({ page }) => {
    const { id } = await seedEvent({ start: 0, end: 24 });
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(bar(page).getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 });
    await expect(bar(page)).toContainText("Noor's times");
    // the bar does not cover the end of the grid or the footer
    const top = (await bar(page).boundingBox())!.y;
    const last = (await cell(page, 0, 95).boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(top);
  });

  test('a name is only added once its times are saved', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    expect(await people(id)).toEqual([]);
    await pick(page, 1, 2);
    await bar(page).getByRole('button', { name: 'Save' }).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await readAvailability(id, 'Noor')).toBe('00000000,00100000,00000000');
    await expect(page.locator('li', { hasText: 'Noor' })).toBeVisible();
    await expect(page.locator('[data-slot="1,2"]')).toContainText('1/1 available');
  });

  test('leaving without saving asks first, and leaves nobody behind', async ({ page }) => {
    const { id } = await seedEvent({ users: TWO });
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    await pick(page, 1, 2);
    await bar(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(bar(page)).toContainText('Discard changes?');
    await bar(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(selected(page)).toHaveCount(1);
    await bar(page).getByRole('button', { name: 'Cancel' }).click();
    await bar(page).getByRole('button', { name: 'Discard' }).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await people(id)).toEqual(['Alfa', 'Bravo']);
  });

  test('nothing to lose, nothing to ask', async ({ page }) => {
    const { id } = await seedEvent({ users: TWO });
    await openHydrated(page, `/e/${id}`);
    await page.getByRole('button', { name: "Edit Alfa's availability" }).click();
    await bar(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(bar(page)).toHaveCount(0);
  });

  test("another person's pencil asks before dropping picks", async ({ page }) => {
    const { id } = await seedEvent({ users: TWO });
    await openHydrated(page, `/e/${id}`);
    await page.getByRole('button', { name: "Edit Alfa's availability" }).click();
    await expect(bar(page)).toContainText("Alfa's times");
    await pick(page, 1, 2);
    await page.getByRole('button', { name: "Edit Bravo's availability" }).click();
    await expect(bar(page)).toContainText('Discard changes?');
    await expect(selected(page)).toHaveCount(5);
    await bar(page).getByRole('button', { name: 'Discard' }).click();
    await expect(bar(page)).toContainText("Bravo's times");
    await expect(selected(page)).toHaveCount(2);
  });

  test('the logo link and reloading ask too', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    await pick(page, 1, 2);
    await page.getByRole('link', { name: 'Schedule It!' }).click();
    await expect(bar(page)).toContainText('Discard changes?');
    await expect(page).toHaveURL(new RegExp(`/e/${id}$`));
    await bar(page).getByRole('button', { name: 'Keep editing' }).click();

    const asked = page.waitForEvent('dialog');
    void page.reload().catch(() => {});
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
    await expect(selected(page)).toHaveCount(1);

    await page.getByRole('link', { name: 'Schedule It!' }).click();
    await bar(page).getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('Escape asks, and a second Escape keeps editing', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    await pick(page, 1, 2);
    await page.keyboard.press('Escape');
    await expect(bar(page)).toContainText('Discard changes?');
    await page.keyboard.press('Escape');
    await expect(bar(page)).toContainText("Noor's times");
    await expect(selected(page)).toHaveCount(1);
  });

  test('someone else took the name meanwhile: picks survive choosing another', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await start(page, 'Noor');
    await pick(page, 1, 2);
    const c = await testDb();
    await c.execute({
      sql: 'INSERT INTO users (id, event_id, name, availability) VALUES (?, ?, ?, ?)',
      args: [`x${id}`, id, 'Noor', '11111111,00000000,00000000']
    });
    c.close();
    await bar(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Noor has already answered.')).toBeVisible();
    await nameFormOpened(page);
    await page.getByPlaceholder('Your name').fill('Noor B');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(selected(page)).toHaveCount(1);
    await bar(page).getByRole('button', { name: 'Save' }).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await readAvailability(id, 'Noor')).toBe('11111111,00000000,00000000');
    expect(await readAvailability(id, 'Noor B')).toBe('00000000,00100000,00000000');
  });
});

test.describe('the name form', () => {
  test('is ready to type in, and Enter continues', async ({ page }) => {
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await openNameForm(page);
    await expect(page.getByPlaceholder('Your name')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Enter your name.')).toBeVisible();
    await page.keyboard.type('Noor');
    await page.keyboard.press('Enter');
    await expect(bar(page)).toContainText("Noor's times");
  });

  test('someone coming back is taken to their times', async ({ page }) => {
    const { id } = await seedEvent({ users: TWO });
    await openHydrated(page, `/e/${id}`);
    await openNameForm(page);
    await page.getByPlaceholder('Your name').fill('Alfa ');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Alfa has already answered.')).toBeVisible();
    await page.getByRole('button', { name: "Edit Alfa's times" }).click();
    await expect(bar(page)).toContainText("Alfa's times");
    await expect(selected(page)).toHaveCount(4);
  });
});

test('the server refuses a bad, long or taken name', async ({ request }) => {
  test.skip(test.info().project.name !== 'desktop-chromium', 'server-only');
  const { id } = await seedEvent({ users: TWO });
  const availability = '00000000,00100000,00000000';
  const post = (data: object) =>
    request
      .post('/api/availability', { data: { eventId: id, availability, ...data } })
      .then((r) => r.status());
  expect(await post({ name: ' ' })).toBe(400);
  expect(await post({ name: 'x'.repeat(16) })).toBe(400);
  expect(await post({ name: 5 })).toBe(400);
  expect(await post({ name: 'Alfa' })).toBe(409);
  expect(await post({ name: 'Noor', availability: '1' })).toBe(400);
  expect(await post({ name: 'Noor', eventId: 'nope' })).toBe(400);
  expect(await people(id)).toEqual(['Alfa', 'Bravo']);
  // a password set while adding protects the name afterwards
  expect(await post({ name: ' Noor ', password: 'pw ' })).toBe(200);
  expect(await people(id)).toContain('Noor');
  const c = await testDb();
  const row = (
    await c.execute({
      sql: 'SELECT id FROM users WHERE event_id = ? AND name = ?',
      args: [id, 'Noor']
    })
  ).rows[0];
  c.close();
  expect(await post({ userId: row.id })).toBe(401);
  expect(await post({ userId: row.id, password: 'pw' })).toBe(200);
});

test('a new event invites people to answer', async ({ page }) => {
  const { id } = await seedEvent();
  await openHydrated(page, `/e/${id}`);
  await expect(page.getByText('No responses yet. Add yours or share the link.')).toBeVisible();
  await expect(page.getByText('0/0').filter({ visible: true })).toHaveCount(0);
});

test('a dead link explains itself and offers a way on', async ({ page }) => {
  const response = await page.goto('/e/no-such-event');
  expect(response!.status()).toBe(404);
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
  await expect(page.getByRole('heading', { name: "This event doesn't exist" })).toBeVisible();
  await page.getByRole('link', { name: 'Create event' }).click();
  await expect(page.getByPlaceholder('Your event name...')).toBeVisible();
});

test('the day names stay in view on long days', async ({ page }) => {
  const { id } = await seedEvent({ start: 0, end: 24 });
  await openHydrated(page, `/e/${id}`);
  await page.locator('[data-slot="1,60"]').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  for (const label of await page.getByTestId('column-label').all())
    await expect(label).toBeInViewport({ ratio: 1 });
  // and they are on top of the slots scrolling underneath
  const at = await centerOf(page.getByTestId('column-label').nth(1));
  const top = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-slot]') === null,
    at
  );
  expect(top).toBe(true);
});

test('with a long list of people, recording starts at the top of the grid', async ({ page }) => {
  // found in iOS Safari: the page scrolled past the morning while the name form folded away
  await page.setViewportSize({ width: 402, height: 714 });
  const names = ['Ana', 'Ben', 'Chen', 'Dmitri', 'Fatima', 'Gabriel', 'Hiroshi', 'Ines'];
  const { id } = await seedEvent({
    start: 0,
    end: 24,
    users: names.map((name) => ({ name, availability: null }))
  });
  await openHydrated(page, `/e/${id}`);
  await start(page, 'Noor');
  await page.waitForTimeout(1200); // smooth scrolling
  const first = await stableCenter(cell(page, 0, 0));
  const under = (await page.locator('[data-day-names]').first().boundingBox())!;
  expect(first.y).toBeGreaterThan(under.y + under.height);
  expect(first.y).toBeLessThan(300);
});

test('the recording bar fits the smallest phone, and nothing covers the first time', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { id } = await seedEvent();
  await openHydrated(page, `/e/${id}`);
  await start(page, 'W'.repeat(15));
  await pick(page, 1, 2);
  const inside = async () => {
    await page.waitForTimeout(200); // the bar slides in
    for (const button of await bar(page).getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(16);
      expect(box.x + box.width).toBeLessThanOrEqual(304);
    }
  };
  await inside();
  await bar(page).getByRole('button', { name: 'Cancel' }).click();
  await inside();

  const names = (await page.locator('[data-day-names]').first().boundingBox())!;
  const first = (await page.getByText('9:00 AM', { exact: true }).first().boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(names.y + names.height);
});

test.describe('the time zone list', () => {
  const open = async (page: Page) => {
    await openHydrated(page, '/');
    await page.getByPlaceholder('Select an option...').click();
    await page.getByRole('option').first().waitFor();
  };

  test('opens at the chosen zone', async ({ page }) => {
    await open(page);
    const chosen = page.getByRole('option', { selected: true });
    await expect(chosen).toContainText('Chicago');
    await expect(chosen).toContainText('Central Time');
    await expect(chosen).toBeInViewport({ ratio: 1 });
  });

  test('goes from west to east by UTC offset', async ({ page }) => {
    await open(page);
    const offsets = await page.getByTestId('tz-offset').allTextContents();
    expect(offsets.length).toBeGreaterThan(400);
    const hours = offsets.map((o) => {
      const [, sign, h, m] = o.trim().match(/^UTC(?:([+−])(\d+)(?::(\d+))?)?$/)!;
      return (sign === '−' ? -1 : 1) * (Number(h ?? 0) + Number(m ?? 0) / 60);
    });
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
  });

  for (const [typed, city] of [
    ['tokyo', 'Tokyo'],
    ['new york', 'New York'],
    ['kolkata', 'Kolkata'],
    ['Pacific/Auckland', 'Auckland'],
    ['central time', 'Chicago'],
    ['utc+5:30', 'Kolkata']
  ])
    test(`finds ${city} by typing "${typed}"`, async ({ page }) => {
      await open(page);
      await page.getByPlaceholder('Select an option...').fill(typed);
      await page.getByRole('option', { name: city }).first().click();
      await expect(page.getByPlaceholder('Select an option...')).toHaveValue(new RegExp(city));
    });
});

test('the create page does not say "slug"', async ({ page }) => {
  await openHydrated(page, '/');
  await expect(page.getByText(/slug/i)).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Custom link' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Event name' })).toBeVisible();
});

test.describe('the Copy link button', () => {
  const copy = (page: Page) => page.getByRole('button', { name: 'Copy link' }).click();
  const clipboard = (page: Page, works: boolean) =>
    page.addInitScript((works) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            if (!(window as any).clipboardWorks && !works) throw new Error('NotAllowedError');
            (window as any).copied = text;
          }
        }
      });
    }, works);

  test('says Copied and nothing else when it works', async ({ page }) => {
    await clipboard(page, true);
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await copy(page);
    await expect(page.getByText('Copied')).toBeVisible();
    await expect(page.getByLabel('Event link')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).copied)).toBe(page.url());
  });

  test('shows the link, selected, when the browser blocks copying', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await clipboard(page, false);
    const { id } = await seedEvent();
    await openHydrated(page, `/e/${id}`);
    await copy(page);
    const link = page.getByLabel('Event link');
    await expect(link).toHaveValue(page.url());
    await expect(page.getByText('Copied')).toHaveCount(0);
    const selection = await link.evaluate((e: HTMLInputElement) =>
      e.value.slice(e.selectionStart!, e.selectionEnd!)
    );
    expect(selection).toBe(page.url());
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    // it goes away once copying works
    await page.evaluate(() => ((window as any).clipboardWorks = true));
    await copy(page);
    await expect(page.getByText('Copied')).toBeVisible();
    await expect(link).toHaveCount(0);
  });
});

test('a shared link is previewed with the event name', async ({ page, request }) => {
  const { id } = await seedEvent({ name: 'Team lunch' });
  const expected: [string, string][] = [
    [`/e/${id}`, 'Team lunch | schedule it!'],
    ['/', 'Plan a Meeting | schedule it!'],
    ['/e/no-such-event', "This event doesn't exist | schedule it!"]
  ];
  for (const [path, title] of expected) {
    // what chat apps read: the HTML as the server sends it
    const html = await (await request.get(path)).text();
    expect(html.match(/<title>/g), path).toHaveLength(1);
    expect(html.match(/property="og:title"/g), path).toHaveLength(1);
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
  }
});
