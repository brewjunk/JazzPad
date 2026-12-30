<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    children: Snippet;
  }

  let { label, children }: Props = $props();
</script>

<div
  role="region"
  aria-label={label}
  class="absolute top-3 right-4 z-20 flex w-96 max-w-[calc(100%-2rem)] flex-col gap-1.5 rounded-lg border border-zinc-200 bg-white/95 p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900/95"
>
  {@render children()}
</div>
