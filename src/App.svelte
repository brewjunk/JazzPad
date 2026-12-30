<script lang="ts">
  import Editor from "./components/Editor.svelte";
  import Menu from "./components/Menu.svelte";
  import QuestionDialog from "./components/QuestionDialog.svelte";
  import { type Command, shortcutOf } from "./lib/commands";
  import type { Ipc } from "./lib/ipc";
  import { Workspace } from "./lib/workspace.svelte";

  let { ipc }: { ipc: Ipc } = $props();
  // The connection to Windows stays the same as long as the app runs.
  // svelte-ignore state_referenced_locally
  const { setTitle, onCloseRequested } = ipc;
  // svelte-ignore state_referenced_locally
  const workspace = new Workspace(ipc);
  onCloseRequested(workspace.mayClose);

  const commands: Command[] = [
    { label: "New", shortcut: "Ctrl+N", run: workspace.newFile },
    { label: "Open…", shortcut: "Ctrl+O", run: workspace.open },
    { label: "Save", shortcut: "Ctrl+S", run: workspace.save },
    { label: "Save as…", shortcut: "Ctrl+Shift+S", run: workspace.saveAs },
  ];

  /** The web view would reload the page, and lose the text, or print it. */
  const BLOCKED = ["F5", "Ctrl+F5", "Shift+F5", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+P"];

  function handleKey(event: KeyboardEvent) {
    const shortcut = shortcutOf(event);
    const command = commands.find((command) => command.shortcut === shortcut);
    if (!command && !BLOCKED.includes(shortcut)) return;
    event.preventDefault();
    if (!event.repeat) command?.run();
  }

  $effect(() => {
    const { file } = workspace;
    setTitle(`${file.modified ? "● " : ""}${file.name} - JazzPad`);
  });

  $effect(() => {
    if (!workspace.question) workspace.file.focus();
  });
</script>

<svelte:window
  onkeydown={handleKey}
  oncontextmenu={(event) => {
    // Outside the text, the menu of the web view only offers to reload the page.
    if (!(event.target as Element).closest(".cm-content")) event.preventDefault();
  }}
/>

<main class="flex h-full flex-col text-xs" inert={workspace.question !== null}>
  <div class="flex border-b border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
    <Menu {commands} onClosed={() => workspace.file.focus()} />
  </div>
  {#key workspace.file}
    <Editor file={workspace.file} />
  {/key}
</main>

{#if workspace.question}
  {#key workspace.question}
    <QuestionDialog question={workspace.question} />
  {/key}
{/if}
