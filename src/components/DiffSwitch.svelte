<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";
  import { POP } from "../lib/pop";
  import type { Workspace } from "../lib/workspace.svelte";

  let { workspace }: { workspace: Workspace } = $props();
  let root: HTMLDivElement;
  let list = $state<HTMLDivElement>();
  /** The tab for the left side. Picking another one starts Diff mode. */
  let first = $state.raw<OpenFile | null>(null);
  const isOn = $derived(workspace.diff !== null || workspace.isPickingDiff);
  const canCompare = $derived(workspace.files.length > 1);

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

{#snippet slot(side: string, file: OpenFile | null, isNext: boolean, colours: string)}
  <div
    class={[
      "min-w-0 flex-1 rounded-md border px-2.5 py-1.5 transition-colors duration-200",
      file
        ? colours
        : isNext
          ? "border-dashed border-zinc-500 dark:border-zinc-400"
          : "border-dashed border-zinc-300 opacity-60 dark:border-zinc-700",
    ]}
  >
    <p class="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
      {side}
    </p>
    <p class="truncate font-medium">{file?.name ?? (isNext ? "Pick a tab" : "\u2013")}</p>
  </div>
{/snippet}

<div bind:this={root} class="relative shrink-0">
  <button
    type="button"
    role="switch"
    aria-label="Diff"
    aria-checked={isOn}
    title={canCompare ? "Compare two open tabs (Ctrl+D)" : "Open a second tab to compare"}
    disabled={!canCompare}
    onclick={workspace.toggleDiff}
    class="flex items-center gap-1.5 rounded-full px-2 py-1 font-medium transition-colors enabled:hover:bg-zinc-200/70 disabled:opacity-35 dark:enabled:hover:bg-zinc-800"
  >
    <span class="max-sm:hidden">Diff</span>
    <span
      class={[
        "inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors duration-200",
        isOn ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700",
      ]}
    >
      <span
        class={[
          "size-2.5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none",
          isOn ? "translate-x-3" : "translate-x-0.5",
        ]}
      ></span>
    </span>
  </button>
  {#if workspace.isPickingDiff}
    <div
      class={[
        "absolute top-full right-0 z-40 mt-1.5 w-88 origin-top-right overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900",
        POP,
      ]}
    >
      <div class="flex items-center gap-2 px-3 pt-3">
        {@render slot("Left", first, first === null, "border-transparent bg-(--removed)")}
        <span aria-hidden="true" class="shrink-0 text-zinc-400">&#x2192;</span>
        {@render slot("Right", null, first !== null, "border-transparent bg-(--added)")}
      </div>
      <p role="status" class="px-3 pt-2 pb-1.5 text-zinc-500 dark:text-zinc-400">
        {first ? "Now pick the tab for the right side." : "Pick the tab for the left side."}
      </p>
      <div
        bind:this={list}
        role="group"
        aria-label="Tabs to compare"
        class="max-h-[min(20rem,calc(100vh-12rem))] overflow-y-auto border-t border-zinc-200 p-1 dark:border-zinc-800"
      >
        {#each workspace.files as file (file)}
          <button
            type="button"
            aria-pressed={file === first}
            title={file.place?.path}
            onclick={() => pick(file)}
            class={[
              "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors focus:outline-none",
              file === first
                ? "bg-(--removed)"
                : "hover:bg-zinc-100 focus:bg-zinc-100 dark:hover:bg-zinc-800 dark:focus:bg-zinc-800",
            ]}
          >
            <span class="max-w-40 shrink-0 truncate font-medium">{file.name}</span>
            <span class="min-w-0 flex-1 truncate text-zinc-500 dark:text-zinc-400">
              {file.place?.path ?? ""}
            </span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>
