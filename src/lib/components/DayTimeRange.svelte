<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import { check, x } from '$lib/icons';
  import { browser } from '$app/environment';
  import { untrack } from 'svelte';
  import { writable, get } from 'svelte/store';
  import type { DayAbbreviation, User } from '$lib/constants';
  import { shadeGradient } from '$lib/utils';
  import { innerWidth } from 'svelte/reactivity/window';
  import { buildEventGrid, formatColumnDate, formatTime, weekdayOf } from '$lib/time/eventGrid';
  import { applyRectDrag, beginRectDrag, type RectDrag } from '$lib/selection/rectangle';
  import { createPointerDrag } from '$lib/selection/pointerDrag';
  import SlotGrid from './SlotGrid.svelte';
  import { label } from './slotHtml';

  interface Props {
    users: Array<User>;
    recording: boolean;
    startTime: number;
    endTime: number;
    /** Whose times are being recorded; anything not in `users` is someone new. */
    activeUserId: string | null;
    timeline:
      | { type: 'days'; days: Array<DayAbbreviation> }
      | { type: 'dates'; dates: Array<string> };
    timeZone: string;
    /** What the server could guess about the visitor, for the HTML it sends before JS runs. */
    visitor?: { timeZone: string | null; isPhone: boolean };
  }

  let { users, recording, startTime, endTime, activeUserId, timeline, timeZone, visitor }: Props =
    $props();

  // The user's time zone. On the server Intl would report the server's own zone (UTC), so use
  // the guess, or else show the event's own times.
  const localTimeZone = browser
    ? Intl.DateTimeFormat().resolvedOptions().timeZone
    : (visitor?.timeZone ?? timeZone);

  const eventGrid = buildEventGrid({
    startTime,
    endTime,
    timeline,
    eventTimeZone: timeZone,
    viewerTimeZone: localTimeZone
  });

  const isDaysTimeline = eventGrid.isDaysTimeline;
  let days = eventGrid.columns;
  const timeSlots = eventGrid.timeSlots;
  const numberOfTimeSlots = timeSlots.length;

  // if the window width is less than 768px, we want to return 4
  // otherwise, we want to return 7
  let chunkSize = $derived((innerWidth.current ?? (visitor?.isPhone ? 400 : 1080)) < 768 ? 3 : 7);

  function getChunkedDays(): Array<Array<DayAbbreviation | string>> {
    // split the days into chunks of 7
    const chunks: Array<Array<DayAbbreviation | string>> = [];
    for (let i = 0; i < days.length; i += chunkSize) {
      // we can do out of bounds cause slice only extends to the end of the array
      chunks.push(days.slice(i, i + chunkSize));
    }
    return chunks;
  }

  const chunkedDays = $derived(getChunkedDays());

  // Day columns share the available width (up to a maximum) instead of being a fixed size, so a
  // full week fits a tablet and 3 days fit a small phone. A shorter last row keeps the same
  // column width as the rows above it.
  const widestRow = $derived(Math.min(chunkSize, days.length));
  const rowStyle = (length: number) =>
    `width: ${(100 * length) / widestRow}%; max-width: calc(${length} * var(--day-max));` +
    ` grid-template-columns: repeat(${length}, minmax(0, 1fr));`;

  // keep the outermost tooltips on the screen
  const tooltipPosition = (dayIndex: number, length: number) =>
    length === 1 ? 'left-0' : dayIndex === length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2';

  // Store for selected time slots
  // Format will be a 2D array: [dayIndex][timeIndex]
  const selectedSlots = writable<boolean[][]>(days.map(() => Array(numberOfTimeSlots).fill(false)));

  let before = ''; // the times as they were when recording began

  // Initialize from active user's availability if it exists. `pre`: before the slots are drawn for
  // editing, so that they are not drawn with the previous selection and then corrected.
  $effect.pre(() => {
    if (activeUserId && recording) {
      // Find the active user and set their availability. `users` is untracked: it is replaced
      // whenever page data is refetched, which must not overwrite an edit in progress.
      const activeUser = untrack(() => users.find((user) => user.id === activeUserId));
      if (activeUser?.availability) {
        const dayAvailabilities = activeUser.availability.split(',');
        const newSelectedSlots = days.map((_, dayIndex) => {
          const dayAvailability = dayAvailabilities[dayIndex] || '';
          return Array(numberOfTimeSlots)
            .fill(false)
            .map((_, timeIndex) => {
              return dayAvailability[timeIndex] === '1';
            });
        });
        selectedSlots.set(newSelectedSlots);
      } else {
        // Reset to all false if no availability
        selectedSlots.set(days.map(() => Array(numberOfTimeSlots).fill(false)));
      }
      before = getAvailabilityString();
    }
  });

  const endTimeHour = eventGrid.endLabel;

  // `users` is a new array each time page data is refetched. These two only change when the answers
  // really do, so a refetch that brings nothing new (after every save) does not redraw the slots.
  const people = $derived(users.length);
  const answers = $derived(users.map((user) => user.availability ?? '').join(';'));

  // How many people are available, [dayIndex][timeIndex], counted in one pass
  const counts = $derived.by(() => {
    const counts = days.map(() => new Array<number>(numberOfTimeSlots).fill(0));
    for (const availability of answers.split(';')) {
      if (!availability) continue;
      availability.split(',').forEach((slots, dayIndex) => {
        const day = counts[dayIndex];
        if (!day) return;
        for (let t = 0; t < numberOfTimeSlots; t++) if (slots[t] === '1') day[t]++;
      });
    }
    return counts;
  });

  const shades = $derived(shadeGradient(people));

  // START DETAILS BOX
  // Who is in and who is out, for the one slot under the pointer. There is one box, and it moves
  // into that slot.
  let hovered = $state.raw<{ day: number; time: number } | null>(null);
  let detailsBox = $state<HTMLElement>();
  let blocks: HTMLElement;

  const details = $derived.by(() => {
    if (!hovered || recording) return null;
    const { day, time } = hovered;
    const isAvailable = (user: User) => user.availability?.split(',')[day]?.[time] === '1';
    const dayInRow = day % chunkSize;
    const rowLength = chunkedDays[(day - dayInRow) / chunkSize].length;
    return {
      title: label(eventGrid, day, time),
      position: tooltipPosition(dayInRow, rowLength),
      available: users.filter(isAvailable).map((u) => u.name),
      unavailable: users.filter((u) => !isAvailable(u)).map((u) => u.name)
    };
  });

  // mouseover, not pointerover: after a tap it stays on the tapped slot, like :hover does
  function handleHover(e: MouseEvent) {
    const cell = (e.target as Element).closest<HTMLElement>('[data-slot]');
    const [day, time] = cell?.dataset.slot?.split(',').map(Number) ?? [];
    if (!cell) hovered = null;
    else if (hovered?.day !== day || hovered.time !== time) hovered = { day, time };
  }

  // also after the slots were drawn again, so it depends on what they show
  $effect(() => {
    void [counts, shades];
    if (!details || !hovered || !detailsBox) return;
    blocks.querySelector(`[data-slot="${hovered.day},${hovered.time}"]`)?.append(detailsBox);
  });
  // END DETAILS BOX

  // Prepare availability string based on selected slots
  export function getAvailabilityString(): string {
    const availabilityArray = get(selectedSlots).map((daySlots) => {
      return daySlots.map((selected) => (selected ? '1' : '0')).join('');
    });

    return availabilityArray.join(',');
  }

  export function hasChanges(): boolean {
    return recording && getAvailabilityString() !== before;
  }

  // START DRAG LOGIC
  let dragSnapshot: RectDrag | null = null;

  const dragger = createPointerDrag<[number, number]>({
    tall: true,
    covered(surface) {
      const names = surface.closest('[data-block]')?.querySelector('[data-day-names]');
      const box = names?.getBoundingClientRect();
      const bar = document.querySelector('[data-recording-bar]')?.getBoundingClientRect();
      return {
        top: box && box.top <= 0 && box.bottom > 0 ? box.bottom : 0,
        bottom: bar ? Math.max(0, window.innerHeight - bar.top) : 0
      };
    },
    hit(el) {
      const cellEl = el?.closest?.('[data-day-index]');
      if (!cellEl) return null;
      const day = Number(cellEl.getAttribute('data-day-index'));
      const time = Number(cellEl.getAttribute('data-time-index'));
      // cells are re-used across chunks; compare by value via a cached tuple
      return cellKey(day, time);
    },
    start([day, time]) {
      const started = beginRectDrag(get(selectedSlots), day, time);
      dragSnapshot = started.drag;
      selectedSlots.set(started.grid);
    },
    move([day, time]) {
      if (dragSnapshot) selectedSlots.set(applyRectDrag(dragSnapshot, day, time));
    },
    end(commit) {
      if (!commit && dragSnapshot) selectedSlots.set(dragSnapshot.snapshot);
      dragSnapshot = null;
    }
  });

  // stable tuples so `cell === last` in the drag controller detects "same cell"
  const cellKeys = new Map<number, [number, number]>();
  function cellKey(day: number, time: number): [number, number] {
    const k = day * 10000 + time;
    let v = cellKeys.get(k);
    if (!v) cellKeys.set(k, (v = [day, time]));
    return v;
  }

  function handlePointerDown(e: PointerEvent) {
    if (!recording) return;
    dragger.down(e);
  }

  // leaving recording mode (Save / Cancel / Escape) mid-drag must not leave a drag armed
  $effect(() => {
    if (!recording) dragger.abort(false);
  });
  // END DRAG LOGIC

  // KEYBOARD: one focusable cell (roving tabindex); arrows move, Space/Enter toggles
  let focusDay = $state(0);
  let focusTime = $state(0);

  function toggleSlot(day: number, time: number) {
    selectedSlots.update((slots) => {
      const next = slots.map((row) => [...row]);
      next[day][time] = !next[day][time];
      return next;
    });
  }

  function handleGridKeydown(e: KeyboardEvent) {
    if (!recording) return;
    const cellEl = (e.target as Element).closest?.('[data-day-index]');
    if (!cellEl) return;
    let day = Number(cellEl.getAttribute('data-day-index'));
    let time = Number(cellEl.getAttribute('data-time-index'));
    switch (e.key) {
      case 'ArrowUp':
        time = Math.max(0, time - 1);
        break;
      case 'ArrowDown':
        time = Math.min(numberOfTimeSlots - 1, time + 1);
        break;
      case 'ArrowLeft':
        day = Math.max(0, day - 1);
        break;
      case 'ArrowRight':
        day = Math.min(days.length - 1, day + 1);
        break;
      case ' ':
      case 'Enter':
        e.preventDefault();
        toggleSlot(day, time);
        return;
      default:
        return;
    }
    e.preventDefault();
    focusDay = day;
    focusTime = time;
    (
      document.querySelector(
        `[data-day-index="${day}"][data-time-index="${time}"]`
      ) as HTMLElement | null
    )?.focus();
  }

  function handleFocus(e: FocusEvent) {
    const cell = (e.target as Element).closest?.('[data-day-index]');
    if (!cell) return;
    focusDay = Number(cell.getAttribute('data-day-index'));
    focusTime = Number(cell.getAttribute('data-time-index'));
  }
