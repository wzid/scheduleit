// One pointer-events path for mouse, pen and touch drags.
//
// Why not mouse + touch handlers: Svelte 5 registers ontouchstart/ontouchmove as
// passive listeners, so preventDefault() there is ignored and the browser still
// sends compat mouse events (mousedown/mouseup/click) after every tap, toggling
// the cell a second time. Pointer events arrive once per input and pointerdown's
// preventDefault() suppresses the compat mouse events.
//
// Scrolling is controlled with CSS touch-action on the drag surface, not with
// preventDefault: touch-action: none for the 2-D grid, pan-y for the day row.

import { autoScrollStep, HOLD_MS } from './autoScroll';

export interface PointerDragTarget<C> {
  /**
   * The surface can be taller than the screen: scroll the page when the pointer is held near
   * the top/bottom edge, and ignore cells that belong to another surface.
   */
  tall?: boolean;
  /** Pixels at the top/bottom of the screen where something (a sticky bar) lies over the surface. */
  covered?(surface: Element): { top: number; bottom: number };
  /** Map an element under the pointer to a cell, or null if it isn't one. */
  hit(el: Element | null): C | null;
  start(cell: C): void;
  move(cell: C): void;
  /** commit=false reverts to the state before the drag began. */
  end(commit: boolean): void;
}

export interface PointerLike {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  buttons: number;
  clientX: number;
  clientY: number;
  target: EventTarget | null;
  currentTarget?: EventTarget | null;
  preventDefault(): void;
}

export function createPointerDrag<C>(
  target: PointerDragTarget<C>,
  elementFromPoint: (x: number, y: number) => Element | null = (x, y) =>
    document.elementFromPoint(x, y)
) {
  let pointerId: number | null = null;
  let last: C | null = null;
  let surface: Element | null = null; // the element the drag began on
  let startY = 0;
  let point = { x: 0, y: 0 };
  let frame = 0;
  let atEdgeSince: number | null = null;

  const finish = (commit: boolean) => {
    if (pointerId === null) return;
    pointerId = null;
    last = null;
    surface = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    atEdgeSince = null;
    target.end(commit);
  };

  /** The part of the screen where the surface can be seen. */
  const visible = () => {
    const covered = (surface && target.covered?.(surface)) ?? { top: 0, bottom: 0 };
    return { top: covered.top, bottom: window.innerHeight - covered.bottom };
  };

  const track = () => {
    // over a bar that lies on top of the surface, use the nearest slot that can be seen
    const { top, bottom } = visible();
    const y =
      point.y < top
        ? top + 1
        : point.y >= bottom && bottom < window.innerHeight
          ? bottom - 1
          : point.y;
    const el = elementFromPoint(point.x, y);
    // Phones stack the days in blocks of 3: drifting into the block below must not count.
    if (target.tall && surface && el && !surface.contains(el)) return;
    const cell = target.hit(el);
    if (cell === null || cell === last) return;
    last = cell;
    target.move(cell);
  };

  const scrollTick = () => {
    frame = 0;
    if (pointerId === null || !surface) return;
    const { top, bottom } = visible();
    const box = surface.getBoundingClientRect();
    const y = Math.max(top, Math.min(bottom - 1, point.y));
    const step = autoScrollStep(y - top, startY - top, bottom - top, {
      top: box.top - top,
      bottom: box.bottom - top
    });
    if (step === 0) {
      atEdgeSince = null;
      return; // the next move restarts it
    }
    atEdgeSince ??= performance.now();
    if (performance.now() - atEdgeSince >= HOLD_MS) {
      window.scrollBy({ top: step, behavior: 'instant' });
      track();
    }
    frame = requestAnimationFrame(scrollTick);
  };

  return {
    get active() {
      return pointerId !== null;
    },

    down(e: PointerLike): boolean {
      // a second finger / second pointer never starts or re-anchors a drag
      if (pointerId !== null || !e.isPrimary) return false;
      // only the main mouse button; right-click opens a context menu that swallows mouseup
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      const cell = target.hit(e.target as Element | null);
      if (cell === null) return false;
      e.preventDefault(); // no text selection, no compat mouse events
      pointerId = e.pointerId;
      last = cell;
      surface = e.currentTarget as Element | null;
      startY = e.clientY;
      point = { x: e.clientX, y: e.clientY };
      try {
        (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
      } catch {
        // pointer already released (synthetic events): window listeners still end the drag
      }
      target.start(cell);
      return true;
    },

    move(e: PointerLike) {
      if (e.pointerId !== pointerId) return;
      // A mouse button released where we could not see it (outside the window,
      // in a devtools pane, under a native dialog) shows up as buttons === 0.
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finish(true);
        return;
      }
      point = { x: e.clientX, y: e.clientY };
      track();
      if (target.tall && !frame) frame = requestAnimationFrame(scrollTick);
    },

    up(e: PointerLike) {
      if (e.pointerId === pointerId) finish(true);
    },

    /** The browser took the gesture (scroll, system gesture): undo the preview. */
    cancel(e: PointerLike) {
      if (e.pointerId === pointerId) finish(false);
    },

    /** Window lost focus, tab hidden, component stopped recording, ... */
    abort(commit = true) {
      finish(commit);
    }
  };
}
