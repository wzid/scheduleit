// On a slow device animations take longer than planned. Nothing may rely on how long they last.
import { expect, test } from '@playwright/test';
import { openHydrated, seedEvent, startRecording } from './helpers/db';
import { cell, stableCenter } from './helpers/input';

test('recording starts at the top of the grid, however long the name form takes to close', async ({
  page
}) => {
  await page.setViewportSize({ width: 402, height: 714 });
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const slower = typeof options === 'object' && Number(options.duration) * 6;
      return animate.call(this, keyframes, slower ? { ...options, duration: slower } : options);
    };
  });
  const names = ['Ana', 'Ben', 'Chen', 'Dmitri', 'Fatima', 'Gabriel', 'Hiroshi', 'Ines'];
  const { id } = await seedEvent({
    start: 0,
    end: 24,
    users: names.map((name) => ({ name, availability: null }))
  });
  await openHydrated(page, `/e/${id}`);
  await startRecording(page, 'Noor');
  await page.waitForTimeout(2000); // the form closes, then the page scrolls

  const first = await stableCenter(cell(page, 0, 0));
  const dayNames = (await page.locator('[data-day-names]').first().boundingBox())!;
  expect(first.y).toBeGreaterThan(dayNames.y + dayNames.height);
  expect(first.y).toBeLessThan(300);
});
