<script lang="ts">
  import { writable, get } from 'svelte/store';
  import {
    DAY_ABBREVIATIONS,
    DAYS_OF_THE_WEEK,
    type DayAbbreviation,
    type User
  } from '$lib/constants';
  import { shadeGradient, cn } from '$lib/utils';
  import { innerWidth } from 'svelte/reactivity/window';
  import {
    buildEventGrid,
    formatColumnDate,
    formatTime,
    parseDayAsDate,
    slotLabel
  } from '$lib/time/eventGrid';
  import { applyRectDrag, beginRectDrag, type RectDrag } from '$lib/selection/rectangle';
  import CheckIcon from '@lucide/svelte/icons/check';
  import XIcon from '@lucide/svelte/icons/x';

  interface Props {
    users: Array<User>;
    recording: boolean;
    saveAvailability: (availabilityString: string) => void;
    cancel: () => void;
    startTime: number;
    endTime: number;
    activeUserId: string | null;
    timeline:
      | { type: 'days'; days: Array<DayAbbreviation> }
      | { type: 'dates'; dates: Array<string> };
    timeZone: string;
  }

  let { users, recording, startTime, endTime, activeUserId, timeline, timeZone }: Props = $props();

  // Get the user's local timezone
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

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
  let chunkSize = $derived((innerWidth.current ?? 1080) < 768 ? 3 : 7);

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

  // Store for selected time slots
  // Format will be a 2D array: [dayIndex][timeIndex]
  const selectedSlots = writable<boolean[][]>(days.map(() => Array(numberOfTimeSlots).fill(false)));

  // Initialize from active user's availability if it exists
  $effect(() => {
    if (activeUserId && recording) {
      // Find the active user and set their availability
      const activeUser = users.find((user) => user.id === activeUserId);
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

  function getShade(dayIndex: number, timeIndex: number): string {
    const usersForSlot = getUsersForSlot(dayIndex, timeIndex);
    // Ensure we don't exceed the shades array length
    const index = Math.min(usersForSlot.length, shades.length - 1);
    return shades[index];
  }

  // START DRAG LOGIC
  let dragging = false;
  let dragStartDayIndex = -1;
  let dragStartTimeIndex = -1;
  let drag: RectDrag | null = null;

  function handleDragStart(e: Event, dayIndex: number, timeIndex: number) {
    if (!recording) {
      return;
    }

    e.preventDefault();

    dragging = true;
    dragStartDayIndex = dayIndex;
    dragStartTimeIndex = timeIndex;

    // if starting on a selected slot, then remove (false). otherwise, add (true)
    const started = beginRectDrag(get(selectedSlots), dayIndex, timeIndex);
    drag = started.drag;
    selectedSlots.set(started.grid);
  }

  function handleDragOver(dayIndex: number, timeIndex: number) {
    if (!dragging || !drag || dragStartDayIndex === -1 || dragStartTimeIndex === -1) {
      return;
    }
    selectedSlots.set(applyRectDrag(drag, dayIndex, timeIndex));
  }

  function handleTouchMove(e: TouchEvent) {
    if (!dragging) {
      return;
    }

    // prevent scrolling and other touch behaviors
    e.preventDefault();
    e.stopPropagation();

    const touch = e.touches[0];

    const element = document.elementFromPoint(touch.clientX, touch.clientY);
    if (!element) {
      return;
    }

    const dayIndex = parseInt(element.getAttribute('data-day-index') || '-1');
    const timeIndex = parseInt(element.getAttribute('data-time-index') || '-1');

    if (dayIndex === -1 || timeIndex === -1) {
      return;
    }

    handleDragOver(dayIndex, timeIndex);
  }

  function handleTouchStart(e: TouchEvent, dayIndex: number, timeIndex: number) {
    // prevent any default touch behaviors
    e.preventDefault();
    e.stopPropagation();
    handleDragStart(e, dayIndex, timeIndex);
  }

  function handleDragStop() {
    if (!dragging) {
      return;
    }
    dragging = false;
    dragStartDayIndex = dragStartTimeIndex = -1;
    drag = null;
  }
  // END DRAG LOGIC

  const parseDay = formatColumnDate;

  function getDateAndTimeString(dayIndex: number, timeIndex: number): string {
    return slotLabel(eventGrid, dayIndex, timeIndex, DAYS_OF_THE_WEEK);
  }
</script>

<svelte:window
  onmouseup={handleDragStop}
  ontouchend={handleDragStop}
  ontouchmove={handleTouchMove}
  ontouchcancel={handleDragStop}
/>

<div class="flex w-full max-w-2xl flex-col items-center md:w-fit">
  <!-- Main outer loop -->
  <div class="flex w-full flex-col gap-6">
    {#each chunkedDays as chunk, chunkIndex}
      <!-- Outer div -->
      <div class={cn('w-fit', recording && 'touch-none')}>
        <!-- Day labels -->
        <div class="flex w-full justify-center gap-[1px] pb-1 pl-16 md:pl-20">
          <!-- Empty cell for time labels -->
          {#each chunk as day}
            <div
              class="flex w-20 flex-col items-center justify-center text-center text-sm font-medium text-zinc-400"
            >
              <p class="text-xs leading-none">
                {!isDaysTimeline ? DAY_ABBREVIATIONS[parseDayAsDate(day).getDay()] : ''}
              </p>
              <p>
                {isDaysTimeline ? day : parseDay(day as string)}
              </p>
            </div>
          {/each}
        </div>

        <div class="flex">
          <!-- Time slots -->
          <div class="-mt-1 flex w-16 flex-col md:w-20">
            {#each timeSlots as time, i}
              {#if i % 4 === 0}
                <!-- 36px = 9px * 4 slots -->
                <!-- we have to minus by 4 because we only display text based on the hour so we have to minus by the slots after the last hour i.e 7 oclock -->
                <div
                  class={cn(
                    'h-[40px] text-xs leading-none text-zinc-400 md:text-center',
                    timeSlots.length - 4 === i ? '!h-4' : ''
                  )}
                >
                  {formatTime(time)}
                </div>
              {/if}
            {/each}
            <div class="-mb-[4px] mt-auto text-xs leading-none text-zinc-400 md:text-center">
              {formatTime(endTimeHour)}
            </div>
          </div>

          <!-- Actual Grid -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="grid gap-x-[1px]"
            style="grid-template-columns: repeat({chunk.length}, minmax(0, 1fr)); grid-template-rows: repeat({timeSlots.length}, minmax(0, 1fr));"
          >
            {#each timeSlots as _timeSlot, timeIndex}
              {#each chunk as _day, dayIndex}
                {#if recording}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <!-- svelte-ignore a11y_mouse_events_have_key_events -->
                  <div
                    class={cn(
                      isSlotSelected(getDayIndex(chunkIndex, dayIndex), timeIndex)
                        ? 'bg-peach-400'
                        : 'bg-zinc-700/70',
                      'h-2.5 w-20 text-xs',
                      timeIndex != 0 &&
                        (timeIndex % 4 == 0
                          ? 'border-t border-zinc-600'
                          : timeIndex % 2 == 0
                            ? 'border-t border-dotted border-zinc-600'
                            : '')
                    )}
                    data-day-index={getDayIndex(chunkIndex, dayIndex)}
                    data-time-index={timeIndex}
                    onmousedown={(e) =>
                      handleDragStart(e, getDayIndex(chunkIndex, dayIndex), timeIndex)}
                    onmouseover={() => handleDragOver(getDayIndex(chunkIndex, dayIndex), timeIndex)}
                    ontouchstart={(e) =>
                      handleTouchStart(e, getDayIndex(chunkIndex, dayIndex), timeIndex)}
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
                    class={cn(
                      'group relative h-2.5 w-20 text-xs transition-colors hover:bg-opacity-75',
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
                      class="pointer-events-none absolute left-1/2 top-6 z-10 hidden -translate-x-1/2 group-hover:block"
                    >
                      <div
                        class="grid w-max max-w-52 select-none gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/65 px-2 py-1 text-sm text-zinc-300 shadow-lg backdrop-blur-sm"
                      >
                        <div>
                          <p class="font-semibold text-white">{slotDateTimeString}</p>
                          <p>{slotAvailableUsers.length}/{users.length} available</p>
                        </div>
                        {#if slotAvailableUsers.length > 0}
                          <div class="flex items-start gap-1">
                            <CheckIcon class="mt-0.5 size-4 shrink-0 text-green-400" />
                            <p class="text-pretty text-zinc-200">
                              {slotAvailableUsers.map((u) => u.name).join(', ')}
                            </p>
                          </div>
                        {/if}
                        {#if slotUnavailableUsers.length > 0}
                          <div class="flex items-start gap-1">
                            <XIcon class="mt-0.5 size-4 shrink-0 text-red-400" />
                            <p class="text-pretty leading-5 text-zinc-400">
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
    {/each}
  </div>
</div>
