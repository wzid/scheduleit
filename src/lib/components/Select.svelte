<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import { check, chevronDown } from '$lib/icons';
  import { fly } from 'svelte/transition';
  import type { Writable } from 'svelte/store';
  import { Listbox } from './listbox.svelte';

  interface Props {
    /** Heading above the options; also the accessible name. */
    title: string;
    options: string[];
    selected: Writable<string>;
  }

  let { title, options, selected }: Props = $props();

  const uid = $props.id();
  const list = new Listbox(uid);

  function choose(option: string) {
    $selected = option;
    list.hide();
  }

  function handleKeydown(e: KeyboardEvent) {
    // Leave every other key alone, Tab above all: it has to move focus on
    if (e.key === 'Tab') list.hide();
    const index = options.indexOf($selected);
    if (e.key === 'ArrowDown') {
      $selected = options[(index + 1) % options.length];
    } else if (e.key === 'ArrowUp') {
      $selected = options[(index - 1 + options.length) % options.length];
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (list.open) list.hide();
      else list.show(index);
    } else {
      return;
    }
    e.preventDefault(); // no page scroll, no click
  }
</script>

<div class="relative flex flex-col gap-1">
  <button
    bind:this={list.trigger}
    class="flex h-10 min-w-[150px] items-center justify-between rounded-lg bg-zinc-800/80 px-3 py-2 text-peach-200 shadow ring-peach-300 transition-colors hover:bg-zinc-700/60 focus:outline-none focus:ring-1"
    type="button"
    aria-label="{title}: {$selected}"
    role="combobox"
    aria-autocomplete="list"
    aria-controls={list.id}
    aria-expanded={list.open}
    aria-activedescendant={list.activeOption}
    onclick={() => {
      list.trigger?.focus(); // Safari does not focus a clicked button
      if (list.open) list.hide();
      else list.show(options.indexOf($selected));
    }}
    onkeydown={handleKeydown}
  >
    {$selected}
    <Icon path={chevronDown} class="h-5 w-5" />
  </button>
  {#if list.open}
    <div
      bind:this={list.menu}
      id={list.id}
      role="listbox"
      aria-label={title}
      class={[
        'absolute left-0 z-20 flex max-h-[250px] w-full flex-col overflow-hidden rounded-lg shadow-xl',
        list.above ? 'bottom-full mb-[5px]' : 'top-full mt-[5px]'
      ]}
      transition:fly={{ duration: 150, y: -10 }}
    >
      <div
        class="fix-scrollbar flex max-h-full flex-col gap-0 overflow-y-auto bg-zinc-800 p-1 focus:!ring-0"
      >
        <div class="py-1 pl-4 pr-4 font-semibold capitalize text-white">{title}</div>
        {#each options as option, i}
          {@const isSelected = option === $selected}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div
            id={list.optionId(i)}
            role="option"
            tabindex="-1"
            aria-selected={isSelected}
            class={[
              'relative cursor-pointer whitespace-nowrap rounded-lg py-1 pl-7 pr-4 transition-colors duration-150 ease-out hover:bg-zinc-700/60 hover:text-peach-200 focus:z-10 focus:text-peach-700',
              isSelected ? 'bg-peach-200 text-peach-900' : 'text-white'
            ]}
            onclick={() => choose(option)}
          >
            {#if isSelected}<div class="check"><Icon path={check} class="h-4 w-4" /></div>{/if}
            {option}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style lang="postcss">
  .check {
    position: absolute;
    left: theme(spacing.2);
    top: 50%;
    z-index: theme(zIndex.20);
    translate: 0 calc(-50% + 1px);
    color: theme(colors.peach.500);
  }

  .fix-scrollbar {
    scrollbar-width: thin;
    scrollbar-color: theme(colors.zinc.500) theme(colors.zinc.800);
  }

  .fix-scrollbar::-webkit-scrollbar-track {
    border: orange 1;
    border-radius: 10rem;
  }

  /* Works on Chrome, Edge, and Safari */
  .fix-scrollbar::-webkit-scrollbar {
    width: 0.5rem;
    height: 0.5rem;
  }

  .fix-scrollbar::-webkit-scrollbar-track {
    background: theme(colors.zinc.800);
  }

  .fix-scrollbar::-webkit-scrollbar-thumb {
    background-color: theme(colors.zinc.500);
    border: 1px solid theme(colors.zinc.800);
    border-radius: 6px;
  }
</style>
