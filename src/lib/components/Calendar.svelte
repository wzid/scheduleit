<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import { chevronLeft, chevronRight } from '$lib/icons';
  import { tick } from 'svelte';
  import type { Writable } from 'svelte/store';
  import {
    addMonths,
    compareDates,
    isSameDate,
    longLabel,
    MONTH_NAMES,
    parseISO,
    todayIn,
    toISO,
    weeksOfMonth,
    type CalendarDate
  } from '$lib/time/calendarDates';

  interface Props {
    className?: string | undefined;
    /** The picked dates. */
    value: Writable<CalendarDate[] | undefined>;
    /** The event's time zone: "today" (and so which dates are in the past) is judged there. */
    timeZone?: string;
  }

  let { className = undefined, value, timeZone }: Props = $props();

  // The server draws this with its own clock, which is already tomorrow during American evenings.
  // Every attribute below is written out one by one (no spread), so that Svelte corrects the ones
  // that turn out different when it takes the server's HTML over.
  const today = $derived(todayIn(timeZone));
  const localToday = todayIn();

  /** The day in the tab order. Its month is the one on screen. */
  let focused = $state.raw(localToday);

  const title = $derived(`${MONTH_NAMES[focused.month - 1]} ${focused.year}`);
  const isOutsideMonth = (date: CalendarDate) => date.month !== focused.month;
  const isPast = (date: CalendarDate) => compareDates(date, today) < 0;
  const isSelected = (date: CalendarDate) => !!$value?.some((d) => isSameDate(d, date));

  let root: HTMLElement;
  const enabledCells = () => [
    ...root.querySelectorAll<HTMLElement>('[data-melt-calendar-cell]:not([data-disabled])')
  ];
  const cellOf = (e: Event) =>
    (e.target as Element).closest<HTMLElement>('[data-melt-calendar-cell]');

  function toggle(cell: HTMLElement) {
    if (cell.hasAttribute('data-disabled')) return;
    const date = parseISO(cell.dataset.value!);
    const others = ($value ?? []).filter((d) => !isSameDate(d, date));
    $value = others.length === ($value ?? []).length ? [...others, date] : others;
  }

  // Arrows walk over the days that can be picked, on into the next or previous month
  async function moveFocus(from: HTMLElement, by: number) {
    let cells = enabledCells();
    let index = cells.indexOf(from) + by;
    if (index < 0 || index >= cells.length) {
      const before = cells.length;
      focused = addMonths(focused, Math.sign(by));
      await tick();
      cells = enabledCells();
      index = by > 0 ? index - before : cells.length + index;
    }
    const cell = cells[index];
    if (!cell) return;
    focused = parseISO(cell.dataset.value!);
    cell.focus();
  }

  const STEPS: Record<string, number> = {
    ArrowDown: 7,
    ArrowUp: -7,
    ArrowLeft: -1,
    ArrowRight: 1
  };

  function handleKeydown(e: KeyboardEvent) {
    const cell = cellOf(e);
    if (!cell) return;
    if (e.key in STEPS) moveFocus(cell, STEPS[e.key]);
    else if (e.key === 'Enter' || e.key === ' ') toggle(cell);
    else return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<div
  bind:this={root}
  data-melt-calendar
  role="application"
  aria-label="Event Date, {title}"
  class={className}
  onkeydown={handleKeydown}
>
  <div class="sr-only"><div role="heading" aria-level="2">Event Date, {title}</div></div>
  <header>
    <button
      type="button"
      data-melt-calendar-prevbutton
      aria-label="Previous"
      onclick={() => (focused = addMonths(focused, -1))}
    >
      <Icon path={chevronLeft} />
    </button>
    <div data-melt-calendar-heading aria-hidden="true">{title}</div>
    <button
      type="button"
      data-melt-calendar-nextbutton
      aria-label="Next"
      onclick={() => (focused = addMonths(focused, 1))}
    >
      <Icon path={chevronRight} />
    </button>
  </header>
  <div>
    <table data-melt-calendar-grid role="grid" tabindex="-1">
      <thead aria-hidden="true">
        <tr>
          {#each 'SMTWTFS' as day}
            <th><div>{day}</div></th>
          {/each}
        </tr>
      </thead>
      <tbody
        onclick={(e) => {
          const cell = cellOf(e);
          if (cell) toggle(cell);
        }}
      >
        {#each weeksOfMonth(focused) as week}
          <tr>
            {#each week as date}
              {@const outside = isOutsideMonth(date)}
              {@const past = isPast(date)}
              {@const selected = isSelected(date)}
              {@const inTabOrder = isSameDate(date, focused)}
              <td role="gridcell" aria-disabled={past}>
                <div
                  role="button"
                  data-melt-calendar-cell
                  data-value={toISO(date)}
                  data-today={isSameDate(date, localToday) ? '' : undefined}
                  data-selected={selected ? 'true' : undefined}
                  data-disabled={past || outside ? '' : undefined}
                  data-outside-month={outside ? '' : undefined}
                  data-focused={inTabOrder ? '' : undefined}
                  aria-label={longLabel(date)}
                  aria-pressed={selected}
                  aria-disabled={past || outside ? 'true' : undefined}
                  tabindex={inTabOrder ? 0 : outside || past ? undefined : -1}
                >
                  {date.day}
                </div>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>

<style lang="postcss">
  [data-melt-calendar] {
    @apply rounded-lg bg-zinc-800/80 p-3 text-white shadow-sm;
  }

  header {
    @apply flex items-center justify-between pb-2 text-xs sm:text-base;
  }

  header + div {
    @apply flex flex-col items-start gap-6 sm:flex-row;
  }

  .pagnation-button {
    @apply rounded-lg p-1 transition-all hover:bg-peach-400/20;
  }

  [data-melt-calendar-prevbutton] {
    @apply pagnation-button;
  }

  [data-melt-calendar-nextbutton] {
    @apply pagnation-button;
  }

  [data-melt-calendar-heading] {
    @apply font-semibold;
  }

  thead {
    @apply text-zinc-400;
  }

  tbody td {
    @apply py-0.5;
  }

  th {
    @apply text-sm font-semibold;

    & div {
      @apply mx-auto flex h-6 w-6 items-center justify-center p-4;
    }
  }

  [data-melt-calendar-grid] {
    @apply w-full;
  }

  [data-melt-calendar-cell] {
    @apply mx-auto flex h-6 w-6 cursor-pointer select-none items-center justify-center rounded-lg p-4 transition-colors hover:bg-peach-400/20 focus:ring-2 focus:ring-peach-300/90;
  }

  [data-melt-calendar-cell][data-disabled] {
    @apply pointer-events-none opacity-40;
  }

  [data-melt-calendar-cell][data-selected] {
    @apply bg-peach-200 text-peach-900;
  }

  [data-melt-calendar-cell][data-outside-month] {
    @apply pointer-events-none cursor-default opacity-0 hover:bg-transparent;
  }
</style>
