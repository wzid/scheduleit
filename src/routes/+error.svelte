<script lang="ts">
  import { page } from '$app/state';
  import Meta from '$lib/components/Meta.svelte';

  const missingEvent = $derived(page.status === 404 && page.url.pathname.startsWith('/e/'));
  const title = $derived(
    missingEvent
      ? "This event doesn't exist"
      : page.status === 404
        ? "This page doesn't exist"
        : 'Something went wrong'
  );
</script>

<Meta {title} />

<div class="flex flex-col items-center py-12 text-center">
  <h1 class="text-balance text-3xl">{title}</h1>
  <p class="text-balance pb-6 pt-2 text-zinc-400">
    {#if missingEvent}
      Check the link, or create a new event.
    {:else if page.status === 404}
      Check the address, or create a new event.
    {:else}
      Reload the page to try again.
    {/if}
  </p>
  <a
    href="/"
    class="inline-flex items-center justify-center rounded-xl bg-peach-200 px-4 py-2 text-sm font-semibold text-peach-900 shadow transition-all hover:bg-peach-200/80 active:scale-90"
  >
    Create event
  </a>
</div>
