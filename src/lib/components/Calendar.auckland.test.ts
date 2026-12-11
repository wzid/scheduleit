// Bug 3 (create page): "today" for disabling past dates must be today in the
// EVENT's time zone (picked in the form), not the browser's. Browser zone: Pacific/Auckland.
process.env.TZ = 'Pacific/Auckland';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderCalendarAt } from '$lib/test/calendarHarness';

afterEach(() => vi.useRealTimers());

describe('browser in Auckland at Sat Dec 12 4 PM (= Fri Dec 11 in Chicago)', () => {
  it('creating a Chicago event: Dec 11 is still today there', () => {
    const isDisabled = renderCalendarAt('America/Chicago');
    expect(isDisabled('2026-12-11')).toBe(false);
    expect(isDisabled('2026-12-10')).toBe(true);
  });
});
