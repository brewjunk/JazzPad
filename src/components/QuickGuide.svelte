<script lang="ts">
  import type { Menu } from "../lib/commands";
  import HelpDialog from "./HelpDialog.svelte";

  let { menus, onClose }: { menus: Menu[]; onClose: () => void } = $props();

  const TIPS = [
    "Drag files from Explorer onto the window to open them as tabs.",
    "Click the language, position or line endings at the bottom to change them.",
    "Turn on Diff, then pick two tabs: the first goes on the left, the second on the right. Esc leaves.",
    "Check looks for mistakes in the syntax. It reads your code and never runs it. F8 goes to the next problem.",
    "Hold Ctrl and turn the mouse wheel to make the text larger or smaller.",
    "Click a tab with the middle mouse button to close it.",
    "Your tabs come back next time, and unsaved text is recovered after a crash.",
  ];
  const HEADING = "mb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400";
</script>

<HelpDialog label="Quick guide" width="max-w-2xl" {onClose}>
  <div class="border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
    <h2 class="text-sm font-semibold">Quick guide</h2>
    <p class="text-zinc-500 dark:text-zinc-400">Every command and its shortcut, and a few tips.</p>
  </div>
  <div class="overflow-y-auto px-5 py-4">
    <section class="mb-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
      <h3 class="font-semibold">Tips</h3>
      <ul class="mt-1.5 list-disc space-y-1 pl-4 text-zinc-600 dark:text-zinc-300">
        {#each TIPS as tip (tip)}
          <li>{tip}</li>
        {/each}
      </ul>
    </section>
    <div class="gap-x-8 sm:columns-2">
      {#each menus as { name, groups } (name)}
        <section class="mb-4 break-inside-avoid">
          <h3 class={HEADING}>{name}</h3>
          <dl>
            {#each groups.flat() as { label, shortcut } (shortcut)}
              <div class="flex justify-between gap-4 border-b border-zinc-100 py-1 dark:border-zinc-800/80">
                <dt>{label}</dt>
                <dd class="shrink-0"><kbd class="font-sans text-zinc-500 dark:text-zinc-400">{shortcut}</kbd></dd>
              </div>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
  </div>
  <div class="flex justify-end border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
    <button
      type="button"
      onclick={onClose}
      class="rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
    >
      Done
    </button>
  </div>
</HelpDialog>
