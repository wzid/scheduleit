// Bug 3 in real browsers: Playwright sets the browser's time zone (timezoneId)
// and freezes the clock; every tooltip in the grid is compared with the
// Temporal answer key computed here in Node (independent of the page's code).
import { expect, test, type Page } from '@playwright/test';
import { nextOccurrence, oracleSlot } from '../src/lib/test/temporalOracle';
import { openHarness } from './helpers/input';

const VIEWERS = ['America/Chicago', 'UTC', 'Pacific/Auckland', 'Asia/Kolkata', 'America/St_Johns'];

// Each scenario freezes the clock on a tricky day and shows an event around it.
const SCENARIOS = [
  {
    name: 'month end',
    now: '2027-01-31T23:30:00-06:00',
    eventTz: 'America/Chicago',
    start: 9,
    end: 17,
    dates: ['2027-01-31', '2027-02-01']
  },
  {
    name: 'Dec 31',
    now: '2026-12-31T22:00:00-06:00',
    eventTz: 'Pacific/Auckland',
    start: 8,
    end: 12,
    dates: ['2026-12-31', '2027-01-01']
  },
  {
    name: 'spring forward 2027-03-14',
    now: '2027-03-14T12:00:00Z',
    eventTz: 'America/Chicago',
    start: 0,
    end: 6,
    dates: ['2027-03-13', '2027-03-14', '2027-03-15']
  },
  {
    name: 'fall back 2027-11-07',
    now: '2027-11-07T12:00:00Z',
    eventTz: 'America/Chicago',
    start: 0,
    end: 4,
    dates: ['2027-11-06', '2027-11-07', '2027-11-08']
  },
  {
    name: 'half-hour event zone',
    now: '2026-12-11T18:00:00Z',
    eventTz: 'Asia/Kolkata',
    start: 9,
    end: 17,
    dates: ['2027-01-04']
  },
  {
    name: 'days of week',
    now: '2027-03-12T18:00:00Z',
    eventTz: 'America/Chicago',
    start: 9,
    end: 17,
    days: ['M', 'F']
  }
] as const;

async function readGrid(page: Page) {
  return page.evaluate(() => ({
    displayTz:
      document.querySelector('[data-testid="display-tz"]')?.getAttribute('data-tz') ?? null,
    columns: [...document.querySelectorAll('[data-testid="column-label"]')].map((e) =>
      e.textContent!.trim()
    ),
    slots: [...document.querySelectorAll('[data-slot]')].map((e) => ({
      slot: e.getAttribute('data-slot')!,
      label: e.querySelector('[data-testid="slot-label"]')!.textContent!.trim()
    }))
  }));
}

test.beforeEach(({}, testInfo) =>
  test.skip(
    !testInfo.project.name.startsWith('desktop'),
    'time zone math is engine-specific, not input-specific'
  )
);

for (const viewer of VIEWERS) {
  test.describe(`viewer in ${viewer}`, () => {
    test.use({ timezoneId: viewer });

    for (const s of SCENARIOS) {
      test(`${s.name}: every slot shows the right local date and time`, async ({ page }) => {
        await page.clock.setFixedTime(new Date(s.now));
        const isDays = 'days' in s;
        await openHarness(page, {
          component: 'grid',
          recording: '0',
          tz: s.eventTz,
          start: String(s.start),
          end: String(s.end),
          ...(isDays ? { type: 'days', days: s.days.join(',') } : { dates: s.dates.join(',') })
        });
        const grid = await readGrid(page);
        const displayTz = grid.displayTz ?? viewer;
        const eventDates = isDays
          ? s.days.map((d) => nextOccurrence(d, new Date(s.now).getTime(), s.eventTz))
          : [...s.dates];
        const wrong: string[] = [];
        for (const { slot, label } of grid.slots) {
          const [d, t] = slot.split(',').map(Number);
          const o = oracleSlot(eventDates[d], s.start, t, s.eventTz, displayTz);
          if (!o) continue; // wall time does not exist in the event zone
          const want = isDays ? o.dayLabel : o.dateLabel;
          if (label !== want) wrong.push(`[${slot}] "${label}" != "${want}"`);
        }
        expect(grid.slots.length).toBeGreaterThan(0);
        expect(
          wrong.slice(0, 5),
          `${wrong.length} wrong slots (display zone ${displayTz})`
        ).toEqual([]);
      });
    }
  });
}

test.describe('create page calendar', () => {
  test.use({ timezoneId: 'America/Chicago' });

  test('past dates are judged in the event time zone, not the browser zone', async ({ page }) => {
    // Fri Dec 11 9:00 PM in Chicago = Sat Dec 12 4:00 PM in Auckland
    await page.clock.setFixedTime(new Date('2026-12-12T03:00:00Z'));
    await page.goto('/');
    const dec11 = page.locator('[data-melt-calendar-cell][data-value="2026-12-11"]');
    await expect(dec11).not.toHaveAttribute('data-disabled', /.*/);
    const tz = page.getByPlaceholder('Select an option...');
    await tz.click();
    await tz.fill('Pacific/Auckland');
    await page.getByRole('option', { name: 'Pacific/Auckland', exact: true }).click();
    await expect(dec11).toHaveAttribute('data-disabled', /.*/);
    await expect(
      page.locator('[data-melt-calendar-cell][data-value="2026-12-12"]')
    ).not.toHaveAttribute('data-disabled', /.*/);
  });

  test('today is selectable when it is already tomorrow on the server', async ({ page }) => {
    // Every evening in America the server (UTC) is a day ahead. Put the browser a day behind.
    const now = new Date(Date.now() - 24 * 3600 * 1000);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
    await page.clock.setFixedTime(now);
    await page.goto('/');
    const cells = page.locator('[data-melt-calendar-cell]:not([data-outside-month])');
    await expect(cells.and(page.locator('[data-today]'))).toHaveAttribute('data-value', today);
    await expect(cells.and(page.locator(`[data-value="${today}"]`))).not.toHaveAttribute(
      'data-disabled',
      /.*/
    );
  });
});
