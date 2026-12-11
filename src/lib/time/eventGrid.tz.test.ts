// Bug 3: "the calendar is wrong on some dates". Every expectation here comes
// from the Temporal answer key (src/lib/test/temporalOracle.ts), never from
// date-fns-tz. The process time zone is set to the viewer's zone for each case,
// because that is what the code sees in a real browser.
import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DAYS_OF_THE_WEEK, type DayAbbreviation } from '$lib/constants';
import { buildEventGrid, shiftColumns, slotLabel, type Timeline } from './eventGrid';
import { addDays, nextOccurrence, oracleSlot } from '$lib/test/temporalOracle';

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
});

function asViewer<T>(viewerTz: string, fn: () => T): T {
  process.env.TZ = viewerTz;
  return fn();
}

interface Case {
  eventTz: string;
  viewerTz: string;
  start: number;
  end: number;
  timeline: Timeline;
  now: Date;
}

/** Compare every slot's tooltip (and header) to the answer key. Returns mismatches. */
function mismatches(c: Case) {
  return asViewer(c.viewerTz, () => {
    const grid = buildEventGrid({
      startTime: c.start,
      endTime: c.end,
      timeline: c.timeline,
      eventTimeZone: c.eventTz,
      viewerTimeZone: c.viewerTz,
      now: c.now
    });
    // The grid may choose to display in the event zone (e.g. dates spanning a
    // DST change); it must then say so. Otherwise it displays in the viewer's.
    const displayTz = (grid as { displayTimeZone?: string }).displayTimeZone ?? c.viewerTz;
    const eventDates =
      c.timeline.type === 'dates'
        ? c.timeline.dates
        : c.timeline.days.map((d) => nextOccurrence(d, c.now.getTime(), c.eventTz));
    const out: string[] = [];
    eventDates.forEach((date, d) => {
      for (let t = 0; t < grid.timeSlots.length; t++) {
        const o = oracleSlot(date, c.start, t, c.eventTz, displayTz);
        if (!o) continue; // wall time doesn't exist / is ambiguous in the event zone
        const want = c.timeline.type === 'dates' ? o.dateLabel : o.dayLabel;
        const got = slotLabel(grid, d, t, DAYS_OF_THE_WEEK);
        if (got !== want) out.push(`col ${d} slot ${t}: got "${got}" want "${want}"`);
      }
    });
    return { out, grid, displayTz };
  });
}

const dates = (...d: string[]): Timeline => ({ type: 'dates', dates: d });
const days = (...d: DayAbbreviation[]): Timeline => ({ type: 'days', days: d });
const DEC_11 = new Date('2026-12-11T18:00:00Z');

