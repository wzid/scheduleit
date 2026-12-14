import { createClient } from '@libsql/client';
import type { Page } from '@playwright/test';
import { E2E_DB_FILE } from '../env';
import { cell } from './input';

export async function testDb() {
  const c = createClient({ url: 'file:' + E2E_DB_FILE });
  await c.execute('PRAGMA busy_timeout = 5000');
  return c;
}

const uid = () => 't' + Math.random().toString(36).slice(2, 12);

/** Insert an event (9-11 AM Chicago, 3 days by default) and optional respondents. */
export async function seedEvent(
  o: {
    name?: string;
    tz?: string;
    start?: number;
    end?: number;
    dates?: string[];
    users?: Array<{ name: string; availability: string | null }>;
  } = {}
) {
  const id = uid();
  const userIds: string[] = [];
  const c = await testDb();
  await c.execute({
    sql: `INSERT INTO events (id, name, date_type, time_zone, start_time, end_time, dates, days)
          VALUES (?, ?, 'dates', ?, ?, ?, ?, '[]')`,
    args: [
      id,
      o.name ?? 'E2E event',
      o.tz ?? 'America/Chicago',
      o.start ?? 9,
      o.end ?? 11,
      JSON.stringify(o.dates ?? ['2027-01-04', '2027-01-05', '2027-01-06'])
    ]
  });
  for (const u of o.users ?? []) {
    const userId = uid();
    userIds.push(userId);
    await c.execute({
      sql: 'INSERT INTO users (id, event_id, name, availability) VALUES (?, ?, ?, ?)',
      args: [userId, id, u.name, u.availability]
    });
  }
  c.close();
  return { id, userIds };
}

export async function readAvailability(eventId: string, name: string) {
  const c = await testDb();
  const r = await c.execute({
    sql: 'SELECT availability FROM users WHERE event_id = ? AND name = ?',
    args: [eventId, name]
  });
  c.close();
  return r.rows[0]?.availability ?? null;
}

/** Open the page and wait until it is interactive (hydrated). */
export async function openHydrated(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
}

/** The form slides open in 100 ms; a click during that can land where the button isn't yet. */
export async function nameFormOpened(page: Page) {
  await page.getByPlaceholder('Your name').evaluate(async (input) => {
    const panel = input.closest('form')!.parentElement!.parentElement!;
    await Promise.all(panel.getAnimations().map((a) => a.finished));
  });
}

export async function startRecording(page: Page, name: string) {
  await page.getByRole('button', { name: 'Record availability' }).click();
  await nameFormOpened(page);
  await page.getByPlaceholder('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await cell(page, 0, 0).waitFor();
}
