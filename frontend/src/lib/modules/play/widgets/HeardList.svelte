<script lang="ts">
  /** What the app reads from the picture, live: the English, then its Vietnamese or why there is none. */
  import { OUTCOMES, type Line } from '../heard';
  import Side from './Side.svelte';

  let { open, covered = false, lines }: { open: boolean; covered?: boolean; lines: Line[] } = $props();
</script>

<Side title="What the app reads" {open} {covered}>
  {#if lines.length}
    <ul>
      {#each lines as line (line.bubble)}
        <li>
          {#if line.speaker}<p class="speaker">{line.speaker}</p>{/if}
          <p class="english">{line.text}</p>
          {#if line.state === 'found'}
            <p lang="vi">{line.vi}</p>
          {:else}
            <p class="outcome">{OUTCOMES[line.state]}</p>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="outcome">Nothing yet.</p>
  {/if}
</Side>

<style>
  ul { margin: 0; padding: 0; list-style: none; }
  li { margin-bottom: 20px; overflow-wrap: anywhere; }
  p { margin: 0; line-height: 1.25; color: var(--ink); }
  .speaker { color: var(--lapis); }
  .english { color: var(--ink-muted); }
  .outcome { color: var(--ink-faint); font-style: italic; }
</style>
