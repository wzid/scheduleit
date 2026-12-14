import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyRangeDrag, applyRectDrag, beginRectDrag, type Grid } from './rectangle';

const gridArb = fc
  .tuple(fc.integer({ min: 1, max: 8 }), fc.integer({ min: 1, max: 24 }))
  .chain(([days, slots]) =>
    fc.array(fc.array(fc.boolean(), { minLength: slots, maxLength: slots }), {
      minLength: days,
      maxLength: days
    })
  );

const cellIn = (g: Grid) =>
  fc.tuple(fc.integer({ min: 0, max: g.length - 1 }), fc.integer({ min: 0, max: g[0].length - 1 }));

describe('rectangle drag', () => {
  it('starting on an unselected cell paints, on a selected cell erases', () => {
    const g = [[false, true]];
    expect(beginRectDrag(g, 0, 0).drag.action).toBe(true);
    expect(beginRectDrag(g, 0, 1).drag.action).toBe(false);
  });

  it('only cells inside the anchor/pointer rectangle change, and they all get the action', () => {
    fc.assert(
      fc.property(
        gridArb.chain((g) => fc.tuple(fc.constant(g), cellIn(g), cellIn(g))),
        ([g, [d0, t0], [d1, t1]]) => {
          const { drag } = beginRectDrag(g, d0, t0);
          const out = applyRectDrag(drag, d1, t1);
          for (let d = 0; d < g.length; d++) {
            for (let t = 0; t < g[0].length; t++) {
              const inside =
                d >= Math.min(d0, d1) &&
                d <= Math.max(d0, d1) &&
                t >= Math.min(t0, t1) &&
                t <= Math.max(t0, t1);
              expect(out[d][t]).toBe(inside ? drag.action : g[d][t]);
            }
          }
        }
      )
    );
  });

  it('only the final pointer position matters (path independence), and the input is not mutated', () => {
    fc.assert(
      fc.property(
        gridArb.chain((g) =>
          fc.tuple(fc.constant(g), cellIn(g), fc.array(cellIn(g), { minLength: 1 }))
        ),
        ([g, [d0, t0], path]) => {
          const before = JSON.stringify(g);
          const { drag } = beginRectDrag(g, d0, t0);
          let out = g;
          for (const [d, t] of path) out = applyRectDrag(drag, d, t);
          const [dl, tl] = path[path.length - 1];
          expect(out).toEqual(applyRectDrag(drag, dl, tl));
          expect(JSON.stringify(g)).toBe(before);
        }
      )
    );
  });

  it('1-D range drag matches the 2-D rectangle on a single row', () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.boolean(), { minLength: 1, maxLength: 7 })
          .chain((row) =>
            fc.tuple(
              fc.constant(row),
              fc.integer({ min: 0, max: row.length - 1 }),
              fc.integer({ min: 0, max: row.length - 1 })
            )
          ),
        ([row, a, b]) => {
          const { drag } = beginRectDrag([row], 0, a);
          expect(applyRangeDrag(row, a, b, drag.action)).toEqual(applyRectDrag(drag, 0, b)[0]);
        }
      )
    );
  });
});
