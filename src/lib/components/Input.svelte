<script lang="ts">
  import { cn } from '$lib/utils';

  interface Props {
    title?: string | undefined;
    placeholder: string;
    value: string;
    className?: string | undefined;
    size?: 'md' | 'lg';
    type?: 'text' | 'password';
    /** Spoken name, for fields whose only visible text is the placeholder. */
    label?: string;
    ref?: HTMLInputElement | null;
  }

  let {
    title = undefined,
    placeholder,
    value = $bindable(),
    className = undefined,
    size = 'md',
    type = 'text',
    label = undefined,
    ref = $bindable(null)
  }: Props = $props();

  let sizes = {
    md: 'h-10 text-base',
    lg: 'h-11 text-lg'
  };
</script>

<div class={cn('flex flex-col', className)}>
  {#if title}
    <label class="pb-1 text-white" for="input">{title}</label>
  {/if}
  <input
    bind:value
    bind:this={ref}
    aria-label={label}
    class={cn(
      sizes[size],
      'w-full rounded-lg bg-zinc-800/80 px-3 py-1 text-white ring-peach-300 placeholder:text-zinc-400 focus:ring-1 focus-visible:outline-none'
    )}
    {type}
    {placeholder}
  />
</div>
