// Bug 2: "boxes stay stuck in selecting mode": a drag that never ends keeps
// painting as the mouse moves with no button held.
import { beforeEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get, writable } from 'svelte/store';
import DayTimeRange from './DayTimeRange.svelte';
import DaySelector from './DaySelector.svelte';
import type { DayAbbreviation } from '$lib/constants';
import {
  cellPoint,
  column,
  dayPoint,
  layoutGrid,
  mouseDrag,
  mouseHover,
  touchDrag
} from '$lib/test/browserEvents';

const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const EMPTY = '00000000,00000000,00000000';

function grid() {
  const r = render(DayTimeRange, {
    users: [],
    recording: true,
    saveAvailability: () => {},
    cancel: () => {},
    startTime: 9,
    endTime: 11,
    activeUserId: null,
    timeline: { type: 'dates', dates: ['2027-01-04', '2027-01-05', '2027-01-06'] },
    timeZone: viewerTz
  });
  layoutGrid();
  const read = () =>
    (r.component as unknown as { getAvailabilityString(): string }).getAvailabilityString();
  return { ...r, read };
}

beforeEach(() => document.body.replaceChildren());

describe('DayTimeRange: a drag always ends', () => {
  it('right-click does not start a drag (the context menu swallows mouseup on macOS/Linux)', async () => {
    const { read } = grid();
    mouseDrag([cellPoint(0, 0)], { button: 2, release: false });
    window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    mouseHover(column(1, 0, 7));
    await tick();
    expect(read()).toBe(EMPTY);
  });

  it('window blur mid-drag (alt-tab, notification) ends the drag', async () => {
    const { read } = grid();
    mouseDrag(column(0, 0, 2), { release: false });
    window.dispatchEvent(new FocusEvent('blur'));
    // mouseup happened in another app; back here the mouse just moves
    mouseHover(column(2, 0, 7));
    await tick();
    expect(read()).toBe('11100000,00000000,00000000');
  });

  it('a mouse move with no button held ends the drag (mouseup lost outside the window)', async () => {
    const { read } = grid();
    mouseDrag(column(0, 0, 2), { release: false });
    mouseHover(column(2, 0, 7));
    await tick();
    expect(read()).toBe('11100000,00000000,00000000');
  });

  it('leaving recording mode mid-drag (Escape / Cancel) does not leave a drag armed for the next recording', async () => {
    const { read, rerender } = grid();
    mouseDrag(column(0, 0, 2), { release: false });
    await rerender({ recording: false });
    await rerender({ recording: true });
    layoutGrid();
    const before = read();
    mouseHover(column(2, 3, 7));
    await tick();
    expect(read()).toBe(before);
  });

  it('releasing outside the grid ends the drag', async () => {
    const { read } = grid();
    mouseDrag(column(0, 0, 2), { release: false });
    // release over <body> (outside any cell)
    const p = { x: 5000, y: 5000 };
    document.body.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: p.x,
        clientY: p.y,
        pointerType: 'mouse'
      })
    );
    document.body.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, clientX: p.x, clientY: p.y })
    );
    mouseHover(column(2, 0, 7));
    await tick();
    expect(read()).toBe('11100000,00000000,00000000');
  });

  it('touchcancel / pointercancel ends the drag', async () => {
    const { read } = grid();
    touchDrag(column(0, 0, 2), { cancel: true });
    mouseHover(column(2, 0, 7));
    await tick();
    expect(read().split(',')[2]).toBe('00000000');
  });
});

describe('DaySelector: a drag always ends', () => {
  function days() {
    const value = writable<DayAbbreviation[]>([]);
    const r = render(DaySelector, { value });
    layoutGrid();
    const shown = () =>
      [...document.querySelectorAll('[data-day]')]
        .filter((b) => b.className.includes('bg-peach-200'))
        .map((b) => b.getAttribute('data-day'));
    return { ...r, value, shown };
  }

  it('right-click does not start a drag', async () => {
    const { value, shown } = days();
    mouseDrag([dayPoint(0)], { button: 2, release: false });
    window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    mouseHover([dayPoint(1), dayPoint(2), dayPoint(3)]);
    await tick();
    expect(shown()).toEqual([]);
    expect(get(value)).toEqual([]);
  });

  it('window blur mid-drag commits what was shown and stops following the mouse', async () => {
    const { value, shown } = days();
    mouseDrag([dayPoint(0), dayPoint(1)], { release: false });
    window.dispatchEvent(new FocusEvent('blur'));
    mouseHover([dayPoint(4), dayPoint(5)]);
    await tick();
    expect(get(value)).toEqual(['Su', 'M']);
    expect(shown()).toEqual(['Su', 'M']);
  });
});
