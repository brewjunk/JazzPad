<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";
  import FloatingBar from "./FloatingBar.svelte";

  let { file, onClose }: { file: OpenFile; onClose: () => void } = $props();
  let input: HTMLInputElement;
  let text = $state("");
  /** Error messages often give the column too, as in "12:5". */
  const place = $derived(/^\s*(\d+)(?:\s*[:,]\s*(\d+))?\s*$/.exec(text));

  $effect(() => input.focus());

  function go(event: SubmitEvent) {
    event.preventDefault();
    if (!place) return;
    file.goTo(Number(place[1]), place[2] === undefined ? 1 : Number(place[2]));
    onClose();
  }
</script>

<FloatingBar label="Go to line">
  <form onsubmit={go} class="flex items-center gap-2">
    <input
      bind:this={input}
      bind:value={text}
      type="text"
      aria-label="Line"
      aria-invalid={text !== "" && !place}
      placeholder={`Line, or line:column (now ${file.cursor.line}:${file.cursor.column})`}
      class="min-w-0 flex-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-1 outline-none focus:border-zinc-400 aria-invalid:border-red-500 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-500"
    />
    <button
      type="submit"
      disabled={!place}
      class="rounded border border-zinc-200 px-2 py-1 font-medium hover:bg-zinc-100 disabled:opacity-35 dark:border-zinc-700 dark:hover:bg-zinc-800"
    >
      Go
    </button>
  </form>
</FloatingBar>
