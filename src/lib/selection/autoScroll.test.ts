import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { autoScrollStep, EDGE, MAX_STEP } from './autoScroll';

const tall = { top: -500, bottom: 2000 };

describe('autoScrollStep', () => {
  it('scrolls towards the edge the pointer was dragged to', () => {
    expect(autoScrollStep(795, 400, 800, tall)).toBeGreaterThan(0);
    expect(autoScrollStep(5, 400, 800, tall)).toBeLessThan(0);
    expect(autoScrollStep(400, 300, 800, tall)).toBe(0);
  });

  it('does not scroll on a tap that happens to land near an edge', () => {
    expect(autoScrollStep(795, 795, 800, tall)).toBe(0);
    expect(autoScrollStep(5, 5, 800, tall)).toBe(0);
  });

  it('stops where the grid ends', () => {
    expect(autoScrollStep(795, 400, 800, { top: 0, bottom: 790 })).toBe(0);
    expect(autoScrollStep(5, 400, 800, { top: 10, bottom: 790 })).toBe(0);
  });

  it('never moves further than one slot per frame, even outside the window', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -2000, max: 4000 }),
        fc.integer({ min: 0, max: 800 }),
        (y, s) => {
          const step = autoScrollStep(y, s, 800, { top: -9999, bottom: 9999 });
          expect(Math.abs(step)).toBeLessThanOrEqual(MAX_STEP);
          if (y > EDGE && y < 800 - EDGE) expect(step).toBe(0);
        }
      )
    );
  });
});
