<script lang="ts">
  import type { Snippet } from "svelte";
  import { POP } from "../lib/pop";

  interface Props {
    label: string;
    /** A Tailwind class. */
    width: string;
    onClose: () => void;
    children: Snippet;
  }

  let { label, width, onClose, children }: Props = $props();
  let dialog: HTMLDivElement;

  $effect(() => dialog.focus());
</script>

<div
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}
  class="absolute inset-0 z-50 flex items-center justify-center bg-black/40 p-4 transition-opacity duration-150 starting:opacity-0"
>
  <div
    bind:this={dialog}
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
    class={[
      "flex max-h-[86vh] w-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-xs shadow-2xl outline-none dark:border-zinc-800 dark:bg-zinc-900",
      width,
      POP,
    ]}
  >
    {@render children()}
  </div>
</div>
