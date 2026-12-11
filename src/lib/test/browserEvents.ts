// Replays the event sequences real browsers send, in the order Chromium sends
// them (recorded with /debug/touch on a Pixel profile via CDP touch input):
//
//   tap : pointerdown, touchstart, pointerup, touchend,
//         mouseover, mousemove, mousedown, mouseup, click   <- "compat" mouse events
//   drag: pointerdown, touchstart, (pointermove, touchmove)*, pointerup, touchend
//
// jsdom has no layout, so `layoutGrid` gives every cell a fake position and
// stubs document.elementFromPoint to match.

type Pt = { x: number; y: number };

const CELL_W = 100;
const CELL_H = 10;

export const cellPoint = (day: number, time: number): Pt => ({
  x: day * CELL_W + CELL_W / 2,
  y: time * CELL_H + CELL_H / 2
});
export const dayPoint = (index: number): Pt => ({ x: index * CELL_W + CELL_W / 2, y: 5 });

/** Stub elementFromPoint: grid cells by data-day-index/data-time-index, day buttons by order. */
export function layoutGrid() {
  document.elementFromPoint = (x: number, y: number) => {
    const day = Math.floor(x / CELL_W);
    const time = Math.floor(y / CELL_H);
    return (
      document.querySelector(`[data-day-index="${day}"][data-time-index="${time}"]`) ??
      (y < CELL_H ? document.querySelectorAll('[data-day]')[day] : null) ??
      document.body
    );
  };
}

function pointer(target: EventTarget, type: string, p: Pt, opts: Partial<PointerEventInit> = {}) {
  const ev = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: p.x,
    clientY: p.y,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    button: type === 'pointermove' ? -1 : 0,
    buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
    ...opts
  });
  target.dispatchEvent(ev);
  return ev;
}

function touch(target: EventTarget, type: string, live: Pt[], changed: Pt) {
  const ev = new Event(type, { bubbles: true, cancelable: true, composed: true });
  const mk = (p: Pt, i: number) => ({ identifier: i, clientX: p.x, clientY: p.y, target });
  Object.defineProperty(ev, 'touches', { value: live.map(mk) });
  Object.defineProperty(ev, 'targetTouches', { value: live.map(mk) });
  Object.defineProperty(ev, 'changedTouches', { value: [mk(changed, 0)] });
  target.dispatchEvent(ev);
  return ev;
}

function mouse(target: EventTarget, type: string, p: Pt, opts: MouseEventInit = {}) {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: p.x,
    clientY: p.y,
    button: 0,
    buttons: type === 'mousedown' ? 1 : 0,
    ...opts
  });
  target.dispatchEvent(ev);
  return ev;
}

const at = (p: Pt) => document.elementFromPoint(p.x, p.y)!;

/** A finger tap, including the compat mouse events browsers send unless touchstart/end was prevented. */
export function touchTap(p: Pt) {
  const target = at(p);
  const down = pointer(target, 'pointerdown', p);
  const ts = touch(target, 'touchstart', [p], p);
  pointer(target, 'pointerup', p);
  const te = touch(target, 'touchend', [], p);
  // Browsers suppress compat mouse events if pointerdown/touchstart/touchend was prevented.
  if (down.defaultPrevented || ts.defaultPrevented || te.defaultPrevented) return;
  const mt = at(p);
  mouse(mt, 'mouseover', p);
  mouse(mt, 'mousemove', p);
  mouse(mt, 'mousedown', p);
  mouse(mt, 'mouseup', p);
  mouse(mt, 'click', p, { detail: 1 });
}

/** A finger drag. Touch/pointer events stay targeted at the start element (implicit capture). */
export function touchDrag(path: Pt[], { cancel = false } = {}) {
  const [first] = path;
  const last = path[path.length - 1];
  const target = at(first);
  pointer(target, 'pointerdown', first);
  touch(target, 'touchstart', [first], first);
  for (const p of path.slice(1)) {
    pointer(target, 'pointermove', p);
    touch(target, 'touchmove', [p], p);
  }
  if (cancel) {
    pointer(target, 'pointercancel', last);
    touch(target, 'touchcancel', [], last);
  } else {
    pointer(target, 'pointerup', last);
    touch(target, 'touchend', [], last);
  }
}

/** Finger 1 starts a drag, finger 2 lands elsewhere, finger 1 keeps moving, both lift. */
export function twoFingerDrag(f1: Pt[], f2: Pt) {
  const t1 = at(f1[0]);
  const t2 = at(f2);
  pointer(t1, 'pointerdown', f1[0]);
  touch(t1, 'touchstart', [f1[0]], f1[0]);
  pointer(t2, 'pointerdown', f2, { pointerId: 2, isPrimary: false });
  touch(t2, 'touchstart', [f1[0], f2], f2);
  for (const p of f1.slice(1)) {
    pointer(t1, 'pointermove', p);
    // touches[0] is finger 1 here; order of `touches` is not guaranteed by browsers
    touch(t1, 'touchmove', [p, f2], p);
  }
  const last = f1[f1.length - 1];
  pointer(t2, 'pointerup', f2, { pointerId: 2, isPrimary: false });
  touch(t2, 'touchend', [last], f2);
  pointer(t1, 'pointerup', last);
  touch(t1, 'touchend', [], last);
}

/** Mouse drag: real browsers send pointer events then the matching mouse events. */
export function mouseDrag(path: Pt[], opts: { button?: number; release?: boolean } = {}) {
  const { button = 0, release = true } = opts;
  const buttons = button === 2 ? 2 : 1;
  const [first] = path;
  const target = at(first);
  pointer(target, 'pointerdown', first, { pointerType: 'mouse', button, buttons });
  mouse(target, 'mousedown', first, { button, buttons });
  for (const p of path.slice(1)) {
    const over = at(p);
    pointer(over, 'pointerover', p, { pointerType: 'mouse', buttons });
    pointer(over, 'pointermove', p, { pointerType: 'mouse', buttons });
    mouse(over, 'mouseover', p, { buttons });
    mouse(over, 'mousemove', p, { buttons });
  }
  if (release) {
    const last = path[path.length - 1];
    const up = at(last);
    pointer(up, 'pointerup', last, { pointerType: 'mouse', button });
    mouse(up, 'mouseup', last, { button });
  }
}

/** Mouse moving with no button pressed (hover). */
export function mouseHover(path: Pt[]) {
  for (const p of path) {
    const over = at(p);
    pointer(over, 'pointerover', p, { pointerType: 'mouse', buttons: 0 });
    pointer(over, 'pointermove', p, { pointerType: 'mouse', buttons: 0 });
    mouse(over, 'mouseover', p, { buttons: 0 });
    mouse(over, 'mousemove', p, { buttons: 0 });
  }
}

export const column = (day: number, from: number, to: number): Pt[] => {
  const out: Pt[] = [];
  const step = from <= to ? 1 : -1;
  for (let t = from; t !== to + step; t += step) out.push(cellPoint(day, t));
  return out;
};
