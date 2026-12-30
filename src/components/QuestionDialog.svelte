<script lang="ts">
  import type { Question } from "../lib/workspace.svelte";

  let { question }: { question: Question } = $props();
  let dialog: HTMLDivElement;

  $effect(() => {
    // Without a default, a key that was meant for the text decides nothing.
    (dialog.querySelector<HTMLElement>("[data-default=true]") ?? dialog).focus();
  });

  function cancel(event: KeyboardEvent) {
    const choice = question.choices.find(({ isCancel }) => isCancel);
    if (event.key !== "Escape" || !choice) return;
    event.preventDefault();
    question.answer(choice.label);
  }
</script>

<svelte:window onkeydown={cancel} />

<div class="absolute inset-0 z-50 flex items-start justify-center bg-black/35 p-4 pt-14">
  <div
    bind:this={dialog}
    role="alertdialog"
    tabindex="-1"
    aria-modal="true"
    aria-labelledby="question-title"
    aria-describedby="question-text"
    class="w-full max-w-md overflow-hidden outline-none rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
  >
    <div class="px-5 py-4">
      <h2 id="question-title" class="text-sm font-semibold break-words">{question.title}</h2>
      <div id="question-text" class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
        <p>{question.text}</p>
        {#if question.items}
          <ul class="mt-2 max-h-60 list-disc space-y-1 overflow-y-auto pl-4 break-words">
            {#each question.items as item, index (index)}
              <li>{item}</li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
    <div
      class="flex justify-end gap-2 border-t border-zinc-200 px-5 py-3 text-xs dark:border-zinc-800"
    >
      {#each question.choices as { label, isDefault } (label)}
        <button
          type="button"
          data-default={isDefault}
          onclick={() => question.answer(label)}
          class={[
            "rounded-md px-3 py-1.5 font-medium",
            isDefault
              ? "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
              : "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800",
          ]}
        >
          {label}
        </button>
      {/each}
    </div>
  </div>
</div>
