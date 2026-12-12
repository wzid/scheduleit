// The page shows before its code runs, above all on a repeat visit (src/service-worker.ts).
import { expect, test, type Page } from '@playwright/test';
import { seedEvent } from './helpers/db';

for (const [name, shown] of [
  ['Record availability', (page: Page) => page.getByPlaceholder('Your name')],
  ["Edit Ana's availability", (page: Page) => page.getByText("Ana's times")]
] as const)
  test(`a click on "${name}" before the page is ready still counts`, async ({ page }) => {
    const { id } = await seedEvent({ users: [{ name: 'Ana', availability: null }] });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/_app/**/*.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/e/${id}`, { waitUntil: 'commit' });
    await page.getByRole('button', { name }).click();
    await expect(shown(page)).toHaveCount(0);
    release();
    await expect(shown(page)).toBeVisible();
  });
