// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyboardClosed } from './keyboard';

let viewport: EventTarget & { height: number; scale: number };
const resizeTo = (height: number) => {
  viewport.height = height;
  viewport.dispatchEvent(new Event('resize'));
};

beforeEach(() => {
  vi.useFakeTimers();
  viewport = Object.assign(new EventTarget(), { height: 714, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('innerHeight', 714);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('keyboardClosed', () => {
  it('does not wait when there is no keyboard, also when zoomed in', async () => {
    expect(await keyboardClosed()).toBe(true);
    Object.assign(viewport, { height: 357, scale: 2 });
    expect(await keyboardClosed()).toBe(true);
  });

  it('waits for the keyboard to close', async () => {
    viewport.height = 384; // measured in iOS Safari
    const done = vi.fn();
    const waiting = keyboardClosed().then(done);
    await vi.advanceTimersByTimeAsync(300);
    resizeTo(500); // still moving
    await vi.advanceTimersByTimeAsync(0);
    expect(done).not.toHaveBeenCalled();
    resizeTo(714);
    await waiting;
    expect(done).toHaveBeenCalledWith(true);
  });

  it('gives up on a keyboard that stays open', async () => {
    viewport.height = 384;
    const waiting = keyboardClosed(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await waiting).toBe(false);
  });
});
