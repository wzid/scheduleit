<script lang="ts">
  import Header from '$lib/components/Header.svelte';
  import Footer from '$lib/components/Footer.svelte';
  import { onNavigate } from '$app/navigation';
  import { onMount } from 'svelte';

  import '../app.css';

  interface Props {
    children?: import('svelte').Snippet;
  }

  let { children }: Props = $props();

  onMount(() => {
    // lets tests wait until the page is interactive
    document.documentElement.dataset.hydrated = 'true';
    // clicks from before that, see app.html
    const { earlyClicks } = window;
    window.earlyClicks = undefined;
    earlyClicks?.forEach((button) => button.click());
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

<div class="flex min-h-screen flex-col px-4 md:container">
  <Header />
  {@render children?.()}
  <Footer />
</div>
