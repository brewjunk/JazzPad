<script lang="ts">
  import { canCheck } from "../lib/syntaxCheck";
  import type { Workspace } from "../lib/workspace.svelte";

  let { workspace }: { workspace: Workspace } = $props();
  const file = $derived(workspace.file);
  const isPossible = $derived(workspace.diff === null && canCheck(file.language, file.name));
  const count = $derived(file.isCheckFresh ? (file.check?.problems.length ?? 0) : 0);
  /** A note without problems may mean that nothing was checked, which the panel explains. */
  const isClean = $derived(file.isCheckFresh && count === 0 && !file.check?.isSkipped);
  const verdict = $derived.by(() => {
    if (file.isChecking) return "Checking…";
    if (count > 0) return count === 1 ? "1 problem found" : `${count} problems found`;
    return isClean ? "No problems found" : "";
  });
  const title = $derived.by(() => {
    if (isPossible) return verdict || "Look for mistakes in the syntax (F7)";
    return file.language ? `JazzPad cannot check ${file.language.name}` : "Plain text has no syntax to check";
  });
</script>

<button
  type="button"
  aria-label="Check syntax"
  {title}
  disabled={!isPossible}
  onclick={workspace.checkSyntax}
  class="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 font-medium transition-colors enabled:hover:bg-zinc-200/70 disabled:opacity-35 dark:enabled:hover:bg-zinc-800"
>
  <span class="max-sm:hidden">Check</span>
  {#if file.isChecking}
    <span
      class="size-4 rounded-full border-2 border-zinc-300 border-t-zinc-600 motion-safe:animate-spin dark:border-zinc-700 dark:border-t-zinc-300"
    ></span>
  {:else if count > 0}
    <span
      class="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white tabular-nums transition duration-200 starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
    >
      {count > 99 ? "99+" : count}
    </span>
  {:else}
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={[
        "size-4 rounded-full transition-all duration-300 motion-reduce:transition-none",
        isClean ? "scale-110 bg-emerald-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-400",
      ]}
    >
      <path d="M4.5 8.3 7 10.8 11.5 5.7" />
    </svg>
  {/if}
</button>
<span aria-live="polite" class="sr-only">{verdict}</span>
