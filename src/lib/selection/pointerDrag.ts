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

export interface PointerDragTarget<C> {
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

  const finish = (commit: boolean) => {
    if (pointerId === null) return;
    pointerId = null;
    last = null;
    target.end(commit);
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
      const cell = target.hit(elementFromPoint(e.clientX, e.clientY));
      if (cell === null || cell === last) return;
      last = cell;
      target.move(cell);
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
