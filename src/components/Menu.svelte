<script lang="ts">
  import type { Command } from "../lib/commands";

  let { commands, onClosed }: { commands: Command[]; onClosed: () => void } = $props();
  let isOpen = $state(false);
  let root: HTMLDivElement;

  function close() {
    isOpen = false;
    onClosed();
  }

  function moveOrClose(event: KeyboardEvent) {
    if (!isOpen) return;
    if (event.key === "Escape") close();
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const items = [...root.querySelectorAll<HTMLElement>("[role=menuitem]:enabled")];
      const step = event.key === "ArrowDown" ? 1 : -1;
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = current < 0 ? (step > 0 ? 0 : -1) : (current + step) % items.length;
      items.at(next)?.focus();
    } else return;
    event.preventDefault();
  }
</script>

<svelte:window
  onpointerdown={(event) => {
    if (isOpen && !root.contains(event.target as Node)) isOpen = false;
  }}
/>

<div bind:this={root} onkeydown={moveOrClose} role="presentation" class="relative">
  <button
    type="button"
    aria-haspopup="menu"
    aria-expanded={isOpen}
    onclick={() => (isOpen = !isOpen)}
    class={[
      "rounded px-2.5 py-1 font-medium transition-colors",
      isOpen ? "bg-zinc-200/90 dark:bg-zinc-800" : "hover:bg-zinc-200/70 dark:hover:bg-zinc-800",
    ]}
  >
    Menu
  </button>
  {#if isOpen}
    <div
      role="menu"
      class="absolute top-full left-0 z-40 mt-1 max-h-[calc(100vh-4rem)] w-64 overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
    >
      {#each commands as { label, shortcut, isDisabled, run } (label)}
        <button
          type="button"
          role="menuitem"
          disabled={isDisabled}
          onclick={() => {
            close();
            run();
          }}
          class="flex w-full justify-between px-3 py-1.5 text-left focus:bg-zinc-100 focus:outline-none enabled:hover:bg-zinc-100 disabled:opacity-35 dark:focus:bg-zinc-800 dark:enabled:hover:bg-zinc-800"
        >
          {label}
          <kbd class="font-sans text-zinc-500 dark:text-zinc-400">{shortcut}</kbd>
        </button>
      {/each}
    </div>
  {/if}
</div>
