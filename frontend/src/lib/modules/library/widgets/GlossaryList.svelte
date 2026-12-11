<script lang="ts">
  import type { Term } from '../api';

  let { terms }: { terms: Term[] } = $props();

  // Groups in the order their first term appears in the file.
  const groups = $derived.by(() => {
    const map = new Map<string, Term[]>();
    for (const t of terms) {
      const k = t.kind ?? 'other';
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return [...map];
  });
</script>

<div class="glossary">
  {#each groups as [kind, list] (kind)}
    <section>
      <h3 class="bc-label">{kind} <span class="n">{list.length}</span></h3>
      <dl>
        {#each list as t, i (i)}
          <div class="row">
            <dt>{t.en}</dt>
            <dd class="vi">{t.vi}</dd>
            {#if t.note}<dd class="note">{t.note}</dd>{/if}
          </div>
        {/each}
      </dl>
    </section>
  {/each}
</div>

<style>
  .glossary { display: grid; grid-template-columns: repeat(auto-fill, minmax(460px, 1fr)); gap: var(--space-8) var(--space-12); align-items: start; }
  h3 { margin: 0 0 var(--space-2); }
  .n { color: var(--ink-faint); margin-left: var(--space-1); }
  dl { margin: 0; }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: var(--space-4); padding: var(--space-2) 0; border-top: 1px solid var(--line); }
  dt { color: var(--ink); }
  dd { margin: 0; }
  .vi { font-family: var(--font-read); font-size: 16px; color: var(--gold-bright); }
  .note { grid-column: 1 / -1; font-size: 13px; color: var(--ink-faint); font-style: italic; }
</style>
