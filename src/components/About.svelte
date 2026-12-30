<script lang="ts">
  import icon from "../../src-tauri/icons/128x128.png";
  import { version } from "../../src-tauri/tauri.conf.json";
  import type { WebPage } from "../lib/ipc";
  import HelpDialog from "./HelpDialog.svelte";

  let { onOpenPage, onClose }: { onOpenPage: (page: WebPage) => void; onClose: () => void } =
    $props();
</script>

{#snippet link(label: string, page: WebPage)}
  <button
    type="button"
    onclick={() => onOpenPage(page)}
    class="font-medium underline decoration-zinc-300 underline-offset-2 hover:decoration-current dark:decoration-zinc-600"
  >
    {label}
  </button>
{/snippet}

<HelpDialog label="About JazzPad" width="max-w-sm" {onClose}>
  <div class="flex flex-col items-center px-6 pt-6 pb-5 text-center">
    <img src={icon} alt="" draggable="false" class="size-20" />
    <h2 class="mt-3 text-xl font-semibold tracking-tight">JazzPad</h2>
    <p class="mt-0.5 text-zinc-500 dark:text-zinc-400">Version {version}</p>
    <p class="mt-2.5 leading-relaxed text-zinc-600 dark:text-zinc-300">
      A simple text and script editor for Windows. Built with Tauri, Rust and Svelte.
    </p>
  </div>
  <div class="flex items-center gap-4 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
    {@render link("Report a bug", "issues")}
    {@render link("GitHub", "repository")}
    <button
      type="button"
      onclick={onClose}
      class="ml-auto rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
    >
      Close
    </button>
  </div>
</HelpDialog>
