// FROZEN COPY of src/lib/time/eventGrid.ts before the bug 3 fix (commit b8f7bf2).
// Used only by scripts/compare-event-dates.ts to report what changed for real events.

// Time zone / calendar math for the event availability grid.
//
// NOTE: this is a behaviour-preserving extraction of the code that used to live
// inline in DayTimeRange.svelte. Several functions still depend on the
// process-local time zone (`new Date(y, m, d)`, `setDate`, `getDate`), exactly
// like the original, which in the browser is the viewer's time zone.
import { formatInTimeZone } from 'date-fns-tz';
type DayAbbreviation = 'Su' | 'M' | 'T' | 'W' | 'Th' | 'F' | 'Sa';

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
  /** "Today", injectable for tests. */
  now?: Date;
}

export interface EventGrid {
  /** Whole-hour difference viewer - event. */
  offsetHours: number;
  dayShift: number;
  /** Column keys in display order: YYYY-MM-DD dates or day abbreviations. */
  columns: string[];
  /** One entry per 15-minute slot, 'H:MM' 24h in the viewer's time zone. */
  timeSlots: string[];
  /** Label (24h 'H:MM') for the bottom edge of the grid. */
  endLabel: string;
  isDaysTimeline: boolean;
}

// Calculate timezone offset in hours
export function calculateTimezoneOffset(
  sourceTimezone: string,
  targetTimezone: string,
  now: Date = new Date()
): number {
  if (sourceTimezone === targetTimezone) {
    return 0;
  }
  // Create a reference date at noon to avoid DST issues
  const referenceDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);

  // Format the date in both timezones and extract the hour
  const sourceHour = parseInt(formatInTimeZone(referenceDate, sourceTimezone, 'H'));
  const targetHour = parseInt(formatInTimeZone(referenceDate, targetTimezone, 'H'));

  // Calculate difference
  return targetHour - sourceHour;
}

// If going east (positive offset) AND crossing midnight, add a day
// If going west (negative offset) AND crossing midnight, subtract a day
export function computeDayShift(startTime: number, timezoneOffset: number): number {
  if (timezoneOffset === 0) return 0;
  if (timezoneOffset > 0) {
    return startTime + timezoneOffset >= 24 ? 1 : 0;
  }
  return startTime + timezoneOffset < 0 ? -1 : 0;
}

export function shiftColumns(timeline: Timeline, dayShift: number): string[] {
  if (timeline.type === 'days') {
    if (dayShift === 0) return timeline.days;
    const dayAbbreviations = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su'] as DayAbbreviation[];
    return timeline.days.map((day) => {
      const currentIndex = dayAbbreviations.indexOf(day);
      const newIndex = (currentIndex + dayShift + 7) % 7;
      return dayAbbreviations[newIndex];
    });
  }
  if (dayShift === 0) return timeline.dates;
  return timeline.dates.map((dateStr) => {
    const date = new Date(dateStr);
    date.setDate(date.getDate() + dayShift);
    return date.toISOString().split('T')[0];
  });
}

// Generate time slots between start and end time
export function generateTimeSlots(start: number, end: number): string[] {
  const slots = [];
  const hours = end > start ? end - start : end + 24 - start;
  for (let i = 0; i < hours; i++) {
    const hour = (start + i) % 24;
    for (let quarter = 0; quarter < 4; quarter++) {
      const minutes = quarter * 15;
      slots.push(`${hour}:${minutes.toString().padStart(2, '0')}`);
    }
  }
  return slots;
}

export function buildEventGrid(input: EventGridInput): EventGrid {
  const { startTime, endTime, timeline, eventTimeZone, viewerTimeZone, now } = input;
  const offsetHours = calculateTimezoneOffset(eventTimeZone, viewerTimeZone, now);
  const adjustedStartTime = (startTime + offsetHours + 24) % 24;
  const adjustedEndTime = (endTime + offsetHours + 24) % 24;
  const dayShift = computeDayShift(startTime, offsetHours);
  return {
    offsetHours,
    dayShift,
    columns: shiftColumns(timeline, dayShift),
    timeSlots: generateTimeSlots(adjustedStartTime, adjustedEndTime),
    endLabel: adjustedEndTime === 0 ? '24:00' : `${adjustedEndTime}:00`,
    isDaysTimeline: timeline.type === 'days'
  };
}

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

export function parseDayAsDate(dateString: string): Date {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day); // month is 0-indexed
}

export function formatColumnDate(dateString: string): string {
  return parseDayAsDate(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Tooltip text for one slot, e.g. "Jan 4 9:15 AM" or "Monday 9:15 AM". */
export function slotLabel(
  grid: EventGrid,
  dayIndex: number,
  timeIndex: number,
  dayNames: Record<string, string>
): string {
  const time = formatTime(grid.timeSlots[timeIndex]);
  const column = grid.columns[dayIndex];
  if (grid.isDaysTimeline) {
    return `${dayNames[column]} ${time}`;
  }
  return `${formatColumnDate(column)} ${time}`;
}
