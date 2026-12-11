<script lang="ts">
  import { DAY_ABBREVIATIONS, type DayAbbreviation } from '$lib/constants';
  import { applyRangeDrag } from '$lib/selection/rectangle';
  import { createPointerDrag } from '$lib/selection/pointerDrag';
  import { cn } from '$lib/utils';
  import { get, type Writable } from 'svelte/store';

  interface Props {
    value: Writable<DayAbbreviation[]>;
  }

  let { value }: Props = $props();

  const toFlags = (days: DayAbbreviation[]) => DAY_ABBREVIATIONS.map((d) => days.includes(d));
  const toDays = (flags: boolean[]) => DAY_ABBREVIATIONS.filter((_, i) => flags[i]);

  let committed = $state(toFlags(get(value)));
  value.subscribe((days) => (committed = toFlags(days)));

  let drag = $state<{ anchor: number; current: number; action: boolean } | null>(null);
  const shown = $derived(
    drag ? applyRangeDrag(committed, drag.anchor, drag.current, drag.action) : committed
  );

  const dragger = createPointerDrag<number>({
    hit(el) {
      const button = el?.closest?.('[data-day]');
      if (!button) return null;
      const index = DAY_ABBREVIATIONS.indexOf(button.getAttribute('data-day') as DayAbbreviation);
      return index === -1 ? null : index;
    },
    start(i) {
      // starting on a selected day removes, otherwise adds
      drag = { anchor: i, current: i, action: !committed[i] };
    },
    move(i) {
      if (drag) drag = { ...drag, current: i };
    },
    end(commit) {
      if (commit && drag) value.set(toDays(shown));
      drag = null;
    }
  });

  // Keyboard (Enter/Space on the focused button) arrives as a click with detail 0.
  // Pointer clicks (detail >= 1) are already handled by the drag.
  function handleClick(e: MouseEvent, i: number) {
    if (e.detail !== 0) return;
    const next = [...committed];
    next[i] = !next[i];
    value.set(toDays(next));
  }
</script>

<svelte:window
  onpointermove={dragger.move}
  onpointerup={dragger.up}
  onpointercancel={dragger.cancel}
  onblur={() => dragger.abort(true)}
/>

<!-- pan-y: a vertical swipe scrolls the page (and cancels the drag); a horizontal one selects -->
<div class="touch-pan-y select-none overflow-hidden rounded-lg bg-zinc-800">
  <div class="flex flex-wrap" role="group" aria-label="Days of the week">
    {#each DAY_ABBREVIATIONS as day, i}
      <button
        type="button"
        data-day={day}
        aria-pressed={shown[i]}
        onpointerdown={dragger.down}
        onclick={(e) => handleClick(e, i)}
        class={cn(
          'relative flex w-[14.28%] flex-col items-center justify-center py-3 transition-all duration-150',
          shown[i] ? 'bg-peach-200' : 'bg-zinc-800 hover:bg-zinc-700'
        )}
      >
        <span class={cn('mb-1 font-semibold', shown[i] ? 'text-peach-900' : 'text-zinc-400')}>
          {day}
        </span>
        <div
          class={cn(
            'h-2 w-2 rounded-full transition-all duration-150',
            shown[i] ? 'scale-100 bg-peach-900' : 'scale-75 bg-zinc-600 opacity-50'
          )}
        ></div>
        <div
          class={cn(
            'absolute bottom-0 left-0 right-0 h-0.5 transition-all duration-150',
            shown[i] ? 'bg-peach-300' : 'bg-transparent'
          )}
        ></div>
      </button>
    {/each}
  </div>
</div>
