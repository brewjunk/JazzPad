<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import Editor from "./components/Editor.svelte";
  import QuestionDialog from "./components/QuestionDialog.svelte";
  import Titlebar from "./components/Titlebar.svelte";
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

  /** Windows decides until the user picks a theme. The style sheet follows the same query. */
  const dark = new MediaQuery("prefers-color-scheme: dark");
  const otherTheme = $derived(dark.current ? "light" : "dark");

  const commands: Command[] = $derived([
    { label: "New", shortcut: "Ctrl+N", run: workspace.newFile },
    { label: "Open…", shortcut: "Ctrl+O", run: workspace.open },
    { label: "Save", shortcut: "Ctrl+S", run: workspace.save },
    { label: "Save as…", shortcut: "Ctrl+Shift+S", run: workspace.saveAs },
    { label: "Close tab", shortcut: "Ctrl+W", run: () => workspace.close(workspace.file) },
    { label: "Next tab", shortcut: "Ctrl+Tab", run: () => workspace.selectNext(1) },
    { label: "Previous tab", shortcut: "Ctrl+Shift+Tab", run: () => workspace.selectNext(-1) },
    {
      label: otherTheme === "dark" ? "Dark theme" : "Light theme",
      shortcut: "Ctrl+Shift+L",
      run: () => workspace.setTheme(otherTheme),
    },
  ]);

  /** The web view would reload the page, and lose the text, or print it. */
  const BLOCKED = ["F5", "Ctrl+F5", "Shift+F5", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+P"];

  function handleKey(event: KeyboardEvent) {
    const shortcut = shortcutOf(event);
    const command = commands.find((command) => command.shortcut === shortcut);
    if (!command && !BLOCKED.includes(shortcut)) return;
    event.preventDefault();
    if (!event.repeat && !workspace.question) command?.run();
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
  <Titlebar {ipc} {workspace} {commands} />
  <Editor file={workspace.file} />
</main>

{#if workspace.question}
  {#key workspace.question}
    <QuestionDialog question={workspace.question} />
  {/key}
{/if}
