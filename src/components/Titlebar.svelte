<script lang="ts">
  import icon from "../../src-tauri/icons/128x128.png";
  import type { Menu } from "../lib/commands";
  import type { Ipc } from "../lib/ipc";
  import type { Workspace } from "../lib/workspace.svelte";
  import CheckButton from "./CheckButton.svelte";
  import DiffSwitch from "./DiffSwitch.svelte";
  import MenuBar from "./MenuBar.svelte";
  import Tabs from "./Tabs.svelte";

  let { ipc, workspace, menus }: { ipc: Ipc; workspace: Workspace; menus: Menu[] } = $props();
</script>

{#snippet windowButton(label: string, sign: string, onclick: () => void, hover: string)}
  <button
    type="button"
    tabindex="-1"
    aria-label={label}
    {onclick}
    class={["rounded px-2 py-1 text-zinc-600 dark:text-zinc-300", hover]}
  >
    {sign}
  </button>
{/snippet}

<header
  data-tauri-drag-region
  class="relative z-40 flex h-10 shrink-0 items-center border-b border-zinc-200 bg-zinc-50 px-2 select-none dark:border-zinc-800 dark:bg-zinc-900"
>
  <img src={icon} alt="" draggable="false" class="pointer-events-none mr-1.5 size-6 shrink-0" />
  <MenuBar {menus} onClosed={() => workspace.file.focus()} />
  <div data-tauri-drag-region class="flex h-full min-w-0 flex-1 items-end justify-center px-3">
    <Tabs
      files={workspace.files}
      active={workspace.file}
      onSelect={workspace.select}
      onClose={workspace.close}
    />
  </div>
  <CheckButton {workspace} />
  <DiffSwitch {workspace} />
  <div class="mx-1.5 h-4 shrink-0 border-l border-zinc-300 dark:border-zinc-700"></div>
  {#each [["Minimize", "\u2212", ipc.minimizeWindow], ["Maximize", "\u25a1", ipc.toggleMaximizeWindow]] as const as [label, sign, run] (label)}
    {@render windowButton(label, sign, run, "hover:bg-zinc-200/70 dark:hover:bg-zinc-800")}
  {/each}
  {@render windowButton("Close", "\u2715", ipc.closeWindow, "hover:bg-red-500 hover:text-white dark:hover:bg-red-600")}
</header>
