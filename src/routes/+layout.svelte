<script lang="ts">
  import { Header, Meta, Footer } from '$lib';
  import { onNavigate } from '$app/navigation';
  import { onMount } from 'svelte';

  import '../app.css';

  interface Props {
    children?: import('svelte').Snippet;
  }

  let { children }: Props = $props();

  // lets tests wait until the page is interactive
  onMount(() => {
    document.documentElement.dataset.hydrated = 'true';
  });

  onNavigate((navigation) => {
    if (!document.startViewTransition) {
      return;
    }

    return new Promise((resolve) => {
      document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
      });
    });
  });
</script>

<Meta />

<div class="flex min-h-screen flex-col px-4 md:container">
  <Header />
  {@render children?.()}
  <Footer />
</div>
