<script lang="ts">
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas, crest, withoutGold } from '$lib/shared/dither';
  import { getBrief, removeCover, type Brief } from '../api';
  import CoverEditor from '../widgets/CoverEditor.svelte';
  import { useCover } from '../widgets/cover.svelte';
  import CastList from '../widgets/CastList.svelte';
  import CastSky from '../widgets/CastSky.svelte';
  import CastPanel from '../widgets/CastPanel.svelte';
  import GlossaryList from '../widgets/GlossaryList.svelte';
  import StoryOutline from '../widgets/StoryOutline.svelte';

  let { id }: { id: string } = $props();

  /**
   * The fallback header cover, with no gold: the selected star is the Brief's one gold
   * thing. A game's own cover keeps its gold (it is the game's picture, not decoration).
   */
  const headerCrest = withoutGold(crest);

  type Tab = 'cast' | 'glossary' | 'story';
  let brief = $state<Brief | null>(null);
  let error = $state<string | null>(null);
  let tab = $state<Tab>('cast');
  let query = $state('');
  /** How the Cast tab shows the characters: the sky (default) or the card list. */
  let castView = $state<'sky' | 'list'>('sky');
  /** Index into brief.characters of the star selected in the sky. */
  let selected = $state(0);

  /** The cover editor is open. */
  let editing = $state(false);
  /** Why the cover could not be removed. */
  let coverError = $state<string | null>(null);
  let removing = $state(false);
  /** The first cover button (Set cover, or Change cover), focused again after a save or removal. */
  let coverButton = $state<HTMLButtonElement>();
  /**
   * After a save (true) or a removal (false): focus the cover button once the reloaded
   * Brief has that cover state (Set cover becomes Change cover, or back). Null = nothing to do.
   */
  let refocusWhen = $state<boolean | null>(null);

  $effect(() => {
    if (refocusWhen === null || !brief || !!brief.cover !== refocusWhen || !coverButton) return;
    coverButton.focus();
    refocusWhen = null;
  });

  /** Counts loads; only the reply to the latest one is used. */
  let loads = 0;

  /**
   * Fetches the Brief of `want`. Only the reply to the newest load is kept, so a slow
   * reply (an earlier game, or an earlier reload of this one) never overwrites a newer one.
   */
  function load(want: string) {
    const token = ++loads;
    getBrief(want).then(
      (b) => token === loads && (brief = b),
      (e) => token === loads && (error = errorText(e)),
    );
  }

  $effect(() => {
    const want = id;
    brief = null;
    error = null;
    selected = 0;
    editing = false;
    coverError = null;
    refocusWhen = null;
    load(want);
  });

  /** The header cover: the game's own, loaded again whenever the Brief is reloaded. */
  const cover = useCover(
    () => id,
    () => brief?.cover ?? null,
    () => headerCrest,
  );

  function coverSaved() {
    editing = false;
    coverError = null;
    refocusWhen = true;
    load(id);
  }

  async function dropCover() {
    removing = true;
    coverError = null;
    try {
      await removeCover(id);
      refocusWhen = false;
      load(id);
    } catch (e) {
      coverError = errorText(e);
    } finally {
      removing = false;
    }
  }

  const scenes = $derived(new Map(brief?.chapters.flatMap((c) => c.scenes.map((s) => [s.id, s.title] as const)) ?? []));
  const sceneTitle = (sid: string) => scenes.get(sid) ?? sid;

  const q = $derived(query.trim().toLowerCase());
  const has = (...texts: (string | null | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(q));

  const allCharacters = $derived(brief?.characters ?? []);
  const characters = $derived(
    allCharacters.filter(
      (c) =>
        !q ||
        has(c.name, c.description, ...c.aliases, ...c.arc.map((a) => a.note)) ||
        c.addresses.some((a) => has(a.to, a.vi_self, a.vi_other, a.note)),
    ),
  );
  /** Find in the sky: the indices of the matching stars (null = no query, nothing dimmed). */
  const matches = $derived(q ? new Set(characters.map((c) => allCharacters.indexOf(c))) : null);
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
  /** The sky stays up during a Find with no match: it dims every star instead. */
  const skyUp = $derived(tab === 'cast' && castView === 'sky' && allCharacters.length > 0);
</script>

<main class="shell">
  <a class="back bc-btn bc-btn--ghost" href="/">‹ Library</a>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if !brief}
    <p class="muted">Opening the Brief…</p>
  {:else}
    <header class="head">
      <div class="cover-col">
        <div class="cover">
          {#key cover.scene}
            <DitherCanvas scene={cover.scene} cellPx={cover.cellPx} ground="night" lantern={cover.own} label="" />
          {/key}
        </div>
        <div class="cover-actions">
          {#if brief.cover}
            <button type="button" class="bc-btn bc-btn--ghost" bind:this={coverButton} onclick={() => (editing = true)}>Change cover</button>
            <button type="button" class="bc-btn bc-btn--ghost" disabled={removing} onclick={dropCover}>Remove cover</button>
          {:else}
            <button type="button" class="bc-btn bc-btn--ghost" bind:this={coverButton} onclick={() => (editing = true)}>Set cover</button>
          {/if}
        </div>
        {#if coverError}<p class="error" role="alert">{coverError}</p>{/if}
      </div>
      <div class="intro">
        <span class="bc-label">Brief</span>
        <h1>{brief.game.title}</h1>
        {#if brief.game.card}<p class="card">{brief.game.card}</p>{/if}
        {#if brief.game.register}
          <div class="register">
            <span class="bc-label">How to translate</span>
            <p>{brief.game.register}</p>
          </div>
        {/if}
        {#if meta}<p class="meta">{meta}</p>{/if}
      </div>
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
      {#if shown === 0 && !skyUp}
        <p class="muted">{q ? `Nothing matches “${query.trim()}”.` : 'This part of the Brief is empty.'}</p>
      {:else if tab === 'cast'}
        <div class="seg" role="group" aria-label="Show the cast as">
          <button type="button" aria-pressed={castView === 'sky'} onclick={() => (castView = 'sky')}>Sky</button>
          <button type="button" aria-pressed={castView === 'list'} onclick={() => (castView = 'list')}>List</button>
        </div>
        {#if castView === 'sky'}
          {#if q && matches?.size === 0}<p class="muted">Nothing matches “{query.trim()}”.</p>{/if}
          <div class="sky-view">
            <CastSky characters={allCharacters} {selected} {matches} onselect={(i) => (selected = i)} />
            {#if allCharacters[selected]}<div class="panel-scroll"><CastPanel character={allCharacters[selected]} {sceneTitle} /></div>{/if}
          </div>
        {:else}
          <CastList {characters} {sceneTitle} />
        {/if}
      {:else if tab === 'glossary'}
        <GlossaryList {terms} />
      {:else}
        <StoryOutline {chapters} />
      {/if}
    </div>
  {/if}
</main>

{#if editing && brief}
  <CoverEditor {id} initial={brief.cover} onsaved={coverSaved} oncancel={() => (editing = false)} />
{/if}

<style>
  .shell { padding: var(--space-8) 0 var(--space-24); }
  .back { margin-left: calc(-1 * var(--space-2)); text-decoration: none; }
  .head { display: flex; gap: var(--space-8); align-items: flex-start; margin: var(--space-6) 0 var(--space-8); }
  .cover-col { flex: 0 0 180px; display: flex; flex-direction: column; gap: var(--space-2); }
  .cover-actions { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-left: calc(-1 * var(--space-2)); }
  .cover-actions .bc-btn { min-height: 32px; font-size: 12px; }
  .cover { position: relative; aspect-ratio: 3 / 4; overflow: hidden; border-radius: var(--radius-sm); background: var(--night-100); border: 1px solid var(--line); }
  .intro { display: flex; flex-direction: column; gap: var(--space-3); max-width: 880px; }
  h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 56px; line-height: 1; letter-spacing: -0.015em; }
  .card { margin: 0; color: var(--ink-muted); }
  .register { padding: var(--space-4) var(--space-6); background: var(--night-200); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); }
  .register p { margin: var(--space-1) 0 0; }
  .meta { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .bar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: var(--space-4); padding-bottom: var(--space-6); margin-bottom: var(--space-8); border-bottom: 1px solid var(--line); }
  .search { display: flex; flex-direction: column; gap: var(--space-2); width: min(420px, 100%); }
  .seg { display: inline-flex; margin-bottom: var(--space-6); border: 1px solid var(--line-strong); border-radius: var(--radius-xs); overflow: hidden; }
  .seg button { appearance: none; border: 0; background: transparent; color: var(--ink-muted); min-height: 36px; padding: 0 16px; font-family: var(--font-ui); font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; transition: background-color var(--dur-hover) var(--ease-out), color var(--dur-hover) var(--ease-out); }
  .seg button + button { border-left: 1px solid var(--line-strong); }
  .seg button:hover { color: var(--ink); }
  .seg button[aria-pressed='true'] { background: var(--field-500); color: var(--ink); }
  .seg button:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  /* The sky keeps its own fixed height; a tall character panel scrolls inside instead. */
  .sky-view { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: var(--space-6); align-items: start; }
  .panel-scroll { max-height: clamp(560px, 70vh, 720px); overflow: auto; }
  @media (max-width: 1000px) { .sky-view { grid-template-columns: 1fr; } }
  .muted { color: var(--ink-muted); }
  .error { color: var(--warn); }
</style>
