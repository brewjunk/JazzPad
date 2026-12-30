<script lang="ts">
  import { type Chunk, MergeView } from "@codemirror/merge";
  import { Compartment } from "@codemirror/state";
  import { EditorView } from "@codemirror/view";
  import { untrack } from "svelte";
  import { type Comparison, hiddenDifferences } from "../lib/comparison";
  import { diffSetup } from "../lib/editorSetup";
  import type { OpenFile } from "../lib/openFile.svelte";
  import { changeBetween } from "../lib/textChange";

  interface Props {
    comparison: Comparison;
    zoom: number;
    onClose: () => void;
  }

  let { comparison, zoom, onClose }: Props = $props();
  /** Beyond these, the comparison is coarser: it may mark too much, but never too little. */
  const EFFORT = { scanLimit: 500, timeout: 1000 };
  /** Longer changes than this are not looked into any further. */
  const LONGEST_COMPARED = (EFFORT.scanLimit / 2) * 64;
  const isRough = ({ precise, fromA, toA, fromB, toB }: Chunk) =>
    !precise || Math.min(toA - fromA, toB - fromB) > LONGEST_COMPARED;
  let host: HTMLDivElement;
  let view: MergeView;
  let changes = $state.raw<readonly Chunk[]>([]);
  /** The change that was gone to last. */
  let current = $state(-1);
  const notes = $derived(hiddenDifferences(comparison));
  const summary = $derived.by(() => {
    if (changes.length === 0) return "The text is the same.";
    const count = changes.length === 1 ? "1 change" : `${changes.length} changes`;
    const place = current < 0 ? count : `Change ${current + 1} of ${changes.length}`;
    const rough = changes.some(isRough) ? " (compared roughly, because so much differs)" : "";
    return `${place}${rough}.`;
  });

  $effect(() => {
    const { left, right } = comparison;
    const languages = new Compartment();
    const side = (file: OpenFile, label: string) => ({
      doc: untrack(() => file.version.doc),
      extensions: [diffSetup(`${label}: ${file.name}`), languages.of([])],
    });
    const shown = new MergeView({
      a: side(left, "Left"),
      b: side(right, "Right"),
      parent: host,
      diffConfig: EFFORT,
    });
    view = shown;
    changes = shown.chunks;
    current = -1;
    let isShown = true;
    const addLanguage = async (file: OpenFile, editor: EditorView) => {
      const language = await file.language?.load().catch(() => null);
      if (isShown && language) editor.dispatch({ effects: languages.reconfigure(language) });
    };
    untrack(() => {
      void addLanguage(left, shown.a);
      void addLanguage(right, shown.b);
    });
    shown.b.contentDOM.focus({ preventScroll: true });
    return () => {
      isShown = false;
      shown.destroy();
    };
  });

  // A file that another program changed has a new text.
  $effect(() => {
    const sides = [
      [view.a, comparison.left.version.doc],
      [view.b, comparison.right.version.doc],
    ] as const;
    for (const [editor, doc] of sides) {
      if (editor.state.doc.eq(doc)) continue;
      editor.dispatch({ changes: changeBetween(editor.state.doc, doc) });
      changes = view.chunks;
      current = -1;
    }
  });

  $effect(() => {
    void zoom;
    view.a.requestMeasure();
    view.b.requestMeasure();
  });

  /** Goes to the next change, or the previous one, and round at the ends. */
  export function goToChange(step: 1 | -1) {
    if (changes.length === 0) return;
    current = current < 0 && step < 0 ? changes.length - 1 : (current + step + changes.length) % changes.length;
    const { fromB } = changes[current];
    const anchor = Math.min(fromB, view.b.state.doc.length);
    view.b.dispatch({
      selection: { anchor },
      effects: EditorView.scrollIntoView(anchor, { y: "center" }),
    });
  }

  const BUTTON =
    "rounded px-1.5 py-0.5 enabled:hover:bg-zinc-200/70 disabled:opacity-35 dark:enabled:hover:bg-zinc-800";
</script>

{#snippet name(file: OpenFile)}
  <p class="min-w-0 flex-1 truncate px-4 py-1 font-medium" title={file.place?.path}>
    {file.name}{file.modified ? " (with unsaved changes)" : ""}
  </p>
{/snippet}

<section
  aria-label="Diff mode"
  class="absolute inset-0 z-10 flex flex-col bg-(--paper) transition-opacity duration-200 starting:opacity-0"
  style:--zoom={zoom / 100}
>
  <div
    class="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-1 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <span class="rounded bg-zinc-900 px-2 py-0.5 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
      Diff mode
    </span>
    <span role="status" class="min-w-0 flex-1">
      {[summary, ...notes].join(" ")}
    </span>
    <button
      type="button"
      aria-label="Previous change"
      title="Previous change (Ctrl+Up)"
      disabled={changes.length === 0}
      onclick={() => goToChange(-1)}
      class={BUTTON}
    >
      &#x2191;
    </button>
    <button
      type="button"
      aria-label="Next change"
      title="Next change (Ctrl+Down)"
      disabled={changes.length === 0}
      onclick={() => goToChange(1)}
      class={BUTTON}
    >
      &#x2193;
    </button>
    <button type="button" aria-label="Leave Diff mode" title="Leave Diff mode (Esc)" onclick={onClose} class={BUTTON}>
      &#x2715;
    </button>
  </div>
  <div class="flex shrink-0 border-b border-zinc-200 dark:border-zinc-800">
    {@render name(comparison.left)}
    {@render name(comparison.right)}
  </div>
  <div bind:this={host} class="min-h-0 flex-1 *:h-full"></div>
</section>
