// Found by the random cases in eventGrid.tz.test.ts, once in many thousands.
import { describe, expect, it } from 'vitest';
import { oracleSlot } from '$lib/test/temporalOracle';
import { eventSlotInstant } from './eventGrid';

describe('the days around a clock change, in zones far from UTC', () => {
  it.each([
    ['Pacific/Chatham', '2028-04-01', '2028-04-02', '2028-04-03'], // +13:45 to +12:45
    ['Pacific/Chatham', '2028-09-23', '2028-09-24', '2028-09-25'],
    ['Pacific/Auckland', '2028-04-01', '2028-04-02', '2028-04-03'], // +13 to +12
    ['Pacific/Auckland', '2028-09-23', '2028-09-24', '2028-09-25'],
    ['America/Adak', '2028-03-11', '2028-03-12', '2028-03-13'], // -10 to -9
    ['America/Adak', '2028-11-04', '2028-11-05', '2028-11-06']
  ])('%s %s', (zone, ...dates) => {
    for (const date of dates) {
      for (let slot = 0; slot < 96; slot++) {
        const want = oracleSlot(date, 0, slot, zone, zone);
        if (!want) continue; // this time does not exist that day, or exists twice
        const got = eventSlotInstant(date, 0, slot, zone);
        expect(got.toISOString(), `${date} slot ${slot}`).toBe(
          new Date(want.epochMs).toISOString()
        );
      }
    }
  });

  it('a time that exists twice is the first of the two', () => {
    // clocks go back from 3:00 to 2:00
    const got = eventSlotInstant('2028-04-02', 2, 0, 'Pacific/Auckland');
    expect(got.toISOString()).toBe('2028-04-01T13:00:00.000Z');
  });
});
