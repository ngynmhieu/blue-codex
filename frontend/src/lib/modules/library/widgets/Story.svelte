<script lang="ts">
  /**
   * The story, chapter by chapter, covered until you look: a covered chapter shows
   * only its number and how many scenes it has. Its numeral is a lamp: pointing at the
   * row raises the light half way, opening the chapter fills it.
   */
  import type { Chapter } from '../api';
  import ChapterMark from './ChapterMark.svelte';
  import { chapterName } from './chapter';

  let { chapters, open, ontoggle }: { chapters: Chapter[]; open: string[]; ontoggle: (id: string) => void } = $props();

  /** The chapter under the pointer, or with the keyboard on it. */
  let near = $state<string | null>(null);
  const leave = (id: string) => {
    if (near === id) near = null;
  };
</script>

{#each chapters as ch (ch.id)}
  {@const name = chapterName(ch.title)}
  {@const shown = open.includes(ch.id)}
  <article class:shown>
    <button
      type="button"
      class="head"
      aria-expanded={shown}
      onclick={() => ontoggle(ch.id)}
      onpointerenter={() => (near = ch.id)}
      onpointerleave={() => leave(ch.id)}
      onfocus={(e) => e.currentTarget.matches(':focus-visible') && (near = ch.id)}
      onblur={() => leave(ch.id)}
    >
      <ChapterMark numeral={name.numeral} light={shown ? 1 : near === ch.id ? 0.5 : 0} />
      <span>
        <span class="title">{shown ? name.title : name.covered}</span>
        <span class="count">{ch.scenes.length} {ch.scenes.length === 1 ? 'scene' : 'scenes'}</span>
        <span class="act">{shown ? 'Cover' : 'Show'}</span>
      </span>
    </button>
    {#if shown}
      <div class="inside">
        {#if ch.story_so_far}<p>{ch.story_so_far}</p>{/if}
        <ol>
          {#each ch.scenes as s (s.id)}<li><b>{s.title}</b>{s.summary}</li>{/each}
        </ol>
      </div>
    {/if}
  </article>
{/each}

<style>
  article { margin-bottom: 28px; }
  .head { display: grid; grid-template-columns: 172px minmax(0, 1fr); align-items: center; width: 100%; padding: 0; border: 0; background: none; text-align: left; cursor: var(--pointer-hand, pointer); }
  .head:focus-visible { outline: 2px solid var(--gold); outline-offset: 4px; }
  .title { display: block; font-weight: 400; font-size: var(--text-head); line-height: 1.1; letter-spacing: -0.01em; color: var(--ink-muted); transition: color 500ms var(--ease-out); }
  .head:hover .title, .shown .title { color: var(--ink); }
  .count { margin-right: 10px; color: var(--ink-muted); }
  .act { color: var(--lapis); transition: color 500ms var(--ease-out); }
  .head:hover .act { color: var(--ink); }
  .inside { margin: 0 0 var(--space-6) 172px; }
  p { max-width: 70ch; margin: 0 0 var(--space-6); }
  ol { margin: 0; padding: 0; list-style: none; columns: 2; column-gap: 56px; }
  li { break-inside: avoid; margin-bottom: 18px; color: var(--ink-muted); }
  b { display: block; font-weight: 600; color: var(--ink); }
  @media (max-width: 1100px) { ol { columns: 1; } }
</style>
