// Time zone / calendar math for the event availability grid.
//
// Model: the grid is defined in the EVENT's time zone. Column d is event date d
// (or weekday d), slot t is the wall-clock time `startTime + 15 min * t` on that
// date in the event zone. That is also what the stored availability string
// indexes, so it is the same for every viewer. For display, each slot is turned
// into a real instant and formatted in the viewer's zone.
//
// Everything here takes explicit IANA zone names and never reads the process /
// browser zone (no `new Date(y, m, d)`, `getDate`, `setDate`, `toISOString`
// date slicing), so results do not depend on where the code runs.
import type { DayAbbreviation } from '$lib/constants';

export type Timeline =
  | { type: 'days'; days: Array<DayAbbreviation> }
  | { type: 'dates'; dates: Array<string> };

export interface EventGridInput {
  /** Event start hour (0-23) in the event's time zone. */
  startTime: number;
  /** Event end hour (1-24) in the event's time zone. */
  endTime: number;
  timeline: Timeline;
  eventTimeZone: string;
  viewerTimeZone: string;
  /** "Now", injectable for tests. Only used to pick the week for days-of-week events. */
  now?: Date;
}

export interface SlotInfo {
  /** YYYY-MM-DD in the display zone */
  date: string;
  /** 'H:MM' 24h in the display zone */
  time: string;
  weekday: DayAbbreviation;
}

export interface EventGrid {
  /** Zone the labels are shown in: the viewer's, or the event's when the offset between them changes inside the grid (DST). */
  displayTimeZone: string;
  /** Column keys in display order: YYYY-MM-DD dates (display zone) or day abbreviations. */
  columns: string[];
  /** Row labels: one 'H:MM' entry per 15-minute slot, in the display zone. */
  timeSlots: string[];
  /** Label ('H:MM') for the bottom edge of the grid. */
  endLabel: string;
  isDaysTimeline: boolean;
  /** Exact date/time of every slot, [column][slot], in the display zone. */
  slots: SlotInfo[][];
  /** The UTC instant of every slot, [column][slot]. */
  instants: Date[][];
}

const WEEKDAYS: DayAbbreviation[] = ['Su', 'M', 'T', 'W', 'Th', 'F', 'Sa']; // Date#getUTCDay order
const pad = (n: number) => String(n).padStart(2, '0');
const SLOT_MS = 15 * 60 * 1000;

// ---------------------------------------------------------------------------
// zone primitives (Intl only)

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric'
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock fields of an instant in a zone. */
export function zonedParts(instant: Date | number, timeZone: string) {
  const parts: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(instant)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour % 24,
    minute: parts.minute,
    second: parts.second
  };
}

/** UTC offset of a zone at an instant, in milliseconds (east positive). */
export function offsetMs(instant: Date | number, timeZone: string): number {
  const t = typeof instant === 'number' ? instant : instant.getTime();
  const p = zonedParts(t, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}

const DAY_MS = 864e5;

/**
 * The zone's offset if it is the same all the way from `from` to `to`, else null.
 * Only for windows of a few days: no zone changes its offset twice that quickly.
 */
function steadyOffset(from: number, to: number, timeZone: string): number | null {
  const offset = offsetMs(from, timeZone);
  return offset === offsetMs(to, timeZone) ? offset : null;
}

/**
 * The instant at which the wall clock in `timeZone` reads the given time.
 * For a wall time skipped by DST this returns the instant just after the gap
 * (like Temporal's 'compatible'); for a repeated one, the earlier instant.
 */
export function fromZonedWallTime(
  date: string,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  // offset before and after the wall time; try both, prefer the earlier valid instant. `wall` is up
  // to 14 hours away from the real instant, so look a full day to either side.
  const before = offsetMs(wall - DAY_MS, timeZone);
  const candidates = [before, offsetMs(wall + DAY_MS, timeZone)]
    .map((off) => wall - off)
    .filter((t) => wall - offsetMs(t, timeZone) === t);
  if (candidates.length) return new Date(Math.min(...candidates));
  // skipped wall time: move forward by the size of the gap
  return new Date(wall - before);
}

// ---------------------------------------------------------------------------
// calendar dates as plain YYYY-MM-DD strings (no zone involved)

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return utcDate(new Date(Date.UTC(y, m - 1, d + n)));
}

