<script lang="ts">
  import type { Chapter } from '../api';

  let { chapters }: { chapters: Chapter[] } = $props();
</script>

<div class="story">
  {#each chapters as ch, i (i)}
    <section class="chapter">
      <h3>{ch.title}</h3>
      {#if ch.story_so_far}
        <div class="so-far">
          <span class="bc-label">The story so far</span>
          <p>{ch.story_so_far}</p>
        </div>
      {/if}
      <ol>
        {#each ch.scenes as s, j (j)}
          <li>
            <div class="scene-head"><span class="scene-title">{s.title}</span><span class="id">{s.id}</span></div>
            {#if s.summary}<p>{s.summary}</p>{/if}
          </li>
        {/each}
      </ol>
    </section>
  {/each}
</div>

<style>
  .story { display: flex; flex-direction: column; gap: var(--space-12); max-width: 880px; }
  h3 { margin: 0 0 var(--space-4); font-family: var(--font-display); font-weight: 500; font-size: 32px; line-height: 1.05; }
  .so-far { padding: var(--space-4) var(--space-6); background: var(--night-200); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); margin-bottom: var(--space-4); }
  .so-far p { margin: var(--space-1) 0 0; color: var(--ink); }
  ol { margin: 0; padding-left: var(--space-8); color: var(--ink-faint); }
  li { padding: var(--space-3) 0; border-top: 1px solid var(--line); }
  li::marker { font-size: 13px; }
  .scene-head { display: flex; justify-content: space-between; gap: var(--space-4); align-items: baseline; }
  .scene-title { color: var(--ink); font-weight: 500; }
  .id { font-size: 12px; color: var(--ink-faint); }
  li p { margin: var(--space-1) 0 0; color: var(--ink-muted); font-size: 14px; }
</style>
