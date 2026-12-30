<script lang="ts">
  import { nameOfFormat } from "../lib/ipc";
  import { LANGUAGES } from "../lib/languages";
  import { nameOfLineEnding } from "../lib/lineEndings";
  import type { OpenFile } from "../lib/openFile.svelte";

  let { file, onGoToLine }: { file: OpenFile; onGoToLine: () => void } = $props();
  let languages: HTMLSelectElement;
  const lineEndings = $derived.by(() => {
    const names = file.lineEndings.map(nameOfLineEnding);
    return names.length > 1 ? `Mixed (${names.join(", ")})` : names[0];
  });

  export function pickLanguage() {
    languages.focus();
    // jsdom does not have this.
    languages.showPicker?.();
  }

  const BUTTON = "h-full rounded px-2 hover:bg-zinc-200/70 dark:hover:bg-zinc-800";
</script>

<footer
  aria-label="Status bar"
  class="flex h-7 shrink-0 items-center gap-1 border-t border-zinc-200 bg-zinc-50 px-2 whitespace-nowrap text-zinc-600 select-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
>
  <button type="button" title="Go to line" onclick={onGoToLine} class={[BUTTON, "mr-auto tabular-nums"]}>
    Line {file.cursor.line}, column {file.cursor.column}
  </button>
  <select
    bind:this={languages}
    aria-label="Language"
    title="Change the language"
    value={file.language?.name ?? ""}
    onchange={({ currentTarget }) => {
      file.pickLanguage(LANGUAGES.find(({ name }) => name === currentTarget.value) ?? null);
      file.focus();
    }}
    onkeydown={(event) => {
      if (event.key === "Escape") file.focus();
    }}
    class={[BUTTON, "max-w-44 appearance-none bg-transparent outline-offset-[-2px]"]}
  >
    <option value="" class="bg-white dark:bg-zinc-900">Plain text</option>
    {#each LANGUAGES as { name } (name)}
      <option value={name} class="bg-white dark:bg-zinc-900">{name}</option>
    {/each}
  </select>
  <span class="px-2">{nameOfFormat(file.format)}</span>
  <button
    type="button"
    title={`Switch every line ending to ${nameOfLineEnding(file.otherLineEnding)}`}
    onclick={() => {
      file.switchLineEndings();
      file.focus();
    }}
    class={BUTTON}
  >
    {lineEndings}
  </button>
</footer>
