// Calendar dates as plain { year, month, day }. No zone is involved: a Date is only used as a UTC
// day counter.
export interface CalendarDate {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
}

const DAY_MS = 864e5;
export const MONTH_NAMES =
  'January February March April May June July August September October November December'.split(
    ' '
  );
const WEEKDAY_NAMES = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

const toUtc = ({ year, month, day }: CalendarDate) => Date.UTC(year, month - 1, day);

function fromUtc(t: number): CalendarDate {
  const d = new Date(t);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export const compareDates = (a: CalendarDate, b: CalendarDate) => toUtc(a) - toUtc(b);
export const isSameDate = (a: CalendarDate, b: CalendarDate) => compareDates(a, b) === 0;

/** YYYY-MM-DD */
export const toISO = (date: CalendarDate) => new Date(toUtc(date)).toISOString().slice(0, 10);

export function parseISO(iso: string): CalendarDate {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month, day };
}

/** "Saturday, December 12, 2026" */
export const longLabel = (date: CalendarDate) =>
  `${WEEKDAY_NAMES[new Date(toUtc(date)).getUTCDay()]}, ${MONTH_NAMES[date.month - 1]} ${date.day}, ${date.year}`;

/** The first day of the month `n` months from `date`. */
export const addMonths = ({ year, month }: CalendarDate, n: number) =>
  fromUtc(Date.UTC(year, month - 1 + n, 1));

/** Whole weeks, Sunday first, covering the month `date` is in. */
export function weeksOfMonth(date: CalendarDate): CalendarDate[][] {
  const first = Date.UTC(date.year, date.month - 1, 1);
  const last = Date.UTC(date.year, date.month, 0);
  const weeks = [];
  for (let t = first - new Date(first).getUTCDay() * DAY_MS; t <= last; t += 7 * DAY_MS) {
    weeks.push(Array.from({ length: 7 }, (_, i) => fromUtc(t + i * DAY_MS)));
  }
  return weeks;
}

/** Today's date in an IANA zone (the visitor's own zone when left out). */
export function todayIn(timeZone?: string): CalendarDate {
  const parts: Record<string, number> = {};
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  });
  for (const { type, value } of format.formatToParts(new Date())) parts[type] = Number(value);
  return { year: parts.year, month: parts.month, day: parts.day };
}
