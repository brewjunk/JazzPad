<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";

  let { file, zoom }: { file: OpenFile; zoom: number } = $props();
  let host: HTMLDivElement;

  // Another file replaces the text in here. A new `Editor` for each file would be too late to
  // remember the scroll position, because the old one is then already off the page.
  $effect(() => file.show(host));

  $effect(() => {
    void zoom;
    file.resized();
  });
</script>

<div bind:this={host} style:--zoom={zoom / 100} class="h-full"></div>
