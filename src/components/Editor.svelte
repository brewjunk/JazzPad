<script lang="ts">
  import type { OpenFile } from "../lib/openFile.svelte";

  let { file }: { file: OpenFile } = $props();
  let host: HTMLDivElement;

  $effect(() => file.show(host));
</script>

<div bind:this={host} class="min-h-0 flex-1"></div>
