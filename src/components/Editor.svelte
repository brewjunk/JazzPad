<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";

  let { file }: { file: OpenFile } = $props();
  let host: HTMLDivElement;

  // Another file replaces the text in here. A new `Editor` for each file would be too late to
  // remember the scroll position, because the old one is then already off the page.
  $effect(() => file.show(host));
</script>

<div bind:this={host} class="min-h-0 flex-1"></div>
