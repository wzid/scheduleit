<script lang="ts">
  import { fly } from 'svelte/transition';
  import type { Writable } from 'svelte/store';
  import { browser } from '$app/environment';
  import Icon from '$lib/components/Icon.svelte';
  import { chevronDown, chevronUp } from '$lib/icons';
  import { findTimeZones, listTimeZones, timeZoneLabel } from '$lib/time/zones';
  import { Listbox, MOVE_KEYS } from './listbox.svelte';

  interface Props {
    /** IANA names to choose from. Only called when the list opens: there are over 400. */
    timeZones: () => string[];
    selected: Writable<string>;
  }

  let { timeZones, selected }: Props = $props();

  const uid = $props.id();
  const list = new Listbox(uid);

  // Names and offsets of 400+ zones take a moment to look up, so wait until the list is needed.
  let everOpened = $state(false);
  const zones = $derived(everOpened ? listTimeZones(timeZones()) : []);

  /** What has been typed since the list opened; null shows the chosen zone. */
  let typed = $state<string | null>(null);
  const shown = $derived(typed === null ? zones : findTimeZones(zones, typed));
  // the server does not know the visitor's zone
  const label = $derived(browser && $selected ? timeZoneLabel($selected) : '');

  let scroller = $state<HTMLElement>();

  function show() {
    everOpened = true;
    list.show();
    list.highlighted = zones.findIndex((zone) => zone.id === $selected);
  }

  // start at the chosen zone instead of the top of the list
  $effect(() => {
    const chosen = scroller?.querySelector('[aria-selected=true]');
    if (!scroller || !chosen) return;
    const above = chosen.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += above - (scroller.clientHeight - chosen.clientHeight) / 2;
  });

  // however the list was closed, the box goes back to showing the chosen zone
  $effect(() => {
    if (!list.open) typed = null;
  });

  function handleInput(e: Event & { currentTarget: HTMLInputElement }) {
    if (!list.open) show();
    const highlighted = shown[list.highlighted]?.id;
    typed = e.currentTarget.value;
    list.highlighted = shown.findIndex((zone) => zone.id === highlighted);
    if (typed && scroller) scroller.scrollTop = 0; // show the best matches
  }

  function choose(id: string) {
    $selected = id;
    list.hide();
  }

  // keys that do not open the list
  const IGNORED = /^(Arrow(Left|Right)|Escape|Shift|CapsLock|Control|Alt|Meta|Enter|Tab|F\d+)$/;

  function handleKeydown(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (!list.open) {
      if (IGNORED.test(e.key) || (e.key === 'Backspace' && !e.currentTarget.value)) return;
      show();
    }
    if (e.key === 'Tab' || (e.key === 'ArrowUp' && e.altKey)) {
      list.hide();
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const zone = shown[list.highlighted];
      if (zone) choose(zone.id);
      else list.hide();
    } else if (MOVE_KEYS.includes(e.key)) {
      e.preventDefault();
      list.moveHighlight(e.key, shown.length);
    }
  }

  function handleHover(e: MouseEvent) {
    const option = (e.target as Element).closest('[role=option]');
    list.highlighted = option ? Number(option.id.slice(list.id.length + 1)) : -1;
  }
</script>

<div class="relative w-full">
  <input
    bind:this={list.trigger}
    class="flex h-10 w-full items-center justify-between rounded-lg bg-zinc-800/80 py-2 pl-3 pr-10 text-peach-200 shadow ring-peach-300 transition-colors placeholder:text-zinc-400 hover:bg-zinc-700/60 focus:outline-none focus:ring-1"
    placeholder="Select an option..."
    autocomplete="off"
    aria-label="Time zone"
    role="combobox"
    aria-autocomplete="list"
    aria-controls={list.id}
    aria-expanded={list.open}
    aria-activedescendant={list.activeOption}
    value={typed ?? label}
    onfocus={(e) => e.currentTarget.select()}
    oninput={handleInput}
    onclick={() => (list.open ? list.hide() : show())}
    onkeydown={handleKeydown}
  />
  <div class="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-peach-200">
    <Icon path={list.open ? chevronUp : chevronDown} class="h-5 w-5" />
  </div>
  {#if list.open}
    <ul
      bind:this={list.menu}
      id={list.id}
      role="listbox"
      aria-label="Time zone"
      class={[
        'absolute left-0 z-20 flex max-h-[300px] w-full flex-col overflow-hidden rounded-lg',
        list.above ? 'bottom-full mb-[5px]' : 'top-full mt-[5px]'
      ]}
      transition:fly={{ duration: 150, y: -5 }}
    >
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions, a11y_mouse_events_have_key_events -->
      <div
        class="flex max-h-full flex-col gap-0 overflow-y-auto bg-zinc-800 px-2 py-2"
        tabindex="0"
        bind:this={scroller}
        onmouseover={handleHover}
        onmouseleave={() => (list.highlighted = -1)}
      >
        {#each shown as zone, i (zone.id)}
          {@const isSelected = zone.id === $selected}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <li
            id={list.optionId(i)}
            role="option"
            aria-selected={isSelected}
            data-selected={isSelected ? '' : undefined}
            data-highlighted={i === list.highlighted ? '' : undefined}
            class="group flex shrink-0 cursor-pointer scroll-my-2 items-baseline gap-2 rounded-lg px-2 py-1.5 text-white transition-colors duration-150 ease-out hover:bg-zinc-700/60 data-[highlighted]:bg-zinc-700/60 data-[selected]:bg-peach-200 data-[selected]:text-peach-900"
            onclick={() => choose(zone.id)}
          >
            <span
              class="w-[4.25rem] shrink-0 text-sm tabular-nums text-zinc-400 group-data-[selected]:text-peach-900"
              data-testid="tz-offset">{zone.offsetLabel}</span
            >
            <span class="max-w-[calc(100%-4.75rem)] shrink-0 truncate">{zone.city}</span>
            <span
              class="ml-auto min-w-0 shrink-[99] truncate text-sm text-zinc-400 group-data-[selected]:text-peach-900 max-[359px]:hidden"
              >{zone.name}</span
            >
          </li>
        {:else}
          <li class="px-2 py-1.5 text-zinc-400">No time zone found. Try a city or UTC+1.</li>
        {/each}
      </div>
    </ul>
  {/if}
</div>
