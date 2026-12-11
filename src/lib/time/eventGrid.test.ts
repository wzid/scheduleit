// Baseline behaviour of the extracted grid math in the easy case: viewer and
// event share a time zone, or differ by a whole number of hours with no DST.
import { describe, expect, it } from 'vitest';
import { buildEventGrid, formatTime, generateTimeSlots } from './eventGrid';

describe('generateTimeSlots', () => {
  it('produces 4 slots per hour', () => {
    expect(generateTimeSlots(9, 11)).toEqual([
      '9:00',
      '9:15',
      '9:30',
      '9:45',
      '10:00',
      '10:15',
      '10:30',
      '10:45'
    ]);
  });
  it('wraps past midnight', () => {
    expect(generateTimeSlots(23, 1)).toEqual([
      '23:00',
      '23:15',
      '23:30',
      '23:45',
      '0:00',
      '0:15',
      '0:30',
      '0:45'
    ]);
  });
  it('a full day (0-24) has 96 slots', () => {
    expect(generateTimeSlots(0, 0)).toHaveLength(96);
  });
});

describe('formatTime', () => {
  it.each([
    ['0:00', '12:00 AM'],
    ['9:15', '9:15 AM'],
    ['12:30', '12:30 PM'],
    ['23:45', '11:45 PM'],
    ['24:00', '11:59 PM']
  ])('%s -> %s', (input, out) => expect(formatTime(input)).toBe(out));
});

describe('buildEventGrid, same time zone', () => {
  it('is the identity', () => {
    const grid = buildEventGrid({
      startTime: 9,
      endTime: 17,
      timeline: { type: 'dates', dates: ['2027-01-04', '2027-01-05'] },
      eventTimeZone: 'America/Chicago',
      viewerTimeZone: 'America/Chicago'
    });
    expect(grid.columns).toEqual(['2027-01-04', '2027-01-05']);
    expect(grid.timeSlots[0]).toBe('9:00');
    expect(grid.timeSlots).toHaveLength(32);
    expect(grid.endLabel).toBe('17:00');
  });
});
