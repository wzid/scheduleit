// Things must not touch, overlap or leave the screen, from a small phone to a desktop.
import { expect, test, type Page } from '@playwright/test';
import { openHydrated, seedEvent, startRecording } from './helpers/db';

test.use({ timezoneId: 'America/Chicago' });
test.beforeEach(() => {
  test.skip(!test.info().project.name.startsWith('desktop'), 'sets its own screen sizes');
});

const dates = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10)
  );
// 15 characters is the longest name allowed
const users = (n: number, days: number) =>
  Array.from({ length: n }, (_, i) => ({
    name: i === 0 ? 'W'.repeat(15) : `Bartholomew ${i}`,
    availability: Array(days).fill('1'.repeat(8)).join(',')
  }));

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [768, 1024],
  [1440, 900]
]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height } });

    for (const [days, people] of [
      [1, 1],
      [5, 9],
      [7, 30]
    ]) {
      test(`event page: ${days} days, ${people} people`, async ({ page }) => {
        const { id } = await seedEvent({ dates: dates(days), users: users(people, days) });
        await openHydrated(page, `/e/${id}`);
        expect(await overflow(page)).toBe(0);

        const problems = await page.evaluate(() => {
          const out: string[] = [];
          const box = (e: Element) => e.getBoundingClientRect();
          const grids = [...document.querySelectorAll('[data-testid="slot-grid"]')];
          // names and their icons stay clear of the grid and its time labels
          for (const li of document.querySelectorAll('li')) {
            for (const part of li.querySelectorAll('span, svg')) {
              for (const g of grids) {
                const a = box(part);
                const b = box(g.parentElement!.parentElement!);
                if (
                  a.width &&
                  a.right > b.left &&
                  a.left < b.right &&
                  a.bottom > b.top &&
                  a.top < b.bottom
                )
                  out.push(`${li.textContent?.trim().slice(0, 15)} overlaps the grid`);
              }
            }
          }
          // every day label is centred over its own column
          const labels = [...document.querySelectorAll('[data-testid="column-label"]')];
          labels.forEach((label, d) => {
            const a = box(label);
            const b = box(document.querySelector(`[data-slot="${d},0"]`)!);
            const off = Math.abs((a.left + a.right - b.left - b.right) / 2);
            if (off > 1) out.push(`label ${d} is ${off.toFixed(1)}px off its column`);
            if (a.width > b.width) out.push(`label ${d} is wider than its column`);
          });
          return out;
        });
        expect(problems).toEqual([]);

        // the details box of the outermost days stays on the screen
        for (const day of [0, days - 1]) {
          const slot = page.locator(`[data-slot="${day},7"]`);
          await slot.hover();
          const tip = (await slot.locator('.w-max').boundingBox())!;
          expect(tip.x).toBeGreaterThanOrEqual(0);
          expect(tip.x + tip.width).toBeLessThanOrEqual(width);
        }
        expect(await overflow(page)).toBe(0);

        await startRecording(page, 'Zoe');
        await expect.poll(() => overflow(page)).toBe(0);
      });
    }

    test('create page', async ({ page }) => {
      await openHydrated(page, '/');
      expect(await overflow(page)).toBe(0);
      // the calendar's free space is the same on both sides
      const gaps = await page.evaluate(() => {
        const card = document.querySelector('[data-melt-calendar]')!.getBoundingClientRect();
        const row = document.querySelectorAll('[data-melt-calendar] thead th div');
        return [
          row[0].getBoundingClientRect().left - card.left,
          card.right - row[row.length - 1].getBoundingClientRect().right
        ];
      });
      expect(Math.abs(gaps[0] - gaps[1])).toBeLessThanOrEqual(1);
    });
  });
}
