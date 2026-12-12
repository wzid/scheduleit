import { z } from 'zod';
import { DAY_ABBREVIATIONS, type DayAbbreviation } from '$lib/constants';
import { windowHours } from '$lib/time/eventGrid';

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone !== '';
  } catch {
    return false;
  }
}

/** YYYY-MM-DD naming a day that exists (not 2027-02-30). */
export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const t = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(date);
}

export const eventSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]*$/, 'Only letters, numbers, dashes, and underscores!')
      .max(30, 'Use 30 characters or fewer.'),
    name: z.string().trim().min(1, 'Please enter an event name.'),
    dateType: z.enum(['dates', 'days']),
    timeZone: z.string().refine((tz) => tz === '' || isTimeZone(tz), 'Unknown time zone.'),
    startTime: z.number().int().min(0).max(23),
    endTime: z.number().int().min(1).max(24),
    dates: z
      .array(z.string().refine(isCalendarDate, 'Invalid date.'))
      .max(20, 'You can only select up to 20 dates.'),
    days: z.array(z.enum(DAY_ABBREVIATIONS as [DayAbbreviation])).max(7)
  })
  .refine((data) => data.timeZone !== '', {
    path: ['timeZone'],
    message: 'Please select a time zone.'
  })
  .refine((data) => data.endTime > data.startTime, {
    path: ['endTime'],
    message: 'The end time must be after the start time.'
  })
  .refine((data) => data.dateType === 'days' || data.dates.length > 0, {
    path: ['dates'],
    message: 'Please select at least one date.'
  })
  .refine((data) => data.dateType === 'dates' || data.days.length > 0, {
    path: ['days'],
    message: 'Please select at least one day.'
  });

/** Someone answering an event. */
export const personSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(15, 'Use 15 characters or fewer.'),
  password: z.string().trim()
});

/** Availability is one run of 0/1 per event day, one digit per 15 minutes, joined by commas. */
export function isAvailabilityFor(
  event: {
    dateType: 'dates' | 'days';
    dates: string[] | null;
    days: string[] | null;
    startTime: number;
    endTime: number;
  },
  availability: unknown
): availability is string {
  if (typeof availability !== 'string') return false;
  const days = (event.dateType === 'dates' ? event.dates : event.days)?.length ?? 0;
  const slots = windowHours(event.startTime, event.endTime) * 4;
  const columns = availability.split(',');
  return columns.length === days && columns.every((c) => c.length === slots && /^[01]*$/.test(c));
}
