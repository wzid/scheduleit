import { describe, expect, it } from 'vitest';
import { eventSchema, isAvailabilityFor } from './schemas';

const valid = {
  id: '',
  name: 'Team sync',
  dateType: 'dates',
  timeZone: 'America/Chicago',
  startTime: 9,
  endTime: 17,
  dates: ['2027-01-04'],
  days: []
};
const errorPaths = (patch: object) => {
  const r = eventSchema.safeParse({ ...valid, ...patch });
  return r.success ? [] : r.error.issues.map((i) => i.path[0]);
};

describe('eventSchema', () => {
  it('accepts normal events, aliases of time zones, and the full day', () => {
    expect(errorPaths({})).toEqual([]);
    expect(errorPaths({ timeZone: 'Asia/Calcutta' })).toEqual([]);
    expect(errorPaths({ timeZone: 'UTC' })).toEqual([]);
    expect(errorPaths({ startTime: 0, endTime: 24 })).toEqual([]);
    expect(errorPaths({ dateType: 'days', dates: [], days: ['M', 'Su'] })).toEqual([]);
  });

  it('rejects hours like the 25 and 250 found in the database', () => {
    expect(errorPaths({ endTime: 25 })).toEqual(['endTime']);
    expect(errorPaths({ endTime: 250 })).toEqual(['endTime']);
    expect(errorPaths({ startTime: 24 })).toContain('startTime');
    expect(errorPaths({ startTime: 17, endTime: 9 })).toEqual(['endTime']);
  });

  it('rejects a time zone or date that would crash the event page', () => {
    expect(errorPaths({ timeZone: 'Not/AZone' })).toEqual(['timeZone']);
    expect(errorPaths({ timeZone: '' })).toEqual(['timeZone']);
    expect(errorPaths({ dates: ['2027-02-30'] })).toEqual(['dates']);
    expect(errorPaths({ dates: ['tomorrow'] })).toEqual(['dates']);
  });

  it('reports a missing selection on the field the page shows it for', () => {
    expect(errorPaths({ dates: [] })).toEqual(['dates']);
    expect(errorPaths({ dateType: 'days', dates: [] })).toEqual(['days']);
  });
});

describe('isAvailabilityFor', () => {
  const event = {
    dateType: 'dates',
    dates: ['a', 'b'],
    days: [],
    startTime: 9,
    endTime: 10
  } as const;
  const of = (o: object) => ({ ...event, dates: ['a', 'b'], days: [], ...o });

  it('needs one 0/1 digit per slot for every day', () => {
    expect(isAvailabilityFor(of({}), '0101,1111')).toBe(true);
    for (const bad of ['0101', '0101,111', '0101,1111,0000', '0101,111x', '', 5, null]) {
      expect(isAvailabilityFor(of({}), bad)).toBe(false);
    }
  });

  it('still accepts saves for existing events with odd hours', () => {
    expect(isAvailabilityFor(of({ dates: ['a'], startTime: 22, endTime: 2 }), '0'.repeat(16))).toBe(
      true
    );
    expect(isAvailabilityFor(of({ dates: ['a'], startTime: 9, endTime: 25 }), '0'.repeat(64))).toBe(
      true
    );
  });
});
