<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";
  import { MOST_COUNTED, queryOf, type Search } from "../lib/search";
  import type { Workspace } from "../lib/workspace.svelte";
  import FloatingBar from "./FloatingBar.svelte";

  let { workspace, file }: { workspace: Workspace; file: OpenFile } = $props();
  let input: HTMLInputElement;
  const search = $derived(workspace.search);
  const query = $derived(queryOf(search));
  const matches = $derived(file.matchesOf(query));
  const current = $derived(
    matches?.findIndex(({ from, to }) => from === file.selected.from && to === file.selected.to) ?? -1,
  );
  const count = $derived.by(() => {
    if (!query.valid || matches === null) return "";
    if (matches.length === 0) return "No matches";
    const all = matches.length > MOST_COUNTED ? `${MOST_COUNTED}+` : matches.length;
    if (current >= 0) return `${current + 1} of ${all}`;
    return matches.length === 1 ? "1 match" : `${all} matches`;
  });
  const isUseless = $derived(!query.valid || matches?.length === 0);

  $effect(() => {
    // Again each time the user asks for the bar.
    void workspace.barOpened;
    input.focus();
    input.select();
  });

  $effect(() => {
    const shownIn = file;
    shownIn.showMatches(query);
    return () => shownIn.showMatches(null);
  });

  function change(changes: Partial<Search>) {
    workspace.search = { ...search, ...changes };
    file.selectMatch(queryOf(workspace.search));
  }

  /** Enter does `run`, or `withShift`. */
  function onEnter(event: KeyboardEvent, run: () => void, withShift = run) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    (event.shiftKey ? withShift : run)();
  }

  const next = () => file.findNext(query);
  const previous = () => file.findPrevious(query);
  const replace = () => file.replace(query);

  const FIELD =
    "min-w-0 flex-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-1 outline-none focus:border-zinc-400 aria-invalid:border-red-500 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-500";
  const SMALL_BUTTON =
    "rounded px-1.5 py-1 text-zinc-600 hover:bg-zinc-100 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-zinc-800";
  const BUTTON =
    "rounded border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800";
</script>

{#snippet option(name: "matchCase" | "wholeWord" | "regexp", label: string, sign: string)}
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={search[name]}
    onclick={() => change({ [name]: !search[name] })}
    class={[
      "rounded px-1.5 py-1 text-[11px] font-medium",
      search[name]
        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
      name === "wholeWord" && "underline underline-offset-2",
    ]}
  >
    {sign}
  </button>
{/snippet}

<FloatingBar label="Find and replace">
  <div class="flex items-center gap-1">
    <input
      bind:this={input}
      type="text"
      aria-label="Find"
      aria-invalid={search.text !== "" && !query.valid}
      placeholder="Find…"
      spellcheck="false"
      value={search.text}
      oninput={({ currentTarget }) => change({ text: currentTarget.value })}
      onkeydown={(event) => onEnter(event, next, previous)}
      class={FIELD}
    />
    {@render option("matchCase", "Match case", "Aa")}
    {@render option("wholeWord", "Whole word", "ab")}
    {@render option("regexp", "Regular expression", ".*")}
    <button
      type="button"
      aria-label="Previous match"
      disabled={isUseless}
      onclick={previous}
      class={SMALL_BUTTON}
    >
      &#x2191;
    </button>
    <button
      type="button"
      aria-label="Next match"
      disabled={isUseless}
      onclick={next}
      class={SMALL_BUTTON}
    >
      &#x2193;
    </button>
    <button
      type="button"
      aria-label="Close find bar"
      onclick={workspace.closeBar}
      class={SMALL_BUTTON}
    >
      &#x2715;
    </button>
  </div>
  {#if workspace.bar === "replace"}
    <div class="flex items-center gap-1">
      <input
        type="text"
        aria-label="Replace with"
        placeholder={search.regexp ? "Replace with… ($1 is a group, \\n a new line)" : "Replace with…"}
        spellcheck="false"
        value={search.replacement}
        oninput={({ currentTarget }) => {
          workspace.search = { ...search, replacement: currentTarget.value };
        }}
        onkeydown={(event) => onEnter(event, replace)}
        class={FIELD}
      />
      <button type="button" disabled={isUseless} onclick={replace} class={BUTTON}>Replace</button>
      <button
        type="button"
        disabled={isUseless}
        onclick={() => file.replaceAll(query)}
        class={BUTTON}
      >
        Replace all
      </button>
    </div>
  {/if}
  {#if search.text !== "" && (count || !query.valid)}
    <p
      role="status"
      class={[
        "px-1 text-[11px] tabular-nums",
        query.valid ? "text-zinc-500 dark:text-zinc-400" : "text-red-700 dark:text-red-400",
      ]}
    >
      {query.valid ? count : "This is not a valid regular expression."}
    </p>
  {/if}
</FloatingBar>
