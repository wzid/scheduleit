// Pure drag-to-select logic shared by the availability grid and day selector.

export type Grid = boolean[][];

export interface RectDrag {
  anchorDay: number;
  anchorTime: number;
  /** true = painting "available", false = erasing. */
  action: boolean;
  /** Grid as it was when the drag began; every move re-applies from this. */
  snapshot: Grid;
}

export const cloneGrid = (grid: Grid): Grid => grid.map((row) => [...row]);

/** Start a drag on a cell. Starting on a selected cell erases, otherwise paints. */
export function beginRectDrag(
  grid: Grid,
  day: number,
  time: number
): { drag: RectDrag; grid: Grid } {
  const action = !grid[day][time];
  const drag: RectDrag = { anchorDay: day, anchorTime: time, action, snapshot: cloneGrid(grid) };
  return { drag, grid: applyRectDrag(drag, day, time) };
}

/** The grid as it should look with the pointer currently over (day, time). */
export function applyRectDrag(drag: RectDrag, day: number, time: number): Grid {
  const minDay = Math.min(drag.anchorDay, day);
  const maxDay = Math.max(drag.anchorDay, day);
  const minTime = Math.min(drag.anchorTime, time);
  const maxTime = Math.max(drag.anchorTime, time);
  return drag.snapshot.map((row, d) => {
    const next = [...row];
    if (d >= minDay && d <= maxDay) {
      for (let t = minTime; t <= maxTime; t++) next[t] = drag.action;
    }
    return next;
  });
}

/** 1-D version used by the day-of-week selector. */
export function applyRangeDrag(
  selected: readonly boolean[],
  anchor: number,
  current: number,
  action: boolean
): boolean[] {
  const lo = Math.min(anchor, current);
  const hi = Math.max(anchor, current);
  return selected.map((value, i) => (i >= lo && i <= hi ? action : value));
}
