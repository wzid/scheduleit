<!-- One block of the availability grid. See slotHtml.ts for why the cells are a string. -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { EventGrid } from '$lib/time/eventGrid';
  import { editHtml, label, viewHtml } from './slotHtml';

  interface Props {
    grid: EventGrid;
    firstDay: number;
    dayCount: number;
    /** Width and columns, shared with the day names above. */
    rowStyle: string;
    recording: boolean;
    /** How many people are available, [day][time]. */
    counts: number[][];
    people: number;
    shades: string[];
    /** The edit in progress, [day][time]. */
    selected: boolean[][];
    /** The cell in the tab order while editing. */
    focusDay: number;
    focusTime: number;
  }

  let {
    grid,
    firstDay,
    dayCount,
    rowStyle,
    recording,
    counts,
    people,
    shades,
    selected,
    focusDay,
    focusTime
  }: Props = $props();

  const block = $derived({ grid, firstDay, dayCount });
  // What the block should be drawn as. `selected` and the focused cell change all the time while
  // editing, so they are not tracked here but patched in below.
  const view = $derived(
    recording
      ? { edit: true, html: () => editHtml(block, selected, [focusDay, focusTime]) }
      : drawView(block, counts, people, shades)
  );
  function drawView(...args: Parameters<typeof viewHtml>) {
    return { edit: false, html: () => viewHtml(...args) };
  }

  let root: HTMLElement;
  let drawn = untrack(() => view);
  const initialHtml = untrack(() => view.html());
  let checked = untrack(() => selected); // what the cells show, when drawn for editing
  let tabStop: Element | null = null;

  function draw() {
    root.innerHTML = view.html();
    drawn = view;
    checked = selected;
    tabStop = root.querySelector('[tabindex="0"]');
  }

  // The server guesses the visitor's time zone and screen size, and {@html} keeps the server's
  // markup as it is. Draw it again if the guess was wrong.
  onMount(() => {
    const text = (cell: Element | null) => cell?.querySelector('b')?.textContent;
    const right =
      recording ||
      (root.childElementCount === dayCount * grid.timeSlots.length &&
        text(root.firstElementChild) === label(grid, firstDay, 0) &&
        text(root.lastElementChild) ===
          label(grid, firstDay + dayCount - 1, grid.timeSlots.length - 1));
    if (!right) draw();
  });

  $effect(() => {
    if (view !== drawn) untrack(draw);
  });

  // a drag only touches the cells that changed
  $effect(() => {
    const now = selected;
    if (!recording || view !== drawn) return; // drawing uses the latest selection
    for (let day = firstDay; day < firstDay + dayCount; day++) {
      const [before, after] = [checked[day], now[day]];
      for (let time = 0; time < after.length; time++) {
        if (before[time] === after[time]) continue;
        const cell = root.children[time * dayCount + day - firstDay];
        cell.setAttribute('aria-checked', String(after[time]));
      }
    }
    checked = now;
  });

  $effect(() => {
    const [day, time] = [focusDay - firstDay, focusTime];
    if (!recording || view !== drawn) return;
    const cell = day >= 0 && day < dayCount ? root.children[time * dayCount + day] : null;
    if (cell === tabStop) return;
    tabStop?.setAttribute('tabindex', '-1');
    cell?.setAttribute('tabindex', '0');
    tabStop = cell;
  });
</script>

<div
  bind:this={root}
  class="slots"
  class:recording
  style="{rowStyle} grid-template-rows: repeat({grid.timeSlots.length}, minmax(0, 1fr))"
>
  {@html initialHtml}
</div>
