import { describe, expect, it } from 'vitest';
import { findTimeZones, formatOffset, listTimeZones, timeZoneLabel } from './zones';

const WINTER = new Date('2027-01-15T12:00:00Z');
const SUMMER = new Date('2027-07-15T12:00:00Z');
const IDS = [
  'Pacific/Auckland',
  'Asia/Calcutta',
  'America/Chicago',
  'Africa/Abidjan',
  'America/Indiana/Knox',
  'America/New_York',
  'Pacific/Pago_Pago',
  'America/St_Johns',
  'America/Phoenix'
];
const zones = listTimeZones(IDS, WINTER);
const find = (typed: string) => findTimeZones(zones, typed).map((z) => z.city);

describe('time zones', () => {
  it('are listed from west to east, then by city', () => {
    expect(zones.map((z) => `${z.offsetLabel} ${z.city}`)).toEqual([
      'UTC−11 Pago Pago',
      'UTC−7 Phoenix',
      'UTC−6 Chicago',
      'UTC−6 Knox, Indiana',
      'UTC−5 New York',
      'UTC−3:30 St Johns',
      'UTC Abidjan',
      'UTC+5:30 Kolkata',
      'UTC+13 Auckland'
    ]);
  });

  it('use the offset in force on the given day', () => {
    expect(timeZoneLabel('America/Chicago', WINTER)).toBe('Chicago (UTC−6)');
    expect(timeZoneLabel('America/Chicago', SUMMER)).toBe('Chicago (UTC−5)');
    expect(timeZoneLabel('UTC')).toBe('UTC');
    expect(formatOffset(-210)).toBe('UTC−3:30');
  });

  it('are found by city, old name, region, common name, abbreviation or offset', () => {
    expect(find('new york')).toEqual(['New York']);
    expect(find('New_York')).toEqual(['New York']);
    expect(find('America/Chicago')).toEqual(['Chicago']);
    expect(find('kolkata')).toEqual(['Kolkata']);
    expect(find('calcutta')).toEqual(['Kolkata']);
    expect(find('central time')).toEqual(['Chicago', 'Knox, Indiana']);
    expect(find('cst')).toEqual(['Chicago', 'Knox, Indiana']);
    expect(find('utc-6')).toEqual(['Chicago', 'Knox, Indiana']);
    expect(find('GMT +5:30')).toEqual(['Kolkata']);
    expect(find('UTC−3')).toEqual(['St Johns']);
    expect(find('nowhere')).toEqual([]);
    expect(find('')).toHaveLength(IDS.length);
  });
});
