// Bug 3 (create page): "today" for disabling past dates must be today in the
// EVENT's time zone (picked in the form), not the browser's. Browser zone: America/Chicago.
process.env.TZ = 'America/Chicago';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderCalendarAt } from '$lib/test/calendarHarness';

afterEach(() => vi.useRealTimers());

describe('browser in Chicago at Fri Dec 11 9 PM (= Sat Dec 12 in Auckland)', () => {
  it('creating an Auckland event: Dec 11 is already over there', () => {
    const isDisabled = renderCalendarAt('Pacific/Auckland');
    expect(isDisabled('2026-12-11')).toBe(true);
    expect(isDisabled('2026-12-12')).toBe(false);
  });

  it('creating a Chicago event: yesterday disabled, today enabled', () => {
    const isDisabled = renderCalendarAt('America/Chicago');
    expect(isDisabled('2026-12-10')).toBe(true);
    expect(isDisabled('2026-12-11')).toBe(false);
  });
});
