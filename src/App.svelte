<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import About from "./components/About.svelte";
  import Editor from "./components/Editor.svelte";
  import DiffView from "./components/DiffView.svelte";
  import FindBar from "./components/FindBar.svelte";
  import GoToLine from "./components/GoToLine.svelte";
  import QuestionDialog from "./components/QuestionDialog.svelte";
  import Problems from "./components/Problems.svelte";
  import QuickGuide from "./components/QuickGuide.svelte";
  import StatusBar from "./components/StatusBar.svelte";
  import Titlebar from "./components/Titlebar.svelte";
  import { type Menu, shortcutOf } from "./lib/commands";
  import type { Ipc } from "./lib/ipc";
  import { nameOfLineEnding } from "./lib/lineEndings";
  import { canCheck, canTidy } from "./lib/syntaxCheck";
  import { Workspace } from "./lib/workspace.svelte";

  let { ipc }: { ipc: Ipc } = $props();
  // The connection to Windows stays the same as long as the app runs.
  // svelte-ignore state_referenced_locally
  const { setTitle, onCloseRequested, onFilesArrive } = ipc;
  // svelte-ignore state_referenced_locally
  const workspace = new Workspace(ipc);
  onCloseRequested(workspace.mayClose);
  void workspace.start();
  onFilesArrive(workspace.openArrived);

  let statusBar = $state<StatusBar>();
  let diffView = $state<DiffView>();
  /** Which window of the Help menu is open. */
  let help = $state<"guide" | "about" | null>(null);
  const closeHelp = () => (help = null);
  const isDiff = $derived(workspace.diff !== null);
  const hasProblems = $derived((workspace.file.check?.problems.length ?? 0) > 0);

  /** Windows decides until the user picks a theme. The style sheet follows the same query. */
  const dark = new MediaQuery("prefers-color-scheme: dark");
  const otherTheme = $derived(dark.current ? "light" : "dark");

  const menus: Menu[] = $derived([
    {
      name: "File",
      groups: [
        [
          { label: "New", shortcut: "Ctrl+N", run: workspace.newFile },
          { label: "Open…", shortcut: "Ctrl+O", run: workspace.open },
          { label: "Save", shortcut: "Ctrl+S", run: workspace.save },
          { label: "Save as…", shortcut: "Ctrl+Shift+S", run: workspace.saveAs },
        ],
        [
          { label: "Close tab", shortcut: "Ctrl+W", run: () => workspace.close(workspace.file) },
          { label: "Close all tabs", shortcut: "Ctrl+Shift+W", run: workspace.closeAll },
        ],
        [{ label: "Close JazzPad…", shortcut: "Ctrl+Q", run: workspace.closeApp }],
      ],
    },
    {
      name: "Edit",
      groups: [
        [
          { label: "Find…", shortcut: "Ctrl+F", isDisabled: isDiff, run: () => workspace.openBar("find") },
          { label: "Find next", shortcut: "F3", isDisabled: isDiff, run: () => workspace.findNext(1) },
          { label: "Find previous", shortcut: "Shift+F3", isDisabled: isDiff, run: () => workspace.findNext(-1) },
          { label: "Replace…", shortcut: "Ctrl+H", isDisabled: isDiff, run: () => workspace.openBar("replace") },
          { label: "Go to line…", shortcut: "Ctrl+G", isDisabled: isDiff, run: () => workspace.openBar("line") },
        ],
        [
          { label: "Language…", shortcut: "Ctrl+M", isDisabled: isDiff, run: () => statusBar?.pickLanguage() },
          {
            label: `Switch line endings to ${nameOfLineEnding(workspace.file.otherLineEnding)}`,
            shortcut: "Ctrl+Shift+E",
            isDisabled: isDiff,
            run: () => workspace.file.switchLineEndings(),
          },
        ],
        [
          {
            label: "Check syntax",
            shortcut: "F7",
            isDisabled: isDiff || !canCheck(workspace.file.language, workspace.file.name),
            run: workspace.checkSyntax,
          },
          { label: "Next problem", shortcut: "F8", isDisabled: isDiff || !hasProblems, run: () => workspace.file.goToNextProblem(1) },
          { label: "Previous problem", shortcut: "Shift+F8", isDisabled: isDiff || !hasProblems, run: () => workspace.file.goToNextProblem(-1) },
          {
            label: "Tidy up JSON",
            shortcut: "Alt+Shift+F",
            isDisabled: isDiff || !canTidy(workspace.file.language),
            run: workspace.tidyUp,
          },
        ],
      ],
    },
    {
      name: "View",
      groups: [
        [
          { label: "Next tab", shortcut: "Ctrl+Tab", run: () => workspace.selectNext(1) },
          { label: "Previous tab", shortcut: "Ctrl+Shift+Tab", run: () => workspace.selectNext(-1) },
        ],
        [
          {
            label: isDiff ? "Leave Diff mode" : "Diff…",
            shortcut: "Ctrl+D",
            isDisabled: workspace.files.length < 2,
            run: workspace.toggleDiff,
          },
          {
            label: "Next change",
            shortcut: "Ctrl+Down",
            isDisabled: !isDiff,
            run: () => diffView?.goToChange(1),
          },
          {
            label: "Previous change",
            shortcut: "Ctrl+Up",
            isDisabled: !isDiff,
            run: () => diffView?.goToChange(-1),
          },
        ],
        [
          {
            label: "Zoom in",
            shortcut: "Ctrl++",
            // The same key without Shift, and with it on other keyboards.
            aliases: ["Ctrl+=", "Ctrl+Shift++"],
            run: () => workspace.changeZoom(1),
          },
          { label: "Zoom out", shortcut: "Ctrl+-", run: () => workspace.changeZoom(-1) },
          { label: "Reset zoom", shortcut: "Ctrl+0", run: workspace.resetZoom },
        ],
        [
          {
            label: workspace.file.wraps ? "Turn word wrap off" : "Turn word wrap on",
            shortcut: "Alt+Z",
            isDisabled: isDiff,
            run: () => workspace.file.toggleWrap(),
          },
          {
            label: otherTheme === "dark" ? "Dark theme" : "Light theme",
            shortcut: "Ctrl+Shift+L",
            run: () => workspace.setTheme(otherTheme),
          },
        ],
      ],
    },
    {
      name: "Help",
      groups: [
        [{ label: "Quick guide", shortcut: "F1", run: () => (help = "guide") }],
        [{ label: "Make default…", shortcut: "Ctrl+Shift+D", run: workspace.makeDefault }],
        [{ label: "About JazzPad", shortcut: "Shift+F1", run: () => (help = "about") }],
      ],
    },
  ]);
  const commands = $derived(menus.flatMap(({ groups }) => groups.flat()));

  /** The web view would reload the page, and lose the text, or print it. */
  const BLOCKED = ["F5", "Ctrl+F5", "Shift+F5", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+P"];

  function handleKey(event: KeyboardEvent) {
    if (event.key === "Escape" && !event.defaultPrevented && !workspace.question) {
      if (help) closeHelp();
      else if (workspace.isPickingDiff) {
        workspace.isPickingDiff = false;
        workspace.file.focus();
      } else if (workspace.diff) workspace.leaveDiff();
      else if (workspace.bar) workspace.closeBar();
      return;
    }
    const shortcut = shortcutOf(event);
    const command = commands.find(
      (command) => command.shortcut === shortcut || command.aliases?.includes(shortcut),
    );
    if (!command && !BLOCKED.includes(shortcut)) return;
    event.preventDefault();
    if (!event.repeat && !workspace.question && !help && !command?.isDisabled) command?.run();
  }

  $effect(() => {
    const { file } = workspace;
    setTitle(`${file.modified ? "● " : ""}${file.name} - JazzPad`);
  });

  $effect(() => {
    if (!workspace.question && !workspace.diff && !help) workspace.file.focus();
  });

  $effect(() => {
    // A tab that comes on screen may have something to ask.
    void workspace.file;
    void workspace.diff;
    void untrack(workspace.checkFiles);
  });

  $effect(() => {
    const timer = setInterval(workspace.checkFiles, 2000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    for (const { version, modified } of workspace.files) void [version, modified];
    untrack(workspace.recovery.noteChange);
  });

  $effect(() => {
    // Again whenever these change.
    void workspace.tabs;
    void workspace.rememberTabs();
  });
</script>

<svelte:window
  onkeydown={handleKey}
  onfocus={workspace.checkFiles}
  oncontextmenu={(event) => {
    // Outside the text, the menu of the web view only offers to reload the page.
    if (!(event.target as Element).closest(".cm-content")) event.preventDefault();
  }}
/>

<main class="flex h-full flex-col text-xs" inert={workspace.question !== null || help !== null}>
  <Titlebar {ipc} {workspace} {menus} />
  {#if workspace.opening}
    <p
      role="status"
      class="truncate border-b border-zinc-200 bg-zinc-50 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900"
    >
      Opening {workspace.opening}… Windows may still be checking it for viruses.
    </p>
  {/if}
  {#if workspace.notice}
    <div
      class="flex items-center justify-between gap-4 border-b border-amber-200 bg-amber-50 px-4 py-2 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
    >
      <p role="status" class="min-w-0 break-words">{workspace.notice}</p>
      <button
        type="button"
        onclick={() => {
          workspace.notice = null;
          workspace.file.focus();
        }}
        class="shrink-0 rounded border border-amber-300 bg-white px-2.5 py-1 font-medium hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:hover:bg-amber-950"
      >
        Dismiss
      </button>
    </div>
  {/if}
  <div
    class="relative min-h-0 flex-1"
    onwheel={(event) => {
      if (!event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      workspace.changeZoom(event.deltaY < 0 ? 1 : -1);
    }}
  >
    <!-- Stays below Diff mode, so that it is as it was afterwards. -->
    <div inert={isDiff} class="h-full">
      <Editor file={workspace.file} zoom={workspace.zoom} />
    </div>
    {#if workspace.diff}
      <DiffView
        bind:this={diffView}
        comparison={workspace.diff}
        zoom={workspace.zoom}
        onClose={workspace.leaveDiff}
      />
    {/if}
    {#if workspace.bar === "line"}
      <GoToLine file={workspace.file} onClose={workspace.closeBar} />
    {:else if workspace.bar}
      <FindBar {workspace} file={workspace.file} />
    {/if}
  </div>
  {#if !isDiff && workspace.file.check}
    <Problems file={workspace.file} check={workspace.file.check} onCheckAgain={workspace.checkSyntax} />
  {/if}
  {#if !isDiff}
    <StatusBar
      bind:this={statusBar}
      file={workspace.file}
      onGoToLine={() => workspace.openBar("line")}
    />
  {/if}
</main>

{#if help}
  <div inert={workspace.question !== null}>
    {#if help === "guide"}
      <QuickGuide {menus} onClose={closeHelp} />
    {:else}
      <About onOpenPage={workspace.openWebPage} onClose={closeHelp} />
    {/if}
  </div>
{/if}

{#if workspace.question}
  {#key workspace.question}
    <QuestionDialog question={workspace.question} />
  {/key}
{/if}
