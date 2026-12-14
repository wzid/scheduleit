// Independent answer key for time zone math, built on the TC39 Temporal
// polyfill (its own tz database access, no date-fns / date-fns-tz).
import { Temporal } from '@js-temporal/polyfill';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_ABBR = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su']; // Temporal dayOfWeek 1..7 = Mon..Sun
const WEEKDAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const twelveHour = (h: number, m: number) =>
  `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;

export interface OracleSlot {
  epochMs: number;
  /** YYYY-MM-DD in the display time zone */
  date: string;
  weekday: string;
  /** 'H:MM' 24h in the display time zone */
  hhmm: string;
  /** what the grid tooltip should say for a dates event, e.g. "Jan 5 4:00 AM" */
  dateLabel: string;
  /** ... and for a days-of-week event, e.g. "Tuesday 4:00 AM" */
  dayLabel: string;
}

/** Wall-clock time in the event's zone for slot `slot` on `date`, or null if it doesn't exist / is ambiguous (DST). */
export function eventSlotZdt(date: string, startHour: number, slot: number, eventTz: string) {
  const minutes = startHour * 60 + slot * 15;
  // add (not set) so windows past midnight roll over to the next day
  const pdt = Temporal.PlainDate.from(date).toPlainDateTime({ hour: 0 }).add({ minutes });
  try {
    const earlier = pdt.toZonedDateTime(eventTz, { disambiguation: 'earlier' });
    const later = pdt.toZonedDateTime(eventTz, { disambiguation: 'later' });
    pdt.toZonedDateTime(eventTz, { disambiguation: 'reject' });
    return earlier.epochNanoseconds === later.epochNanoseconds ? earlier : null;
  } catch {
    return null;
  }
}

export function oracleSlot(
  date: string,
  startHour: number,
  slot: number,
  eventTz: string,
  displayTz: string
): OracleSlot | null {
  const z0 = eventSlotZdt(date, startHour, slot, eventTz);
  if (!z0) return null;
  const z = z0.withTimeZone(displayTz);
  const time = twelveHour(z.hour, z.minute);
  return {
    epochMs: z.epochMilliseconds,
    date: z.toPlainDate().toString(),
    weekday: WEEKDAY_ABBR[z.dayOfWeek - 1],
    hhmm: `${z.hour}:${String(z.minute).padStart(2, '0')}`,
    dateLabel: `${MON[z.month - 1]} ${z.day} ${time}`,
    dayLabel: `${WEEKDAY_NAME[z.dayOfWeek - 1]} ${time}`
  };
}

/** For a days-of-week event: the next date (today included, in the event zone) falling on `day`. */
export function nextOccurrence(day: string, nowMs: number, eventTz: string): string {
  const today = Temporal.Instant.fromEpochMilliseconds(nowMs)
    .toZonedDateTimeISO(eventTz)
    .toPlainDate();
  const target = WEEKDAY_ABBR.indexOf(day) + 1;
  return today.add({ days: (target - today.dayOfWeek + 7) % 7 }).toString();
}

export const addDays = (date: string, n: number) =>
  Temporal.PlainDate.from(date).add({ days: n }).toString();

/** Offset (minutes) of a zone at an instant. */
export const offsetMinutes = (epochMs: number, tz: string) =>
  Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(tz).offsetNanoseconds / 6e10;
