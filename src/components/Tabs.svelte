<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";

  interface Props {
    files: OpenFile[];
    active: OpenFile;
    onSelect: (file: OpenFile) => void;
    onClose: (file: OpenFile) => void;
  }

  let { files, active, onSelect, onClose }: Props = $props();
  let list: HTMLDivElement;

  $effect(() => {
    const tab = list.children[files.indexOf(active)];
    // jsdom does not have this.
    tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });
</script>

<div
  bind:this={list}
  role="tablist"
  aria-label="Open files"
  class="flex h-full max-w-full items-end gap-1 overflow-x-auto pt-1.5 [scrollbar-width:none]"
>
  {#each files as file (file)}
    <div
      role="presentation"
      onmousedown={(event) => {
        // The web view would start scrolling.
        if (event.button === 1) event.preventDefault();
      }}
      onauxclick={(event) => {
        if (event.button === 1) onClose(file);
      }}
      class={[
        "flex h-8 max-w-[26rem] min-w-24 shrink items-center rounded-t-md border border-b-0 px-2 transition-colors",
        file === active
          ? "border-zinc-300 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          : "border-zinc-200/80 bg-zinc-200/55 text-zinc-600 hover:bg-zinc-200/90 dark:border-zinc-800 dark:bg-zinc-800/45 dark:text-zinc-400 dark:hover:bg-zinc-800/80",
      ]}
    >
      <button
        type="button"
        role="tab"
        aria-selected={file === active}
        title={file.place?.path ?? file.name}
        onclick={() => onSelect(file)}
        class="flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-1 text-left font-medium"
      >
        <span class="truncate">{file.name}</span>
        {#if file.modified}
          <span role="img" aria-label="Unsaved changes" class="shrink-0 text-amber-500">●</span>
        {/if}
      </button>
      <button
        type="button"
        tabindex="-1"
        aria-label={`Close ${file.name}`}
        onclick={() => onClose(file)}
        class="ml-0.5 rounded p-0.5 text-[10px] leading-none text-zinc-400 hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
      >
        &#x2715;
      </button>
    </div>
  {/each}
</div>
