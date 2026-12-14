import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createPointerDrag, type PointerLike } from './pointerDrag';

// Elements are faked as { cell } objects; hit() reads that property.
const el = (cell: number | null) =>
  ({ closest: () => (cell === null ? null : { cell }) }) as unknown as Element;

function setup() {
  const log: string[] = [];
  const under = { cell: 0 as number | null };
  const drag = createPointerDrag<number>(
    {
      hit: (e) => (e as unknown as { closest(): { cell: number } | null })?.closest()?.cell ?? null,
      start: (c) => log.push(`start ${c}`),
      move: (c) => log.push(`move ${c}`),
      end: (commit) => log.push(commit ? 'commit' : 'revert')
    },
    () => el(under.cell)
  );
  return { drag, log, under };
}

const ev = (over: Partial<PointerLike> = {}): PointerLike => ({
  pointerId: 1,
  pointerType: 'touch',
  isPrimary: true,
  button: 0,
  buttons: 1,
  clientX: 0,
  clientY: 0,
  target: el(0),
  currentTarget: null,
  preventDefault: vi.fn(),
  ...over
});

describe('createPointerDrag', () => {
  it('down / move / up commits once', () => {
    const { drag, log, under } = setup();
    const down = ev();
    drag.down(down);
    expect(down.preventDefault).toHaveBeenCalled();
    under.cell = 3;
    drag.move(ev());
    drag.move(ev()); // same cell: no duplicate move
    drag.up(ev());
    drag.up(ev()); // second up is ignored
    expect(log).toEqual(['start 0', 'move 3', 'commit']);
  });

  it('pointercancel reverts', () => {
    const { drag, log } = setup();
    drag.down(ev());
    drag.cancel(ev());
    expect(log).toEqual(['start 0', 'revert']);
  });

  it('ignores non-primary pointers and other pointer ids while a drag is active', () => {
    const { drag, log, under } = setup();
    drag.down(ev());
    expect(drag.down(ev({ pointerId: 2, isPrimary: false, target: el(5) }))).toBe(false);
    under.cell = 5;
    drag.move(ev({ pointerId: 2 }));
    drag.up(ev({ pointerId: 2 }));
    expect(drag.active).toBe(true);
    drag.up(ev());
    expect(log).toEqual(['start 0', 'commit']);
  });

  it('ignores right / middle mouse buttons', () => {
    const { drag, log } = setup();
    expect(drag.down(ev({ pointerType: 'mouse', button: 2, buttons: 2 }))).toBe(false);
    expect(drag.down(ev({ pointerType: 'mouse', button: 1, buttons: 4 }))).toBe(false);
    expect(log).toEqual([]);
  });

  it('a mouse move with no button pressed ends the drag (release happened out of sight)', () => {
    const { drag, log, under } = setup();
    drag.down(ev({ pointerType: 'mouse' }));
    under.cell = 4;
    drag.move(ev({ pointerType: 'mouse', buttons: 0 }));
    expect(log).toEqual(['start 0', 'commit']);
    expect(drag.active).toBe(false);
  });

  it('down outside a cell does nothing', () => {
    const { drag, log } = setup();
    expect(drag.down(ev({ target: el(null) }))).toBe(false);
    expect(log).toEqual([]);
  });

  it('property: any event sequence yields at most one end per start and never leaves a drag armed after up/cancel/abort', () => {
    const action = fc.oneof(
      fc.record({
        k: fc.constant('down' as const),
        id: fc.integer({ min: 1, max: 3 }),
        primary: fc.boolean(),
        cell: fc.option(fc.nat(5))
      }),
      fc.record({
        k: fc.constant('move' as const),
        id: fc.integer({ min: 1, max: 3 }),
        cell: fc.option(fc.nat(5))
      }),
      fc.record({
        k: fc.constantFrom('up' as const, 'cancel' as const),
        id: fc.integer({ min: 1, max: 3 })
      }),
      fc.record({ k: fc.constant('abort' as const) })
    );
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        const { drag, log, under } = setup();
        for (const a of actions) {
          if (a.k === 'down')
            drag.down(ev({ pointerId: a.id, isPrimary: a.primary, target: el(a.cell) }));
          if (a.k === 'move') {
            under.cell = a.cell;
            drag.move(ev({ pointerId: a.id }));
          }
          if (a.k === 'up') drag.up(ev({ pointerId: a.id }));
          if (a.k === 'cancel') drag.cancel(ev({ pointerId: a.id }));
          if (a.k === 'abort') drag.abort();
        }
        drag.abort();
        const starts = log.filter((l) => l.startsWith('start')).length;
        const ends = log.filter((l) => l === 'commit' || l === 'revert').length;
        expect(ends).toBe(starts);
        expect(drag.active).toBe(false);
        // every move happens inside a start..end bracket
        let open = false;
        for (const l of log) {
          if (l.startsWith('start')) {
            expect(open).toBe(false);
            open = true;
          } else if (l.startsWith('move')) expect(open).toBe(true);
          else {
            expect(open).toBe(true);
            open = false;
          }
        }
      })
    );
  });
});
