// Bug 3 (create page): "today" for disabling past dates must be today in the
// EVENT's time zone (the one picked in the form), not the browser's.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import type { CalendarValue } from '@melt-ui/svelte';
import Calendar from './Calendar.svelte';

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = ORIGINAL_TZ;
  document.body.replaceChildren();
});

// 2026-12-12T03:00Z = Fri Dec 11 9:00 PM in Chicago = Sat Dec 12 4:00 PM in Auckland
const NOW = new Date('2026-12-12T03:00:00Z');

function renderAt(viewerTz: string, eventTz: string) {
  process.env.TZ = viewerTz;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  render(Calendar, { value: writable<CalendarValue<true>>([]), timeZone: eventTz });
  const isDisabled = (iso: string) => {
    const cellEl = document.querySelector(`[data-value="${iso}"]`);
    if (!cellEl) throw new Error('no cell ' + iso);
    return cellEl.hasAttribute('data-disabled');
  };
  return { isDisabled };
}

describe('Calendar disables past dates in the event time zone', () => {
  it('Chicago browser creating an Auckland event: Dec 11 is already over in Auckland', () => {
    const { isDisabled } = renderAt('America/Chicago', 'Pacific/Auckland');
    expect(isDisabled('2026-12-11')).toBe(true);
    expect(isDisabled('2026-12-12')).toBe(false);
  });

  it('Auckland browser creating a Chicago event: Dec 11 is still today in Chicago', () => {
    const { isDisabled } = renderAt('Pacific/Auckland', 'America/Chicago');
    expect(isDisabled('2026-12-11')).toBe(false);
    expect(isDisabled('2026-12-10')).toBe(true);
  });

  it('same zone: yesterday disabled, today enabled', () => {
    const { isDisabled } = renderAt('America/Chicago', 'America/Chicago');
    expect(isDisabled('2026-12-10')).toBe(true);
    expect(isDisabled('2026-12-11')).toBe(false);
  });
});
