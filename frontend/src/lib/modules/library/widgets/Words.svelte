<script lang="ts">
  /** The game's fixed words, set like a dictionary: kind by kind, English to Vietnamese. */
  import type { Term } from '../api';

  let { terms }: { terms: Term[] } = $props();

  // Kinds in the order their first word appears in the file.
  const kinds = $derived.by(() => {
    const map = new Map<string, Term[]>();
    for (const t of terms) {
      const k = t.kind ?? 'other';
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return [...map];
  });
</script>

{#each kinds as [kind, list] (kind)}
  <section>
    <h3>{kind}</h3>
    <dl>
      {#each list as t, i (i)}
        <div class="word">
          <dt>{t.en}</dt>
          <span class="dots" aria-hidden="true"></span>
          <dd lang="vi">{t.vi}</dd>
          {#if t.note}<dd class="note">{t.note}</dd>{/if}
        </div>
      {/each}
    </dl>
  </section>
{/each}

<style>
  section { display: grid; grid-template-columns: 172px minmax(0, 1fr); padding-bottom: 40px; }
  h3 { font-weight: 500; font-size: var(--text); line-height: 38px; letter-spacing: 0; color: var(--lapis); text-transform: capitalize; }
  dl { margin: 0; columns: 2; column-gap: 56px; }
  .word { break-inside: avoid; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; line-height: 30px; padding: 4px 0; }
  dt { color: var(--ink-muted); }
  dd { margin: 0; }
  .dots { flex: 1; min-width: var(--space-6); height: 2px; transform: translateY(-3px); background: repeating-linear-gradient(90deg, var(--line-strong) 0 2px, transparent 2px 8px); }
  .note { width: 100%; color: var(--ink-faint); }
  @media (max-width: 1100px) { dl { columns: 1; } }
</style>
