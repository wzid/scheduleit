<script lang="ts">
  interface Props {
    /** From $lib/icons */
    path: string;
    class?: string;
    strokeWidth?: number;
  }

  let { path, class: className, strokeWidth = 2 }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  class={className}
>
  <path d={path} />
</svg>
