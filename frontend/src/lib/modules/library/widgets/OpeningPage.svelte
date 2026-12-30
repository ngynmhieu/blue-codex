<script lang="ts" module>
  /** The size of the letters, in hundredths of the width of the words, and how many letters fill the page in it. */
  const SIZE = 8.15;
  const FILLS = 110;
  export const sizeFor = (letters: number) => SIZE * Math.min(1, Math.sqrt(FILLS / Math.max(1, letters)));
</script>

<script lang="ts">
  /**
   * The first two pages: a line of the first game that has one, English on the left, Vietnamese on
   * the right with the game's title under it. Without such a line the paper is blank.
   */
  import type { OpeningLine } from '../api';
  import type { Side } from '../book/stage';

  let { side, line, gold = true }: { side: Side; line: OpeningLine | null; gold?: boolean } = $props();
</script>

{#if line}
  <div class="page">
    <div class="words" style:font-size="round({sizeFor(Math.max(line.en.length, line.vi.length)).toFixed(2)}cqw, 1px)">
      {#if side === 'L'}
        <p>“{line.en}”</p>
      {:else}
        <p lang="vi" class:gold>“{line.vi}”</p>
        <p class="title">{line.title}</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .page { container-type: inline-size; margin: 11.5% 12% 0; }
  p { margin: 0; line-height: 1.35; overflow-wrap: anywhere; }
  .title { margin-top: 0.5em; font-size: 0.65em; }
</style>
