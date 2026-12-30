<script lang="ts">
  // For Paper.test.ts: a page with words and one piece of art.
  import Paper from './Paper.svelte';
  import PaperArt from './PaperArt.svelte';
  import type { Box, DrawArt, PagePicture } from './paint';

  let { word, draw, onpaint }: { word: string; draw: DrawArt; onpaint: (picture: PagePicture, part?: Box) => void } = $props();
</script>

<Paper width={200} height={100} cell={2} {onpaint}><p>{word}</p><PaperArt {draw} /></Paper>
