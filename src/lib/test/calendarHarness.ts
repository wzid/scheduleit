import { vi } from 'vitest';
import { render } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import type { CalendarValue } from '@melt-ui/svelte';
import Calendar from '$lib/components/Calendar.svelte';

// 2026-12-12T03:00Z = Fri Dec 11 9:00 PM in Chicago = Sat Dec 12 4:00 PM in Auckland
export const NOW = new Date('2026-12-12T03:00:00Z');

/**
 * NOTE: @internationalized/date caches the process time zone on first use, so
 * each test FILE must use a single viewer zone (Vitest isolates modules per file).
 */
export function renderCalendarAt(eventTz: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  render(Calendar, { value: writable<CalendarValue<true>>([]), timeZone: eventTz });
  return (iso: string) => {
    const cellEl = document.querySelector(`[data-value="${iso}"]`);
    if (!cellEl) throw new Error('no cell ' + iso);
    return cellEl.hasAttribute('data-disabled');
  };
}
