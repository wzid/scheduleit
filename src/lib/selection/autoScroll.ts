/** Distance from the top/bottom of the screen at which a drag starts scrolling the page. */
export const EDGE = 48;
/** Fastest scroll per frame. Must stay below the height of a slot (10px) so none is jumped over. */
export const MAX_STEP = 9;

/** How long the pointer must stay at the edge first, so a drag that just ends there does not scroll. */
export const HOLD_MS = 350;

/**
 * Pixels to scroll this frame while a pointer is held at `y` during a drag that began at `startY`.
 * 0 unless the pointer moved towards that edge and the surface continues beyond the pointer.
 */
export function autoScrollStep(
  y: number,
  startY: number,
  viewportHeight: number,
  surface: { top: number; bottom: number }
): number {
  const speed = (depth: number) => Math.min(MAX_STEP, Math.ceil((depth / EDGE) * MAX_STEP));
  const below = y - (viewportHeight - EDGE);
  if (below > 0 && y - startY > 8 && surface.bottom > y) return speed(below);
  const above = EDGE - y;
  if (above > 0 && startY - y > 8 && surface.top < y) return -speed(above);
  return 0;
}
