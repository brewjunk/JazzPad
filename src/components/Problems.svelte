<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";
  import { POP } from "../lib/pop";
  import type { CheckResult } from "../lib/syntaxCheck";

  interface Props {
    file: OpenFile;
    check: CheckResult;
    onCheckAgain: () => void;
  }

  let { file, check, onCheckAgain }: Props = $props();
  const count = $derived(check.problems.length);
  const title = $derived.by(() => {
    if (check.isSkipped) return "Not checked";
    if (count === 0) return "No problems found";
    return count === 1 ? "1 problem" : `${count} problems`;
  });
  function placeOf(index: number): string {
    const { line, column } = file.placeOfProblem(index);
    return `Line ${line}, column ${column}`;
  }

  const BUTTON = "shrink-0 rounded px-1.5 py-0.5 hover:bg-zinc-200/70 dark:hover:bg-zinc-800";
</script>

<!-- A clean text needs no panel once it changes. -->
{#if count > 0 || file.isCheckFresh}
  <section
    aria-label="Problems"
    class={["flex max-h-44 shrink-0 flex-col border-t border-zinc-200 dark:border-zinc-800", POP]}
  >
    <div class="flex items-center gap-2 bg-zinc-50 px-4 py-1 dark:bg-zinc-900">
      <span class={["shrink-0 font-semibold", count > 0 && "text-red-700 dark:text-red-400"]}>{title}</span>
      <span class="min-w-0 flex-1 truncate text-zinc-500 dark:text-zinc-400" title={check.note}>
        {file.isCheckFresh ? (check.note ?? "") : "The text has changed since."}
      </span>
      {#if !file.isCheckFresh}
        <button type="button" onclick={onCheckAgain} class={[BUTTON, "font-medium underline underline-offset-2"]}>
          Check again
        </button>
      {/if}
      <button
        type="button"
        aria-label="Close problems"
        title="Close"
        onclick={() => {
          file.forgetCheck();
          file.focus();
        }}
        class={BUTTON}
      >
        &#x2715;
      </button>
    </div>
    {#if count > 0}
      <ul class="overflow-y-auto py-1">
        {#each check.problems as problem, index (problem)}
          <li>
            <button
              type="button"
              onclick={() => {
                file.goToProblem(index);
                file.focus();
              }}
              class="flex w-full gap-3 px-4 py-1 text-left hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none dark:hover:bg-zinc-800 dark:focus:bg-zinc-800"
            >
              <span class="w-28 shrink-0 text-zinc-500 tabular-nums dark:text-zinc-400">
                {placeOf(index)}
              </span>
              <span class="min-w-0 break-words">{problem.message}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}
