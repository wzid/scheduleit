// The cells of the availability grid as one HTML string.
//
// A big event has 1,920 cells. As Svelte elements (with a hidden tooltip in each) they took over
// 100,000 DOM nodes and most of the page's time, on the server, while hydrating and when switching
// between viewing and editing. As a string the browser's parser builds them in one go. Everything
// interpolated here is made by us (numbers, dates, times): no user input goes into the markup.
import { DAYS_OF_THE_WEEK } from '$lib/constants';
import { slotLabel, type EventGrid } from '$lib/time/eventGrid';

export interface Block {
  grid: EventGrid;
  /** First column of this block and how many it has (phones stack the days in blocks). */
  firstDay: number;
  dayCount: number;
}

export const label = (grid: EventGrid, day: number, time: number) =>
  slotLabel(grid, day, time, DAYS_OF_THE_WEEK);

// a solid line on the hour, a dotted one on the half hour
const line = (time: number) =>
  time === 0 || time % 2 ? '' : time % 4 ? ' class="half"' : ' class="hour"';

function cells({ grid, firstDay, dayCount }: Block, cell: (day: number, time: number) => string) {
  let html = '';
  for (let time = 0; time < grid.timeSlots.length; time++) {
    for (let day = firstDay; day < firstDay + dayCount; day++) html += cell(day, time);
  }
  return html;
}

/** Viewing: each cell is shaded by how many people are available. `counts` is [day][time]. */
export function viewHtml(block: Block, counts: number[][], people: number, shades: string[]) {
  return cells(block, (day, time) => {
    const count = counts[day][time];
    const shade = shades[Math.min(count, shades.length - 1)];
    return `<div data-slot="${day},${time}"${line(time)} style="background:${shade}"><p hidden><b data-testid="slot-label">${label(block.grid, day, time)}</b> ${count}/${people} available</p></div>`;
  });
}

/** Editing: each cell is a checkbox, and one of them is in the tab order. */
export function editHtml(block: Block, selected: boolean[][], focus: [number, number]) {
  return cells(block, (day, time) => {
    const tabindex = day === focus[0] && time === focus[1] ? 0 : -1;
    return `<div data-day-index="${day}" data-time-index="${time}"${line(time)} role="checkbox" aria-checked="${selected[day][time]}" aria-label="${label(block.grid, day, time)}" tabindex="${tabindex}"></div>`;
  });
}
