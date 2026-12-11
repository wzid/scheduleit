// Bug 1: the day-of-week boxes on the create-event page.
import { describe, expect, it, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get, writable } from 'svelte/store';
import DaySelector from './DaySelector.svelte';
import type { DayAbbreviation } from '$lib/constants';
import { dayPoint, layoutGrid, mouseDrag, touchDrag, touchTap } from '$lib/test/browserEvents';

// DAY_ABBREVIATIONS order: Su M T W Th F Sa
function setup(initial: DayAbbreviation[] = []) {
  const value = writable<DayAbbreviation[]>(initial);
  render(DaySelector, { value });
  layoutGrid();
  return value;
}

describe('DaySelector', () => {
  beforeEach(() => document.body.replaceChildren());

  it('a finger drag from Su to W selects Su, M, T, W', async () => {
    const value = setup();
    touchDrag([dayPoint(0), dayPoint(1), dayPoint(2), dayPoint(3)]);
    await tick();
    expect(get(value)).toEqual(['Su', 'M', 'T', 'W']);
  });

  it('a finger drag starting on a selected day deselects the range', async () => {
    const value = setup(['Su', 'M', 'T', 'W', 'Th']);
    touchDrag([dayPoint(1), dayPoint(2), dayPoint(3)]);
    await tick();
    expect(get(value)).toEqual(['Su', 'Th']);
  });

  it('a tap toggles exactly one day', async () => {
    const value = setup();
    touchTap(dayPoint(4));
    await tick();
    expect(get(value)).toEqual(['Th']);
    touchTap(dayPoint(4));
    await tick();
    expect(get(value)).toEqual([]);
  });

  it('a mouse drag selects the range', async () => {
    const value = setup();
    mouseDrag([dayPoint(2), dayPoint(3), dayPoint(4)]);
    await tick();
    expect(get(value)).toEqual(['T', 'W', 'Th']);
  });

  it('the mouse still works after a touch (hybrid laptop/tablet)', async () => {
    const value = setup();
    touchTap(dayPoint(0));
    await tick();
    mouseDrag([dayPoint(2), dayPoint(3)]);
    await tick();
    expect(get(value)).toEqual(['Su', 'T', 'W']);
  });
});
