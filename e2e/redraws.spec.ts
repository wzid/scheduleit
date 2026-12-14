// The availability grid is the expensive part of the page (up to 1,920 cells), so it must be drawn
// once per change, and not at all when nothing changed.
import { expect, test, type Page } from '@playwright/test';
import { openHydrated, seedEvent } from './helpers/db';
import { cell } from './helpers/input';

const DAY = '11110000'; // 9-11 in quarters of an hour
const seed = () => seedEvent({ users: [{ name: 'Ana', availability: [DAY, DAY, DAY].join(',') }] });

/** Counts from now on how often a block of cells is drawn, and how often one cell is corrected. */
async function countDraws(page: Page) {
  await page.evaluate(() => {
    const draws = { blocks: 0, cells: 0 };
    Object.assign(window, { draws });
    new MutationObserver((changes) => {
      for (const { type, target, addedNodes } of changes) {
        const isBlock = (target as Element).classList.contains('slots');
        if (type === 'childList' && isBlock && addedNodes.length > 1) draws.blocks++;
        if (type === 'attributes') draws.cells++;
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-checked']
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { draws: { blocks: number; cells: number } }).draws);
}

test('starting to edit draws the saved times at once', async ({ page }) => {
  const { id } = await seed();
  await openHydrated(page, `/e/${id}`);
  const draws = await countDraws(page);

  await page.getByRole('button', { name: "Edit Ana's availability" }).click();
  await expect(cell(page, 0, 3)).toHaveAttribute('aria-checked', 'true');
  await expect(cell(page, 0, 4)).toHaveAttribute('aria-checked', 'false');

  expect(await draws()).toEqual({ blocks: 1, cells: 0 });
});

test('saving draws the new times once, not again when the page data is refetched', async ({
  page
}) => {
  const { id } = await seed();
  await openHydrated(page, `/e/${id}`);
  await page.getByRole('button', { name: "Edit Ana's availability" }).click();
  await cell(page, 0, 4).click();
  const draws = await countDraws(page);

  const refetched = page.waitForResponse((response) => response.url().includes('__data.json'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await (await refetched).finished();
  await expect(page.locator('[data-slot="0,4"]')).toContainText('1/1 available');
  await page.waitForTimeout(200); // time for a second draw

  expect(await draws()).toEqual({ blocks: 1, cells: 0 });
});
