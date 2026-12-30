<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";
  import type { Workspace } from "../lib/workspace.svelte";

  let { workspace }: { workspace: Workspace } = $props();
  let root: HTMLDivElement;
  let list = $state<HTMLDivElement>();
  /** The tab for the left side. Picking another one starts Diff mode. */
  let first = $state.raw<OpenFile | null>(null);

  $effect(() => {
    if (!workspace.isPickingDiff) first = null;
    else list?.querySelector("button")?.focus();
  });

  function pick(file: OpenFile) {
    if (first === file) first = null;
    else if (first === null) first = file;
    else workspace.compare(first, file);
  }
</script>

<svelte:window
  onpointerdown={(event) => {
    if (!root.contains(event.target as Node)) workspace.isPickingDiff = false;
  }}
/>

<div bind:this={root} class="relative">
  <button
    type="button"
    title="Compare two open tabs"
    aria-pressed={workspace.diff !== null}
    aria-expanded={workspace.isPickingDiff}
    disabled={workspace.files.length < 2}
    onclick={workspace.toggleDiff}
    class={[
      "rounded px-2.5 py-1 font-medium transition-colors disabled:opacity-35",
      workspace.diff || workspace.isPickingDiff
        ? "bg-zinc-200/90 dark:bg-zinc-800"
        : "enabled:hover:bg-zinc-200/70 dark:enabled:hover:bg-zinc-800",
    ]}
  >
    Diff
  </button>
  {#if workspace.isPickingDiff}
    <div
      bind:this={list}
      role="group"
      aria-label="Tabs to compare"
      class="absolute top-full left-0 z-40 mt-1 max-h-[calc(100vh-4rem)] w-80 overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
    >
      <p class="px-3 py-1.5 text-zinc-500 dark:text-zinc-400">
        {first ? "Now pick the tab for the right side." : "Pick the tab for the left side."}
      </p>
      {#each workspace.files as file (file)}
        <button
          type="button"
          aria-pressed={file === first}
          title={file.place?.path}
          onclick={() => pick(file)}
          class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none dark:hover:bg-zinc-800 dark:focus:bg-zinc-800"
        >
          <span class="max-w-40 shrink-0 truncate font-medium">{file.name}</span>
          <span class="min-w-0 flex-1 truncate text-zinc-500 dark:text-zinc-400">
            {file.place?.path ?? ""}
          </span>
          {#if file === first}
            <span class="shrink-0 rounded bg-zinc-200 px-1.5 dark:bg-zinc-700">Left</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>