const utcDate = (t: Date) =>
  `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;

export function weekdayOf(date: string): DayAbbreviation {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function dateIn(instant: Date | number, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Next date (today included, in `timeZone`) that falls on `day`. */
export function nextOccurrence(day: DayAbbreviation, now: Date, timeZone: string): string {
  const today = dateIn(now, timeZone);
  const diff = (WEEKDAYS.indexOf(day) - WEEKDAYS.indexOf(weekdayOf(today)) + 7) % 7;
  return addDays(today, diff);
}

export function shiftColumns(timeline: Timeline, dayShift: number): string[] {
  if (timeline.type === 'dates') return timeline.dates.map((d) => addDays(d, dayShift));
  const order = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su'] as DayAbbreviation[];
  return timeline.days.map((day) => order[(order.indexOf(day) + dayShift + 7 * 10) % 7]);
}

// ---------------------------------------------------------------------------
// the grid

/** Number of hours the event window spans (a 0-24 or 9-9 window is a full day). */
export const windowHours = (start: number, end: number) =>
  end > start ? end - start : end + 24 - start;

// Generate 'H:MM' wall-clock slots between start and end hour
export function generateTimeSlots(start: number, end: number): string[] {
  const slots = [];
  const hours = windowHours(start, end);
  for (let i = 0; i < hours; i++) {
    const hour = (start + i) % 24;
    for (let quarter = 0; quarter < 4; quarter++) {
      slots.push(`${hour}:${pad(quarter * 15)}`);
    }
  }
  return slots;
}

/** Instant of slot `slot` (15 min each) on event date `date`. */
export function eventSlotInstant(
  date: string,
  startTime: number,
  slot: number,
  eventTimeZone: string
): Date {
  const minutes = startTime * 60 + slot * 15;
  const day = addDays(date, Math.floor(minutes / 1440));
  const inDay = minutes % 1440;
  return fromZonedWallTime(day, Math.floor(inDay / 60), inDay % 60, eventTimeZone);
}

function slotInfo(instant: Date, timeZone: string, offset: number | null = null): SlotInfo {
  if (offset !== null) {
    const wall = new Date(instant.getTime() + offset);
    return {
      date: utcDate(wall),
      time: `${wall.getUTCHours()}:${pad(wall.getUTCMinutes())}`,
      weekday: WEEKDAYS[wall.getUTCDay()]
    };
  }
  const p = zonedParts(instant, timeZone);
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  return { date, time: `${p.hour}:${pad(p.minute)}`, weekday: weekdayOf(date) };
}

export function buildEventGrid(input: EventGridInput): EventGrid {
  const { startTime, endTime, timeline, eventTimeZone, viewerTimeZone } = input;
  const now = input.now ?? new Date();
  const isDaysTimeline = timeline.type === 'days';
  const eventDates =
    timeline.type === 'dates'
      ? timeline.dates
      : timeline.days.map((day) => nextOccurrence(day, now, eventTimeZone));
  const slotCount = windowHours(startTime, endTime) * 4;

  // Asking Intl about every slot is by far the slowest part of a big grid. Away from a DST change
  // a whole column shares one offset per zone, so ask once per column and do the rest with plain
  // arithmetic. Columns near a change go slot by slot.
  const columns = eventDates.map((date) => {
    const [y, m, d] = date.split('-').map(Number);
    const wall = Date.UTC(y, m - 1, d, startTime);
    const wallEnd = wall + slotCount * SLOT_MS;
    const eventOffset = steadyOffset(wall - 1.5 * DAY_MS, wallEnd + 1.5 * DAY_MS, eventTimeZone);
    const instants = Array.from({ length: slotCount + 1 }, (_, t) =>
      eventOffset === null
        ? eventSlotInstant(date, startTime, t, eventTimeZone)
        : new Date(wall + t * SLOT_MS - eventOffset)
    );
    const end = instants.pop()!;
    const viewerOffset =
      viewerTimeZone === eventTimeZone
        ? eventOffset
        : steadyOffset(instants[0].getTime(), end.getTime(), viewerTimeZone);
    return { instants, end, eventOffset, viewerOffset };
  });
  const instants = columns.map((column) => column.instants);

  // One set of row labels only works if viewer-minus-event offset is the same
  // for every slot of every column. Otherwise (a DST change inside the grid
  // for one of the two zones) show the event's own wall-clock times.
  const offsets = new Set<number>();
  if (viewerTimeZone !== eventTimeZone) {
    for (const { instants, end, eventOffset, viewerOffset } of columns) {
      if (eventOffset !== null && viewerOffset !== null) {
        offsets.add(viewerOffset - eventOffset);
        continue;
      }
      for (const instant of [...instants, end]) {
        offsets.add(offsetMs(instant, viewerTimeZone) - offsetMs(instant, eventTimeZone));
      }
    }
  }
  const inViewerZone = viewerTimeZone !== eventTimeZone && offsets.size <= 1;
  const displayTimeZone = inViewerZone ? viewerTimeZone : eventTimeZone;

  if (!inViewerZone) {
    // event wall clock, computed arithmetically so DST gaps/overlaps in the
    // event zone still show every slot once
    const timeSlots = generateTimeSlots(startTime, endTime);
    const slots = eventDates.map((date, d) =>
      timeSlots.map((time, t) => {
        const minutes = startTime * 60 + t * 15;
        const day = minutes < 1440 ? date : addDays(date, Math.floor(minutes / 1440));
        const weekday = isDaysTimeline ? timeline.days[d] : weekdayOf(day);
        return { date: day, time, weekday };
      })
    );
    return {
      displayTimeZone,
      columns: isDaysTimeline ? [...timeline.days] : [...eventDates],
      timeSlots,
      endLabel: endTime % 24 === 0 ? '24:00' : `${endTime}:00`,
      isDaysTimeline,
      slots,
      instants
    };
  }

  const slots = columns.map(({ instants, viewerOffset }) =>
    instants.map((i) => slotInfo(i, viewerTimeZone, viewerOffset))
  );
  const end = columns.length ? slotInfo(columns[0].end, viewerTimeZone).time : '0:00';
  return {
    displayTimeZone,
    columns: slots.map((column) => (isDaysTimeline ? column[0].weekday : column[0].date)),
    timeSlots: slots[0]?.map((s) => s.time) ?? [],
    endLabel: end === '0:00' ? '24:00' : end,
    isDaysTimeline,
    slots,
    instants
  };
}

// ---------------------------------------------------------------------------
// formatting

// Convert 24h 'H:MM' to display format (12h with am/pm)
export function formatTime(time: string): string {
  if (time === '24:00') {
    time = '23:59';
  }
  const [hour, minute] = time.split(':').map(Number);
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minute.toString().padStart(2, '0')} ${period}`;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** 'YYYY-MM-DD' -> 'Jan 4' (the date itself; no zone conversion). */
export function formatColumnDate(dateString: string): string {
  const [, m, d] = dateString.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** Tooltip text for one slot, e.g. "Jan 4 9:15 AM" or "Monday 9:15 AM", in the display zone. */
export function slotLabel(
  grid: EventGrid,
  dayIndex: number,
  timeIndex: number,
  dayNames: Record<string, string>
): string {
  const slot = grid.slots[dayIndex][timeIndex];
  const time = formatTime(slot.time);
  if (grid.isDaysTimeline) {
    return `${dayNames[slot.weekday]} ${time}`;
  }
  return `${formatColumnDate(slot.date)} ${time}`;
}
