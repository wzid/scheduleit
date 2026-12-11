// Bug 1: drag-to-select on phones. Runs on the `pixel` (real CDP touch) and
// `iphone` (real tap, synthetic drag = weaker evidence) projects.
import { expect, test } from '@playwright/test';
import {
  availability,
  CdpTouch,
  cell,
  centerOf,
  dayButton,
  expectedAvailability,
  isTouchProject,
  openHarness,
  rect,
  selectedDays,
  touchDrag,
  touchTap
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
test.beforeEach(({}, testInfo) => test.skip(!isTouchProject(testInfo), 'touch-only'));

test.describe('event grid (DayTimeRange) on a phone', () => {
  test('tap selects exactly one slot', async ({ page }, testInfo) => {
    await openHarness(page, GRID);
    await touchTap(page, await centerOf(cell(page, 1, 2)), testInfo);
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, [[1, 2]]));
  });

  test('drag down a column selects the range', async ({ page }, testInfo) => {
    await openHarness(page, GRID);
    await touchDrag(
      page,
      await centerOf(cell(page, 0, 1)),
      await centerOf(cell(page, 0, 6)),
      testInfo
    );
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 1, 0, 6)));
  });

  test('diagonal drag selects a rectangle, then dragging from a selected slot deselects', async ({
    page
  }, testInfo) => {
    await openHarness(page, GRID);
    await touchDrag(
      page,
      await centerOf(cell(page, 0, 0)),
      await centerOf(cell(page, 2, 7)),
      testInfo
    );
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 0, 2, 7)));
    await touchDrag(
      page,
      await centerOf(cell(page, 1, 2)),
      await centerOf(cell(page, 2, 5)),
      testInfo
    );
    const kept = rect(0, 0, 2, 7).filter(([d, t]) => !(d >= 1 && t >= 2 && t <= 5));
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, kept));
  });

  test('the page does not scroll while dragging on the grid', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pixel', 'needs real gesture recognition (CDP)');
    await openHarness(page, GRID);
    const before = await page.evaluate(() => scrollY);
    await touchDrag(
      page,
      await centerOf(cell(page, 0, 7)),
      await centerOf(cell(page, 0, 0)),
      testInfo
    );
    expect(await page.evaluate(() => scrollY)).toBe(before);
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 0, 0, 7)));
  });

  test('swiping on the time labels scrolls the page and selects nothing', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'pixel', 'needs real gesture recognition (CDP)');
    await openHarness(page, GRID);
    const label = page.getByTestId('grid-section').getByText('10:00 AM').first();
    const from = await centerOf(label);
    const touch = await CdpTouch.create(page);
    await touch.drag(from, { x: from.x, y: from.y - 250 }, { steps: 12 });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, []));
  });

  test('a second finger is ignored', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pixel', 'multi-touch needs CDP');
    await openHarness(page, GRID);
    const touch = await CdpTouch.create(page);
    const a = await centerOf(cell(page, 0, 1));
    const b = await centerOf(cell(page, 0, 4));
    const second = await centerOf(cell(page, 2, 6));
    await touch.send('touchStart', [a]);
    await touch.send('touchMove', [{ x: a.x, y: a.y + 3 }]);
    await touch.send('touchStart', [{ x: a.x, y: a.y + 3 }, second]);
    await touch.send('touchMove', [b, second]);
    await touch.send('touchEnd', [b]);
    await touch.send('touchEnd', []);
    await page.waitForTimeout(300);
    expect(await availability(page)).toBe(expectedAvailability(3, SLOTS, rect(0, 1, 0, 4)));
  });
});

test.describe('day-of-week boxes (DaySelector) on a phone', () => {
  test('drag from Su to W selects four days', async ({ page }, testInfo) => {
    await openHarness(page, { component: 'days' });
    await touchDrag(
      page,
      await centerOf(dayButton(page, 'Su')),
      await centerOf(dayButton(page, 'W')),
      testInfo
    );
    expect(await selectedDays(page)).toBe('Su,M,T,W');
  });

  test('tap toggles one day', async ({ page }, testInfo) => {
    await openHarness(page, { component: 'days' });
    await touchTap(page, await centerOf(dayButton(page, 'Th')), testInfo);
    expect(await selectedDays(page)).toBe('Th');
    await touchTap(page, await centerOf(dayButton(page, 'Th')), testInfo);
    expect(await selectedDays(page)).toBe('');
  });

  test('scrolling the page with a finger that starts on a day does not toggle it', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'pixel', 'needs real gesture recognition (CDP)');
    await openHarness(page, { component: 'days' });
    const from = await centerOf(dayButton(page, 'M'));
    await (await CdpTouch.create(page)).drag(from, { x: from.x, y: from.y - 200 }, { steps: 12 });
    expect(await selectedDays(page)).toBe('');
  });
});
