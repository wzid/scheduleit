<script lang="ts">
  import { tick } from 'svelte';
  import { createCombobox, melt, type CreateComboboxProps } from '@melt-ui/svelte';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ChevronUpIcon from '@lucide/svelte/icons/chevron-up';
  import { fly } from 'svelte/transition';
  import { findTimeZones, listTimeZones, timeZoneLabel } from '$lib/time/zones';

  interface Props {
    /** IANA names to choose from */
    timeZones: string[];
    selected: CreateComboboxProps<string>['selected'];
  }

  let { timeZones, selected }: Props = $props();

  const {
    elements: { menu, input, option },
    states: { open, inputValue, touchedInput, selected: selectedOption }
  } = createCombobox<string>({ selected, forceVisible: true });

  $effect(() => {
    if (!$open) $inputValue = $selectedOption ? timeZoneLabel($selectedOption.value) : '';
  });

  // Names and offsets of 400+ zones take a moment to look up, so wait until the list is needed.
  let everOpened = $state(false);
  const zones = $derived(everOpened ? listTimeZones(timeZones) : []);
  const shown = $derived($touchedInput ? findTimeZones(zones, $inputValue) : zones);

  let list = $state<HTMLElement>();
  $effect(() => {
    if ($touchedInput && $inputValue && list) list.scrollTop = 0; // show the best matches
  });
  $effect(() => {
    if (!$open) return;
    everOpened = true;
    // start at the chosen zone instead of the top of the list
    tick().then(() => {
      const chosen = list?.querySelector('[data-selected]');
      if (!list || !chosen) return;
      const above = chosen.getBoundingClientRect().top - list.getBoundingClientRect().top;
      list.scrollTop += above - (list.clientHeight - chosen.clientHeight) / 2;
    });
  });
</script>

<div class="relative w-full">
  <input
    class="flex h-10 w-full items-center justify-between rounded-lg bg-zinc-800/80 py-2 pl-3 pr-10 text-peach-200 shadow ring-peach-300 transition-colors placeholder:text-zinc-400 hover:bg-zinc-700/60 focus:outline-none focus:ring-1"
    placeholder="Select an option..."
    aria-label="Time zone"
    onfocus={(e) => e.currentTarget.select()}
    use:melt={$input}
  />
  <div class="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-peach-200">
    {#if $open}
      <ChevronUpIcon class="h-5 w-5" />
    {:else}
      <ChevronDownIcon class="h-5 w-5" />
    {/if}
  </div>
</div>
{#if $open}
  <ul
    class="z-10 flex max-h-[300px] flex-col overflow-hidden rounded-lg"
    transition:fly={{ duration: 150, y: -5 }}
    use:melt={$menu}
  >
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="flex max-h-full flex-col gap-0 overflow-y-auto bg-zinc-800 px-2 py-2"
      tabindex="0"
      bind:this={list}
    >
      {#each shown as zone (zone.id)}
        <li
          class="group flex shrink-0 cursor-pointer scroll-my-2 items-baseline gap-2 rounded-lg px-2 py-1.5 text-white transition-colors duration-150 ease-out hover:bg-zinc-700/60 data-[highlighted]:bg-zinc-700/60 data-[selected]:bg-peach-200 data-[selected]:text-peach-900"
          use:melt={$option({ value: zone.id, label: zone.label })}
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
