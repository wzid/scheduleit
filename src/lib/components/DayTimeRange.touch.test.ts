// Bug 1: selecting availability on phones.
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import DayTimeRange from './DayTimeRange.svelte';
import {
  cellPoint,
  column,
  layoutGrid,
  touchDrag,
  touchTap,
  twoFingerDrag
} from '$lib/test/browserEvents';

const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

function setup() {
  const r = render(DayTimeRange, {
    users: [],
    recording: true,
    saveAvailability: () => {},
    cancel: () => {},
    startTime: 9,
    endTime: 11, // 8 slots
    activeUserId: null,
    timeline: { type: 'dates', dates: ['2027-01-04', '2027-01-05', '2027-01-06'] },
    timeZone: viewerTz // same zone: no time zone shifting in these tests
  });
  layoutGrid();
  const grid = () =>
    (r.component as unknown as { getAvailabilityString(): string }).getAvailabilityString();
  return { ...r, grid };
}

describe('DayTimeRange touch input', () => {
  beforeEach(() => document.body.replaceChildren());

  it('a tap selects exactly the tapped slot (compat mouse events must not toggle it back)', async () => {
    const { grid } = setup();
    touchTap(cellPoint(1, 2));
    await tick();
    expect(grid()).toBe('00000000,00100000,00000000');
  });

  it('tapping a selected slot clears it', async () => {
    const { grid } = setup();
    touchDrag(column(1, 0, 3));
    await tick();
    expect(grid()).toBe('00000000,11110000,00000000');
    touchTap(cellPoint(1, 2));
    await tick();
    expect(grid()).toBe('00000000,11010000,00000000');
  });

  it('dragging a finger down a column selects the whole range', async () => {
    const { grid } = setup();
    touchDrag(column(0, 1, 5));
    await tick();
    expect(grid()).toBe('01111100,00000000,00000000');
  });

  it('dragging diagonally selects the rectangle', async () => {
    const { grid } = setup();
    touchDrag([cellPoint(0, 1), cellPoint(1, 2), cellPoint(2, 3)]);
    await tick();
    expect(grid()).toBe('01110000,01110000,01110000');
  });

  it('dragging from a selected slot deselects the range', async () => {
    const { grid } = setup();
    touchDrag(column(0, 0, 7));
    await tick();
    touchDrag(column(0, 2, 4));
    await tick();
    expect(grid()).toBe('11000111,00000000,00000000');
  });

  it('a second finger does not move the drag anchor or start a new drag', async () => {
    const { grid } = setup();
    // finger 1 drags day 0 from slot 1 to 3; finger 2 rests on day 2 slot 6
    twoFingerDrag(column(0, 1, 3), cellPoint(2, 6));
    await tick();
    expect(grid()).toBe('01110000,00000000,00000000');
  });
});
