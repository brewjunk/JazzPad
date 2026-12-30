<script lang="ts">
  import { tick } from "svelte";
  import type { Menu } from "../lib/commands";
  import { POP } from "../lib/pop";

  let { menus, onClosed }: { menus: Menu[]; onClosed: () => void } = $props();
  /** The name of the open menu. */
  let open = $state<string | null>(null);
  /** The menu that opened by pointing at it. The click that may follow must not close it again. */
  let pointedAt: string | null = null;
  let root: HTMLDivElement;

  function close() {
    open = null;
    onClosed();
  }

  const items = () => [...root.querySelectorAll<HTMLElement>("[role=menuitem]:enabled")];

  async function move(event: KeyboardEvent) {
    if (open === null) return;
    const { key } = event;
    if (key === "Escape") close();
    else if (key === "ArrowDown" || key === "ArrowUp") {
      const all = items();
      const step = key === "ArrowDown" ? 1 : -1;
      const current = all.indexOf(document.activeElement as HTMLElement);
      const next = current < 0 ? (step > 0 ? 0 : -1) : (current + step) % all.length;
      all.at(next)?.focus();
    } else if (key === "ArrowRight" || key === "ArrowLeft") {
      const step = key === "ArrowRight" ? 1 : -1;
      const current = menus.findIndex(({ name }) => name === open);
      open = menus[(current + step + menus.length) % menus.length].name;
      void tick().then(() => items()[0]?.focus());
    } else return;
    event.preventDefault();
  }
</script>

<svelte:window
  onpointerdown={(event) => {
    if (open !== null && !root.contains(event.target as Node)) open = null;
  }}
/>

<div bind:this={root} onkeydown={move} role="presentation" class="flex shrink-0">
  {#each menus as { name, groups } (name)}
    <div class="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open === name}
        onclick={() => {
          open = open === name && pointedAt !== name ? null : name;
          pointedAt = null;
        }}
        onmouseenter={() => {
          // Once one menu is open, pointing at another is enough.
          if (open === null || open === name) return;
          open = name;
          pointedAt = name;
        }}
        class={[
          "rounded px-2 py-1 font-medium transition-colors",
          open === name
            ? "bg-zinc-200/90 dark:bg-zinc-800"
            : "hover:bg-zinc-200/70 dark:hover:bg-zinc-800",
        ]}
      >
        {name}
      </button>
      {#if open === name}
        <div
          role="menu"
          aria-label={name}
          class={[
            "absolute top-full left-0 z-40 mt-1 max-h-[calc(100vh-4rem)] w-64 origin-top-left overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900",
            POP,
          ]}
        >
          {#each groups as group, index (index)}
            {#if index > 0}
              <div role="separator" class="my-1 border-t border-zinc-200 dark:border-zinc-800"></div>
            {/if}
            {#each group as { label, shortcut, isDisabled, run } (shortcut)}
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
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</div>
