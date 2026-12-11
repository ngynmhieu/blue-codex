<script lang="ts">
  import { errorText } from '$lib/shared/api';
  import { getBrief, type Brief } from '../api';
  import CastList from '../widgets/CastList.svelte';
  import GlossaryList from '../widgets/GlossaryList.svelte';
  import StoryOutline from '../widgets/StoryOutline.svelte';

  let { id }: { id: string } = $props();

  type Tab = 'cast' | 'glossary' | 'story';
  let brief = $state<Brief | null>(null);
  let error = $state<string | null>(null);
  let tab = $state<Tab>('cast');
  let query = $state('');

  $effect(() => {
    const want = id;
    brief = null;
    error = null;
    getBrief(want).then(
      (b) => want === id && (brief = b),
      (e) => want === id && (error = errorText(e)),
    );
  });

  const scenes = $derived(new Map(brief?.chapters.flatMap((c) => c.scenes.map((s) => [s.id, s.title] as const)) ?? []));
  const sceneTitle = (sid: string) => scenes.get(sid) ?? sid;

  const q = $derived(query.trim().toLowerCase());
  const has = (...texts: (string | null | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(q));

  const characters = $derived(
    (brief?.characters ?? []).filter(
      (c) =>
        !q ||
        has(c.name, c.description, ...c.aliases, ...c.arc.map((a) => a.note)) ||
        c.addresses.some((a) => has(a.to, a.vi_self, a.vi_other, a.note)),
    ),
  );
  const terms = $derived((brief?.terms ?? []).filter((t) => !q || has(t.en, t.vi, t.note, t.kind)));
  const chapters = $derived(
    (brief?.chapters ?? [])
      .map((c) => (!q || has(c.title, c.story_so_far) ? c : { ...c, scenes: c.scenes.filter((s) => has(s.title, s.summary, s.id)) }))
      .filter((c) => !q || c.scenes.length > 0 || has(c.title, c.story_so_far)),
  );
  const sceneCount = $derived(chapters.reduce((n, c) => n + c.scenes.length, 0));

  const tabs = $derived([
    { id: 'cast' as const, label: 'Cast', n: characters.length },
    { id: 'glossary' as const, label: 'Glossary', n: terms.length },
    { id: 'story' as const, label: 'Story', n: sceneCount },
  ]);
  const meta = $derived(
    [brief?.game.brief_by && `Written by ${brief.game.brief_by}`, brief?.game.created].filter(Boolean).join(' · '),
  );
  const shown = $derived(tabs.find((t) => t.id === tab)?.n ?? 0);
</script>

<main class="shell">
  <a class="back bc-btn bc-btn--ghost" href="/">‹ Library</a>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if !brief}
    <p class="muted">Opening the Brief…</p>
  {:else}
    <header class="head">
      <span class="bc-label">Brief</span>
      <h1>{brief.game.title}</h1>
      {#if brief.game.card}<p class="card">{brief.game.card}</p>{/if}
      {#if brief.game.register}
        <div class="register">
          <span class="bc-label bc-label--gold">How to translate</span>
          <p>{brief.game.register}</p>
        </div>
      {/if}
      {#if meta}<p class="meta">{meta}</p>{/if}
    </header>

    <div class="bar">
      <div class="bc-tabs" role="tablist" aria-label="Brief parts">
        {#each tabs as t (t.id)}
          <button
            class="bc-tab"
            role="tab"
            id="tab-{t.id}"
            aria-selected={tab === t.id}
            aria-controls="panel"
            onclick={() => (tab = t.id)}>{t.label} {t.n}</button>
        {/each}
      </div>
      <label class="search">
        <span class="bc-label">Find</span>
        <input class="bc-field__control" type="search" placeholder="A name, a word, a Vietnamese rendering…" bind:value={query} />
      </label>
    </div>

    <div id="panel" role="tabpanel" aria-labelledby="tab-{tab}">
      {#if shown === 0}
        <p class="muted">{q ? `Nothing matches “${query.trim()}”.` : 'This part of the Brief is empty.'}</p>
      {:else if tab === 'cast'}
        <CastList {characters} {sceneTitle} />
      {:else if tab === 'glossary'}
        <GlossaryList {terms} />
      {:else}
        <StoryOutline {chapters} />
      {/if}
    </div>
  {/if}
</main>

<style>
  .shell { padding: var(--space-8) 40px var(--space-24); max-width: 1440px; margin: 0 auto; }
  .back { margin-left: calc(-1 * var(--space-2)); text-decoration: none; }
  .head { display: flex; flex-direction: column; gap: var(--space-3); max-width: 880px; margin: var(--space-6) 0 var(--space-8); }
  h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 56px; line-height: 1; letter-spacing: -0.015em; }
  .card { margin: 0; color: var(--ink-muted); }
  .register { padding: var(--space-4) var(--space-6); background: var(--gold-wash); border: 1px solid var(--gold-deep); border-radius: var(--radius-sm); }
  .register p { margin: var(--space-1) 0 0; }
  .meta { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .bar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: var(--space-4); padding-bottom: var(--space-6); margin-bottom: var(--space-8); border-bottom: 1px solid var(--line); }
  .search { display: flex; flex-direction: column; gap: var(--space-2); width: min(420px, 100%); }
  .muted { color: var(--ink-muted); }
  .error { color: var(--warn); }
</style>