describe('slots map to the right wall-clock time and date for the viewer', () => {
  it.each<[string, Case]>([
    [
      'DST: event date is in daylight time but "today" is not (Chicago event, UTC viewer)',
      {
        eventTz: 'America/Chicago',
        viewerTz: 'UTC',
        start: 9,
        end: 17,
        timeline: dates('2027-03-15'),
        now: DEC_11
      }
    ],
    [
      'half-hour zone: Asia/Kolkata viewer (+5:30)',
      {
        eventTz: 'UTC',
        viewerTz: 'Asia/Kolkata',
        start: 9,
        end: 17,
        timeline: dates('2027-01-04'),
        now: DEC_11
      }
    ],
    [
      'half-hour zone: America/St_Johns viewer (-3:30)',
      {
        eventTz: 'UTC',
        viewerTz: 'America/St_Johns',
        start: 9,
        end: 17,
        timeline: dates('2027-01-04'),
        now: DEC_11
      }
    ],
    [
      'offset wraps past 12h: Chicago event seen from Auckland is the NEXT day',
      {
        eventTz: 'America/Chicago',
        viewerTz: 'Pacific/Auckland',
        start: 9,
        end: 17,
        timeline: dates('2027-01-04', '2027-01-05'),
        now: DEC_11
      }
    ],
    [
      'only the end of the window crosses midnight for the viewer (UTC 12-20 seen from Tokyo)',
      {
        eventTz: 'UTC',
        viewerTz: 'Asia/Tokyo',
        start: 12,
        end: 20,
        timeline: dates('2027-01-04'),
        now: DEC_11
      }
    ],
    [
      "day shift across the viewer's own DST change (Honolulu event, Chicago viewer, 2027-03-14)",
      {
        eventTz: 'Pacific/Honolulu',
        viewerTz: 'America/Chicago',
        start: 21,
        end: 23,
        timeline: dates('2027-03-14'),
        now: DEC_11
      }
    ],
    [
      'fall back: 2027-11-07 Chicago viewer of a Tokyo event',
      {
        eventTz: 'Asia/Tokyo',
        viewerTz: 'America/Chicago',
        start: 9,
        end: 12,
        timeline: dates('2027-11-07', '2027-11-08'),
        now: DEC_11
      }
    ],
    [
      'year end: Dec 31 Auckland event seen from Chicago',
      {
        eventTz: 'Pacific/Auckland',
        viewerTz: 'America/Chicago',
        start: 8,
        end: 12,
        timeline: dates('2026-12-31', '2027-01-01'),
        now: DEC_11
      }
    ],
    [
      'days-of-week event: Chicago Monday seen from Auckland is Tuesday',
      {
        eventTz: 'America/Chicago',
        viewerTz: 'Pacific/Auckland',
        start: 9,
        end: 17,
        timeline: days('M', 'W'),
        now: DEC_11
      }
    ]
  ])('%s', (_name, c) => {
    expect(mismatches(c).out.slice(0, 5)).toEqual([]);
  });

  it('when the viewer is in the event zone nothing moves', () => {
    expect(
      mismatches({
        eventTz: 'America/Chicago',
        viewerTz: 'America/Chicago',
        start: 0,
        end: 24,
        timeline: dates('2027-01-31', '2027-02-01'),
        now: DEC_11
      }).out
    ).toEqual([]);
  });

  it('column headers show the viewer-local date of each column', () => {
    const { grid } = mismatches({
      eventTz: 'America/Chicago',
      viewerTz: 'Pacific/Auckland',
      start: 9,
      end: 17,
      timeline: dates('2027-01-04'),
      now: DEC_11
    });
    expect(grid.columns).toEqual(['2027-01-05']);
  });

  it('row labels are the viewer wall-clock times when they are the same for every column', () => {
    const { grid, displayTz } = mismatches({
      eventTz: 'UTC',
      viewerTz: 'Asia/Kolkata',
      start: 9,
      end: 11,
      timeline: dates('2027-01-04'),
      now: DEC_11
    });
    expect(displayTz).toBe('Asia/Kolkata');
    expect(grid.timeSlots.slice(0, 3)).toEqual(['14:30', '14:45', '15:00']);
    expect(grid.endLabel).toBe('16:30');
  });
});

describe('shiftColumns moves dates by whole calendar days in any viewer zone', () => {
  const zones = [
    'America/Chicago',
    'America/St_Johns',
    'Pacific/Auckland',
    'Asia/Kolkata',
    'UTC',
    'Europe/London'
  ];
  it('matches Temporal PlainDate.add for every date in 2026-2028 (property)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...zones),
        fc.date({
          min: new Date('2026-01-01T00:00:00Z'),
          max: new Date('2028-12-31T00:00:00Z'),
          noInvalidDate: true
        }),
        fc.constantFrom(-1, 1),
        (tz, d, shift) => {
          const date = d.toISOString().slice(0, 10);
          const got = asViewer(tz, () => shiftColumns(dates(date), shift));
          expect(got).toEqual([addDays(date, shift)]);
        }
      ),
      { numRuns: 2000 }
    );
  });
});

