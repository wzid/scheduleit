<script lang="ts">
  import type { Writable } from 'svelte/store';

  const MAX = 24;

  interface Props {
    /** [start hour, end hour], 0-24 */
    value: Writable<number[]>;
  }

  let { value }: Props = $props();

  let root: HTMLElement;
  const thumbs: HTMLElement[] = $state([]);
  let dragging: number | null = null; // index of the thumb that follows the pointer

  const percent = (hour: number) => `${(hour / MAX) * 100}%`;

  /** Moves a thumb. Past the other one, the two swap roles. Returns the thumb that moved. */
  function moveThumb(index: number, hour: number): number {
    hour = Math.min(MAX, Math.max(0, hour));
    const next = [...$value];
    if (next[index] === hour) return index;
    const other = 1 - index;
    const crossed = index === 0 ? hour > next[other] : hour < next[other];
    if (crossed) {
      next[index] = next[other];
      index = other;
    }
    next[index] = hour;
    if (next[0] === next[1]) {
      // never an empty range
      if (hour + 1 < MAX) next[1] = hour + 1;
      else next[0] = hour - 1;
    }
    $value = next;
    thumbs[index].focus();
    return index;
  }

  function followPointer(e: PointerEvent) {
    if (dragging === null) return;
    const { left, width } = root.getBoundingClientRect();
    dragging = moveThumb(dragging, Math.round(((e.clientX - left) / width) * MAX));
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const distance = (thumb: HTMLElement) => {
      const { left, width } = thumb.getBoundingClientRect();
      return Math.abs(e.clientX - left - width / 2);
    };
    dragging = distance(thumbs[1]) < distance(thumbs[0]) ? 1 : 0;
    thumbs[dragging].focus();
    followPointer(e);
  }

  function handleKeydown(e: KeyboardEvent, index: number) {
    const hour = $value[index];
    const decrease = e.metaKey ? 0 : hour - 1;
    const increase = e.metaKey ? MAX : hour + 1;
    const target = {
      Home: 0,
      End: MAX,
      ArrowLeft: decrease,
      ArrowDown: decrease,
      ArrowRight: increase,
      ArrowUp: increase
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    moveThumb(index, target);
  }

  const stop = () => (dragging = null);
</script>

<svelte:window onpointermove={followPointer} onpointerup={stop} onpointercancel={stop} />

<div class="relative w-full rounded-xl bg-zinc-800/80 px-3">
  <!-- touch-none: otherwise diagonal drags are handed to page scrolling -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span
    bind:this={root}
    class="relative flex h-[20px] w-full touch-none items-center"
    onpointerdown={handlePointerDown}
  >
    <span
      class="absolute h-2 bg-peach-200"
      style="left: {percent($value[0])}; right: {percent(MAX - $value[1])}"
    ></span>
    {#each { length: MAX + 1 } as _, hour}
      <span
        class={[
          'absolute h-1 w-1 rounded-full',
          hour >= $value[0] && hour <= $value[1] ? 'bg-peach-700/30' : 'bg-zinc-500'
        ]}
        style="left: {percent(hour)}; translate: {hour === 0 ? 0 : hour === MAX ? -100 : -50}% 0"
      ></span>
      {#if hour % 3 === 0}
        <span
          class="absolute top-6 text-zinc-400"
          style={hour === 0
            ? 'left: -0.4rem'
            : hour === MAX
              ? 'left: 100%; right: -0.6rem; translate: -100% 0'
              : `left: ${percent(hour)}; translate: -50% 0`}
        >
          {hour % 12 || 12}
        </span>
      {/if}
    {/each}
    {#each $value as hour, i}
      <button
        bind:this={thumbs[i]}
        type="button"
        role="slider"
        aria-label={i === 0 ? 'Start time' : 'End time'}
        aria-valuemin={0}
        aria-valuemax={MAX}
        aria-valuenow={hour}
        aria-orientation="horizontal"
        class="absolute size-[1.125rem] rounded-full bg-peach-200 shadow focus:outline-none focus:ring-[3px] focus:ring-peach-200/20"
        style="left: {percent(hour)}; translate: -50% 0"
        onkeydown={(e) => handleKeydown(e, i)}
      ></button>
    {/each}
  </span>
</div>
