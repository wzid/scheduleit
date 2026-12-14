// Desktop mouse behaviour (all three engines) + bug 2: drags that never end.
import { expect, test } from '@playwright/test';
import {
  availability,
  cell,
  centerOf,
  dayButton,
  expectedAvailability,
  isTouchProject,
  mouseDrag,
  openHarness,
  rect,
  selectedDays
} from './helpers/input';

const GRID = {
  component: 'grid',
  tz: 'UTC',
  start: '9',
  end: '11',
  dates: '2027-01-04,2027-01-05,2027-01-06'
};
const SLOTS = 8;

test.use({ timezoneId: 'UTC' });
test.beforeEach(({}, testInfo) => test.skip(isTouchProject(testInfo), 'mouse-only'));

test('drag-select then drag-deselect', async ({ page }) => {
  await openHarness(page, GRID);
  await mouseDrag(page, await centerOf(cell(page, 0, 0)), await centerOf(cell(page, 2, 7)));
  expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 0, 2, 7)));
  await mouseDrag(page, await centerOf(cell(page, 1, 1)), await centerOf(cell(page, 1, 6)));
  const kept = rect(0, 0, 2, 7).filter(([d, t]) => !(d === 1 && t >= 1 && t <= 6));
  expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, kept));
});

test('click toggles a single slot', async ({ page }) => {
  await openHarness(page, GRID);
  await cell(page, 2, 3).click();
  expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, [[2, 3]]));
  await cell(page, 2, 3).click();
  expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, []));
});

test.describe('bug 2: the drag always ends', () => {
  test('releasing outside the grid ends the drag', async ({ page }) => {
    await openHarness(page, GRID);
    const a = await centerOf(cell(page, 0, 0));
    const b = await centerOf(cell(page, 0, 3));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.move(b.x + 600, b.y + 300, { steps: 5 }); // off the grid
    await page.mouse.up();
    const after = await availability(page);
    expect(after).toBe(expectedAvailability(3, SLOTS, rect(0, 0, 0, 3)));
    // hovering back over the grid with no button held must not paint
    await page.mouse.move(
      (await centerOf(cell(page, 2, 7))).x,
      (await centerOf(cell(page, 2, 7))).y,
      { steps: 10 }
    );
    expect(await availability(page)).toBe(after);
  });

  test('right-click does not start a drag (context menu swallows mouseup)', async ({ page }) => {
    await openHarness(page, GRID);
    const a = await centerOf(cell(page, 0, 0));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down({ button: 'right' });
    // On macOS the native context menu eats the mouseup, so we never send one.
    // Moving afterwards with the menu dismissed:
    const b = await centerOf(cell(page, 2, 7));
    await page.mouse.move(b.x, b.y, { steps: 10 });
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, []));
  });

  test('day boxes: right-click does not start a drag', async ({ page }) => {
    await openHarness(page, { component: 'days' });
    const a = await centerOf(dayButton(page, 'Su'));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down({ button: 'right' });
    const b = await centerOf(dayButton(page, 'Th'));
    await page.mouse.move(b.x, b.y, { steps: 10 });
    // nothing may look selected (preview) or be committed
    await expect(page.locator('[data-day].bg-peach-200')).toHaveCount(0);
    expect(await selectedDays(page)).toBe('');
  });

  test('window blur mid-drag ends the drag (synthetic blur: weaker evidence)', async ({
    page
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'weaker-evidence',
      description: 'window blur is dispatched from script'
    });
    await openHarness(page, GRID);
    const a = await centerOf(cell(page, 0, 0));
    const b = await centerOf(cell(page, 0, 2));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')));
    // the real mouseup happened in another app; Playwright must release its own
    // button state, so release far away from the page content first
    const c = await centerOf(cell(page, 2, 7));
    await page.mouse.move(c.x, c.y, { steps: 10 });
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 0, 0, 2)));
    await page.mouse.up();
  });
});

test.describe('day boxes with a mouse', () => {
  test('drag selects a range, drag from a selected day removes', async ({ page }) => {
    await openHarness(page, { component: 'days' });
    await mouseDrag(
      page,
      await centerOf(dayButton(page, 'M')),
      await centerOf(dayButton(page, 'F'))
    );
    expect(await selectedDays(page)).toBe('M,T,W,Th,F');
    await mouseDrag(
      page,
      await centerOf(dayButton(page, 'T')),
      await centerOf(dayButton(page, 'W'))
    );
    expect(await selectedDays(page)).toBe('M,Th,F');
  });
});

test.describe('keyboard', () => {
  test('grid: arrows move, Space/Enter toggle', async ({ page }) => {
    await openHarness(page, GRID);
    await cell(page, 0, 0).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.keyboard.press('Space'); // toggled back off
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    expect(await availability(page)).toBe(
      expectedAvailability(3, SLOTS, [
        [0, 0],
        [0, 2],
        [2, 1]
      ])
    );
    await expect(cell(page, 2, 1)).toBeFocused();
    await expect(cell(page, 2, 1)).toHaveAttribute('aria-checked', 'true');
  });

  test('grid: only one cell is in the tab order', async ({ page }) => {
    await openHarness(page, GRID);
    await expect(page.locator('[data-day-index][tabindex="0"]')).toHaveCount(1);
  });

  test('day boxes: Space and Enter toggle the focused day', async ({ page }) => {
    await openHarness(page, { component: 'days' });
    await dayButton(page, 'M').focus();
    await page.keyboard.press('Space');
    // (not Tab: Safari skips buttons on Tab unless the user enables it)
    await dayButton(page, 'T').focus();
    await page.keyboard.press('Enter');
    expect(await selectedDays(page)).toBe('M,T');
    await expect(dayButton(page, 'T')).toHaveAttribute('aria-pressed', 'true');
  });
});