describe('properties against the answer key', () => {
  const zones = [
    'America/Chicago',
    'UTC',
    'Pacific/Auckland',
    'Asia/Kolkata',
    'America/St_Johns',
    'Asia/Kathmandu',
    'Europe/London',
    'Australia/Lord_Howe',
    'Pacific/Honolulu',
    'Asia/Tokyo',
    'Pacific/Chatham',
    'America/Los_Angeles'
  ];
  const caseArb = fc.record({
    eventTz: fc.constantFrom(...zones),
    viewerTz: fc.constantFrom(...zones),
    start: fc.integer({ min: 0, max: 23 }),
    len: fc.integer({ min: 1, max: 24 }),
    date: fc.date({
      min: new Date('2026-12-01T00:00:00Z'),
      max: new Date('2028-12-31T00:00:00Z'),
      noInvalidDate: true
    }),
    nDates: fc.integer({ min: 1, max: 3 }),
    now: fc.date({
      min: new Date('2026-12-01T00:00:00Z'),
      max: new Date('2027-12-31T00:00:00Z'),
      noInvalidDate: true
    })
  });

  it('every slot label matches Temporal for any event zone, viewer zone, date and window', () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        const first = c.date.toISOString().slice(0, 10);
        const ds = Array.from({ length: c.nDates }, (_, i) => addDays(first, i));
        const end = Math.min(24, c.start + c.len);
        expect(
          mismatches({
            eventTz: c.eventTz,
            viewerTz: c.viewerTz,
            start: c.start,
            end,
            timeline: dates(...ds),
            now: c.now
          }).out.slice(0, 3)
        ).toEqual([]);
      }),
      { numRuns: 300 }
    );
  });

  it('a slot is the same UTC instant whatever the viewer zone', () => {
    fc.assert(
      fc.property(caseArb, fc.constantFrom(...zones), (c, otherViewer) => {
        const date = c.date.toISOString().slice(0, 10);
        const end = Math.min(24, c.start + c.len);
        const instants = [c.viewerTz, otherViewer].map((viewer) =>
          asViewer(viewer, () => {
            const grid = buildEventGrid({
              startTime: c.start,
              endTime: end,
              timeline: dates(date),
              eventTimeZone: c.eventTz,
              viewerTimeZone: viewer,
              now: c.now
            });
            const displayTz = (grid as { displayTimeZone?: string }).displayTimeZone ?? viewer;
            // what the viewer reads (tooltip) must correspond to the oracle's instant in that zone
            return Array.from({ length: grid.timeSlots.length }, (_, t) => {
              const o = oracleSlot(date, c.start, t, c.eventTz, displayTz);
              return o && slotLabel(grid, 0, t, DAYS_OF_THE_WEEK) === o.dateLabel
                ? o.epochMs
                : o
                  ? 'WRONG'
                  : null;
            });
          })
        );
        expect(instants[0]).toEqual(instants[1]);
        expect(instants[0]).not.toContain('WRONG');
      }),
      { numRuns: 200 }
    );
  });
});

describe('purity', () => {
  it('the grid depends only on its explicit zones, never on the process zone', () => {
    const zones = [
      'America/Chicago',
      'UTC',
      'Pacific/Auckland',
      'Asia/Kolkata',
      'America/St_Johns',
      'Pacific/Kiritimati'
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...zones),
        fc.constantFrom(...zones),
        fc.constantFrom(...zones),
        fc.date({
          min: new Date('2026-12-01T00:00:00Z'),
          max: new Date('2028-12-31T00:00:00Z'),
          noInvalidDate: true
        }),
        (eventTz, viewerTz, processTz, d) => {
          const input = {
            startTime: 9,
            endTime: 17,
            timeline: dates(d.toISOString().slice(0, 10)),
            eventTimeZone: eventTz,
            viewerTimeZone: viewerTz,
            now: DEC_11
          };
          const a = asViewer(viewerTz, () => buildEventGrid(input));
          const b = asViewer(processTz, () => buildEventGrid(input));
          expect(b).toEqual(a);
        }
      ),
      { numRuns: 200 }
    );
  });
});