</script>

<svelte:window
  onpointermove={dragger.move}
  onpointerup={dragger.up}
  onpointercancel={dragger.cancel}
  onblur={() => dragger.abort(true)}
/>
<svelte:document onvisibilitychange={() => document.hidden && dragger.abort(true)} />

<div class="w-full [--day-max:7rem] md:[--day-max:5rem]">
  {#if eventGrid.displayTimeZone !== timeZone || localTimeZone !== timeZone}
    <div
      class="mb-3 ml-16 text-xs italic text-zinc-400"
      data-testid="display-tz"
      data-tz={eventGrid.displayTimeZone}
    >
      {#if eventGrid.displayTimeZone === localTimeZone}
        Shown in your time zone ({localTimeZone})
      {:else}
        Shown in the event's time zone ({timeZone}): the time difference to {localTimeZone} changes between
        these dates (daylight saving)
      {/if}
    </div>
  {/if}
  <!-- Main outer loop -->
  <div class="flex w-full flex-col gap-6" bind:this={blocks}>
    {#each chunkedDays as chunk, chunkIndex}
      <!-- Outer div -->
      <div class="w-full" data-block>
        <!-- Day labels, indented by the width of the time labels. They stay in view while their
             block scrolls; z-[5] keeps them above the slots and below the details box. -->
        <div class="sticky top-0 z-[5] bg-zinc-900 pl-16 pt-1" data-day-names>
          <div class="grid gap-x-[1px]" style={rowStyle(chunk.length)}>
            {#each chunk as day}
              <div
                class="flex flex-col items-center justify-center text-center text-sm font-medium text-zinc-400"
              >
                <p class="text-xs leading-none">
                  {!isDaysTimeline ? weekdayOf(day) : ''}
                </p>
                <p data-testid="column-label">
                  {isDaysTimeline ? day : formatColumnDate(day as string)}
                </p>
              </div>
            {/each}
          </div>
        </div>

        <div class="flex pt-1">
          <!-- Time slots. The first label sits 4px above its slot, just below the day names -->
          <div class="-mt-1 flex w-16 shrink-0 flex-col md:pr-2.5 md:text-right">
            {#each timeSlots as time, i}
              {#if i % 4 === 0}
                <!-- 36px = 9px * 4 slots -->
                <!-- we have to minus by 4 because we only display text based on the hour so we have to minus by the slots after the last hour i.e 7 oclock -->
                <div
                  class={[
                    'h-[40px] text-xs leading-none text-zinc-400',
                    timeSlots.length - 4 === i ? '!h-4' : ''
                  ]}
                >
                  {formatTime(time)}
                </div>
              {/if}
            {/each}
            <div class="-mb-[4px] mt-auto text-xs leading-none text-zinc-400">
              {formatTime(endTimeHour)}
            </div>
          </div>

          <!-- Actual Grid -->
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_mouse_events_have_key_events -->
          <div
            class="min-w-0 flex-1"
            data-testid="slot-grid"
            role={recording ? 'group' : undefined}
            aria-label={recording
              ? 'Your availability: arrow keys to move, space to toggle'
              : undefined}
            onpointerdown={handlePointerDown}
            onkeydown={handleGridKeydown}
            onfocusin={handleFocus}
            onmouseover={handleHover}
            onmouseleave={() => (hovered = null)}
            oncontextmenu={(e) => recording && e.preventDefault()}
          >
            <SlotGrid
              grid={eventGrid}
              firstDay={chunkIndex * chunkSize}
              dayCount={chunk.length}
              rowStyle={rowStyle(chunk.length)}
              {recording}
              {counts}
              {people}
              {shades}
              selected={$selectedSlots}
              {focusDay}
              {focusTime}
            />
          </div>
        </div>
      </div>
    {/each}
  </div>
  {#if details}
    <div bind:this={detailsBox} class="pointer-events-none absolute top-6 z-10 {details.position}">
      <div
        class="grid w-max max-w-52 select-none gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/65 px-3 py-2 text-sm text-zinc-300 shadow-lg backdrop-blur-sm"
      >
        <div>
          <p class="font-semibold text-white">{details.title}</p>
          <p>{details.available.length}/{users.length} available</p>
        </div>
        {#if details.available.length > 0}
          <div class="flex items-start gap-1">
            <Icon path={check} class="mt-0.5 size-4 shrink-0 text-green-400" />
            <p class="min-w-0 text-pretty text-zinc-200 [overflow-wrap:anywhere]">
              {details.available.join(', ')}
            </p>
          </div>
        {/if}
        {#if details.unavailable.length > 0}
          <div class="flex items-start gap-1">
            <Icon path={x} class="mt-0.5 size-4 shrink-0 text-red-400" />
            <p class="min-w-0 text-pretty leading-5 text-zinc-300 [overflow-wrap:anywhere]">
              {details.unavailable.join(', ')}
            </p>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>
