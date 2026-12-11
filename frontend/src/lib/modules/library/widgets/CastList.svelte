<script lang="ts">
  import type { Character } from '../api';

  let { characters, sceneTitle }: { characters: Character[]; sceneTitle: (id: string) => string } = $props();
</script>

<div class="cast">
  {#each characters as c, i (i)}
    <article class="person">
      <header>
        <h3>{c.name}</h3>
        {#if c.aliases.length}<p class="aliases">Also {c.aliases.join(' · ')}</p>{/if}
      </header>
      <p class="desc">{c.description}</p>

      {#if c.arc.length}
        <ul class="arc" aria-label="As the story goes on">
          {#each c.arc as a, j (j)}
            <li><span class="from">From {sceneTitle(a.since)}</span>{a.note}</li>
          {/each}
        </ul>
      {/if}

      {#if c.addresses.length}
        <table class="addr">
          <caption class="bc-label">Forms of address</caption>
          <thead>
            <tr><th scope="col">To</th><th scope="col">Says “I”</th><th scope="col">Says “you”</th><th scope="col">From</th></tr>
          </thead>
          <tbody>
            {#each c.addresses as a, j (j)}
              <tr>
                <th scope="row">{a.to}</th>
                <td class="vi">{a.vi_self}</td>
                <td class="vi">{a.vi_other}</td>
                <td class="when">{a.since ? sceneTitle(a.since) : 'the start'}</td>
              </tr>
              {#if a.note}
                <tr class="note"><td colspan="4">{a.note}</td></tr>
              {/if}
            {/each}
          </tbody>
        </table>
      {/if}
    </article>
  {/each}
</div>

<style>
  .cast { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: var(--space-6); }
  .person { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-6); background: var(--night-200); border: 1px solid var(--line); border-radius: var(--radius-sm); }
  h3 { margin: 0; font-family: var(--font-display); font-weight: 500; font-size: 28px; line-height: 1.05; }
  .aliases { margin: var(--space-1) 0 0; font-size: 13px; color: var(--ink-faint); }
  .desc { margin: 0; color: var(--ink-muted); }
  .arc { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--space-2); border-left: 2px solid var(--line-strong); padding-left: var(--space-3); font-size: 14px; color: var(--ink-muted); }
  .from { display: block; font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--lapis); }
  .addr { width: 100%; border-collapse: collapse; font-size: 14px; }
  caption { text-align: left; padding-bottom: var(--space-2); }
  th, td { text-align: left; padding: 6px var(--space-2) 6px 0; border-top: 1px solid var(--line); vertical-align: baseline; }
  thead th { border-top: 0; font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-faint); }
  tbody th { font-weight: 500; color: var(--ink-muted); }
  .vi { font-family: var(--font-read); font-size: 16px; color: var(--ink); }
  .when { font-size: 13px; color: var(--ink-faint); }
  .note td { border-top: 0; padding-top: 0; font-size: 13px; color: var(--ink-faint); font-style: italic; }
</style>
