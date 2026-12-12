<script lang="ts">
  import { browser } from '$app/environment';
  import { untrack } from 'svelte';
  import { writable, get } from 'svelte/store';
  import { DAYS_OF_THE_WEEK, type DayAbbreviation, type User } from '$lib/constants';
  import { shadeGradient, cn } from '$lib/utils';
  import { innerWidth } from 'svelte/reactivity/window';
  import {
    buildEventGrid,
    formatColumnDate,
    formatTime,
    weekdayOf,
    slotLabel
  } from '$lib/time/eventGrid';
  import { applyRectDrag, beginRectDrag, type RectDrag } from '$lib/selection/rectangle';
  import { createPointerDrag } from '$lib/selection/pointerDrag';
  import CheckIcon from '@lucide/svelte/icons/check';
  import XIcon from '@lucide/svelte/icons/x';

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

  function getDayIndex(chunkIndex: number, dayIndex: number): number {
    return chunkIndex * chunkSize + dayIndex;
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

  // Initialize from active user's availability if it exists
  $effect(() => {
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

  // Check if a time slot is selected
  function isSlotSelected(dayIndex: number, timeIndex: number): boolean {
    return $selectedSlots[dayIndex][timeIndex];
  }

  // Get users available for a specific time slot
  function getUsersForSlot(dayIndex: number, timeIndex: number): User[] {
    return users.filter((user) => {
      if (!user.availability) return false;

      const dayAvailabilities = user.availability.split(',');
      const dayAvailability = dayAvailabilities[dayIndex] || '';
      return dayAvailability[timeIndex] === '1';
    });
  }

  const shades = $derived(shadeGradient(users.length));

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

  function getShade(dayIndex: number, timeIndex: number): string {
    const usersForSlot = getUsersForSlot(dayIndex, timeIndex);
    // Ensure we don't exceed the shades array length
    const index = Math.min(usersForSlot.length, shades.length - 1);
    return shades[index];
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

  const parseDay = formatColumnDate;

  function getDateAndTimeString(dayIndex: number, timeIndex: number): string {
    return slotLabel(eventGrid, dayIndex, timeIndex, DAYS_OF_THE_WEEK);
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
  <div class="flex w-full flex-col gap-6">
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
                  {isDaysTimeline ? day : parseDay(day as string)}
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
                  class={cn(
                    'h-[40px] text-xs leading-none text-zinc-400',
                    timeSlots.length - 4 === i ? '!h-4' : ''
                  )}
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
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <!-- touch-action: none only on the cells, so a finger on the labels still scrolls -->
          <div class="min-w-0 flex-1">
            <div
              class={cn('grid gap-x-[1px]', recording && 'touch-none select-none')}
              data-testid="slot-grid"
              role={recording ? 'group' : undefined}
              aria-label={recording
                ? 'Your availability: arrow keys to move, space to toggle'
                : undefined}
              onpointerdown={handlePointerDown}
              onkeydown={handleGridKeydown}
              oncontextmenu={(e) => recording && e.preventDefault()}
              style="{rowStyle(
                chunk.length
              )} grid-template-rows: repeat({timeSlots.length}, minmax(0, 1fr));"
            >
              {#each timeSlots as _timeSlot, timeIndex}
                {#each chunk as _day, dayIndex}
                  {#if recording}
                    <div
                      class={cn(
                        isSlotSelected(getDayIndex(chunkIndex, dayIndex), timeIndex)
                          ? 'bg-peach-400'
                          : 'bg-zinc-700/70',
                        'h-2.5 scroll-mb-28 scroll-mt-14 text-xs focus-visible:relative focus-visible:z-[1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white',
                        timeIndex != 0 &&
                          (timeIndex % 4 == 0
                            ? 'border-t border-zinc-600'
                            : timeIndex % 2 == 0
                              ? 'border-t border-dotted border-zinc-600'
                              : '')
                      )}
                      data-day-index={getDayIndex(chunkIndex, dayIndex)}
                      data-time-index={timeIndex}
                      role="checkbox"
                      aria-checked={isSlotSelected(getDayIndex(chunkIndex, dayIndex), timeIndex)}
                      aria-label={getDateAndTimeString(
                        getDayIndex(chunkIndex, dayIndex),
                        timeIndex
                      )}
                      tabindex={getDayIndex(chunkIndex, dayIndex) === focusDay &&
                      timeIndex === focusTime
                        ? 0
                        : -1}
                      onfocus={() => {
                        focusDay = getDayIndex(chunkIndex, dayIndex);
                        focusTime = timeIndex;
                      }}
                    ></div>
                  {:else}
                    {@const slotBackgroundColor = getShade(
                      getDayIndex(chunkIndex, dayIndex),
                      timeIndex
                    )}
                    {@const slotDateTimeString = getDateAndTimeString(
                      getDayIndex(chunkIndex, dayIndex),
                      timeIndex
                    )}
                    {@const slotAvailableUsers = getUsersForSlot(
                      getDayIndex(chunkIndex, dayIndex),
                      timeIndex
                    )}
                    {@const slotUnavailableUsers = users.filter(
                      (u) => !slotAvailableUsers.includes(u)
                    )}

                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <!-- svelte-ignore a11y_mouse_events_have_key_events -->
                    <div
                      style="background-color: {slotBackgroundColor}"
                      data-slot="{getDayIndex(chunkIndex, dayIndex)},{timeIndex}"
                      class={cn(
                        'group relative h-2.5 text-xs transition-colors hover:bg-opacity-75',
                        timeIndex != 0 &&
                          (timeIndex % 4 == 0
                            ? 'border-t border-zinc-600'
                            : timeIndex % 2 == 0
                              ? 'border-t border-dotted border-zinc-600'
                              : '')
                      )}
                    >
                      <div class="absolute hidden size-full bg-black/20 group-hover:block"></div>
                      <div
                        class={cn(
                          'pointer-events-none absolute top-6 z-10 hidden group-hover:block',
                          tooltipPosition(dayIndex, chunk.length)
                        )}
                      >
                        <div
                          class="grid w-max max-w-52 select-none gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/65 px-3 py-2 text-sm text-zinc-300 shadow-lg backdrop-blur-sm"
                        >
                          <div>
                            <p class="font-semibold text-white" data-testid="slot-label">
                              {slotDateTimeString}
                            </p>
                            <p>{slotAvailableUsers.length}/{users.length} available</p>
                          </div>
                          {#if slotAvailableUsers.length > 0}
                            <div class="flex items-start gap-1">
                              <CheckIcon class="mt-0.5 size-4 shrink-0 text-green-400" />
                              <p class="min-w-0 text-pretty text-zinc-200 [overflow-wrap:anywhere]">
                                {slotAvailableUsers.map((u) => u.name).join(', ')}
                              </p>
                            </div>
                          {/if}
                          {#if slotUnavailableUsers.length > 0}
                            <div class="flex items-start gap-1">
                              <XIcon class="mt-0.5 size-4 shrink-0 text-red-400" />
                              <p
                                class="min-w-0 text-pretty leading-5 text-zinc-300 [overflow-wrap:anywhere]"
                              >
                                {slotUnavailableUsers.map((u) => u.name).join(', ')}
                              </p>
                            </div>
                          {/if}
                        </div>
                      </div>
                    </div>
                  {/if}
                {/each}
              {/each}
            </div>
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>
