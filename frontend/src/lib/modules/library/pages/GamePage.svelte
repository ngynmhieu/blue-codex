<script lang="ts">
  /**
   * A game's page: its cover and Play on top, then what Claude wrote about it in four
   * tabs. The route fills `play` with Play's own part, so the Library knows nothing
   * about the capture card.
   */
  import { untrack, type Snippet } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { door } from '$lib/shared/ui/buttons';
  import DitherButton from '$lib/shared/ui/DitherButton.svelte';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { getBrief, removeCover, type Brief } from '../api';
  import { loadView, saveView } from '../settings';
  import CastSky from '../widgets/CastSky.svelte';
  import CoverEditor from '../widgets/CoverEditor.svelte';
  import Person from '../widgets/Person.svelte';
  import Story from '../widgets/Story.svelte';
  import TabWipe from '../widgets/TabWipe.svelte';
  import WideCover from '../widgets/WideCover.svelte';
  import Words from '../widgets/Words.svelte';
  import { useCover } from '../widgets/cover.svelte';

  let { id, play, onupdatetext }: { id: string; play?: Snippet; onupdatetext?: () => void } = $props();

  type Tab = 'people' | 'words' | 'story' | 'notes';
  let brief = $state<Brief | null>(null);
  let error = $state<string | null>(null);
  /** The tab that is picked, and the one whose content shows: it follows once the cells cover it. */
  let tab = $state<Tab>('people');
  let shown = $state<Tab>('people');
  let bar = $state<HTMLElement>();
  let panel = $state<HTMLElement>();
  let wiper = $state<TabWipe>();
  let query = $state('');
  /** Index into brief.characters of the star selected in the sky. */
  let selected = $state(0);

  /** Which band of the cover shows. */
  let top = $state(0);
  /** The chapters that are not covered. */
  let open = $state<string[]>([]);

  /** The cover editor is open. */
  let editing = $state(false);
  /** Why the cover could not be removed. */
  let coverError = $state<string | null>(null);
  let removing = $state(false);
  /** Set cover, or Change cover: focused again after a save or removal. */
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
      (b) => {
        if (token !== loads) return;
        brief = b;
        // The opening is safe to read; the rest waits until you ask.
        open = loadView(want).open ?? b.chapters.slice(0, 1).map((c) => c.id);
      },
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
    tab = shown = 'people';
    query = '';
    top = loadView(want).top;
    load(want);
  });

  const cover = useCover(
    () => id,
    () => brief?.cover ?? null,
  );

  function toggleChapter(chapter: string) {
    open = open.includes(chapter) ? open.filter((c) => c !== chapter) : [...open, chapter];
    saveView(id, { open });
  }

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

  const characters = $derived(brief?.characters ?? []);
  /** Find in the sky: the matching stars (null = no query, nothing dimmed). What the story reveals later does not count. */
  const matches = $derived.by(() => {
    if (!q) return null;
    const hit = (c: (typeof characters)[number]) =>
      has(c.name, c.description, ...c.aliases) || c.addresses.some((a) => !a.since && has(a.to, a.vi_self, a.vi_other));
    return new Set(characters.flatMap((c, i) => (hit(c) ? [i] : [])));
  });
  const terms = $derived((brief?.terms ?? []).filter((t) => !q || has(t.en, t.vi, t.note, t.kind)));
  /** Find looks only into open chapters; covered ones stay as they are. */
  const chapters = $derived(
    (brief?.chapters ?? []).map((c) =>
      !q || !open.includes(c.id) || has(c.title, c.story_so_far) ? c : { ...c, scenes: c.scenes.filter((s) => has(s.title, s.summary)) },
    ),
  );

  const tabs = $derived([
    { id: 'people' as const, label: 'People', n: matches?.size ?? characters.length },
    { id: 'words' as const, label: 'Words', n: terms.length },
    { id: 'story' as const, label: 'Story', n: chapters.length },
    { id: 'notes' as const, label: 'Notes', n: null },
  ]);
  const count = $derived(tabs.find((t) => t.id === shown)?.n);

  const place = (t: Tab) => tabs.findIndex((x) => x.id === t);
  function pick(next: Tab) {
    if (next === tab) return;
    const backwards = place(next) < place(tab);
    tab = next;
    const swap = () => {
      shown = tab;
      // Read down a long tab: the next one starts at its top.
      if (panel!.getBoundingClientRect().top < bar!.getBoundingClientRect().top) panel!.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    void wiper!.run(swap, panel!, bar!, backwards);
  }

  let tabRow = $state<HTMLElement>();
  let rowWidth = $state(0);
  /** The gold line under the picked tab. Its front edge runs ahead of its back edge. */
  let line = $state.raw<{ left: number; right: number; back: boolean } | null>(null);
  $effect(() => {
    // Again when the row or a count changes.
    void tabs;
    const button = tabRow?.querySelector<HTMLElement>(`#tab-${tab}`);
    if (!button || !rowWidth) return;
    const left = button.offsetLeft;
    untrack(() => (line = { left, right: rowWidth - left - button.offsetWidth, back: !!line && left < line.left }));
  });
  const nothing = $derived(q ? `Nothing matches “${query.trim()}”.` : 'Nothing is written here yet.');

  /** "Final Fantasy Tactics: The Ivalice Chronicles" → the name, and its second half in smaller letters. */
  const title = $derived.by(() => {
    const [, name, rest] = /^(.+?)(?::| [-–—]) +(.+)$/.exec(brief?.game.title ?? '') ?? [];
    return name ? { name, rest } : { name: brief?.game.title ?? '', rest: '' };
  });
  const written = $derived(
    brief?.game.brief_by && `Written by ${brief.game.brief_by}${brief.game.created ? `, ${brief.game.created}` : ''}.`,
  );
</script>

<main>
  <div class="back"><DitherButton picture={door} label="Library" word="always" href="/" /></div>
  {#if error}
    <PageShell><p class="error" role="alert">{error}</p></PageShell>
  {:else if brief}
    <WideCover map={cover.map} {top} onmove={(v) => (top = v)} onmoved={() => saveView(id, { top })} />
    <PageShell>
      <header>
        <h1>{title.name}{#if title.rest}<small>{title.rest}</small>{/if}</h1>
        {@render play?.()}
      </header>

      <div class="bar" bind:this={bar}>
        <div class="bc-tabs" role="tablist" aria-label="About the game" bind:this={tabRow} bind:clientWidth={rowWidth}>
          {#each tabs as t (t.id)}
            <button type="button" class="bc-tab" role="tab" id="tab-{t.id}" aria-selected={tab === t.id} aria-controls="panel" onclick={() => pick(t.id)}
              >{t.label}{#if t.n !== null}{' '}<span>{t.n}</span>{/if}</button>
          {/each}
          {#if line}<span class="line" class:back={line.back} style:left="{line.left}px" style:right="{line.right}px"></span>{/if}
        </div>
        <input type="search" aria-label="Find" placeholder="Find a name, a word, a Vietnamese phrase" bind:value={query} />
      </div>

      <div id="panel" role="tabpanel" aria-labelledby="tab-{shown}" bind:this={panel}>
        {#if count === 0}<p class="quiet">{nothing}</p>{/if}
        {#if shown === 'people' && characters.length}
          <div class="people">
            <div>
              <p class="quiet">A line joins two people who speak to each other.</p>
              <CastSky {characters} {selected} {matches} onselect={(i) => (selected = i)} />
            </div>
            {#if characters[selected]}<Person character={characters[selected]} {sceneTitle} />{/if}
          </div>
        {:else if shown === 'words'}
          <Words {terms} />
        {:else if shown === 'story'}
          <Story {chapters} {open} ontoggle={toggleChapter} />
        {:else if shown === 'notes'}
          <div class="notes">
            {#if brief.game.register}<p>{brief.game.register}</p>{/if}
            {#if written}<p class="quiet">{written}</p>{/if}
            <div class="acts">
              <button type="button" class="bc-link" bind:this={coverButton} onclick={() => (editing = true)}>{brief.cover ? 'Change cover' : 'Set cover'}</button>
              {#if brief.cover}<button type="button" class="bc-link" disabled={removing} onclick={dropCover}>Remove cover</button>{/if}
              {#if onupdatetext}<button type="button" class="bc-link" onclick={onupdatetext}>Update the game's text</button>{/if}
            </div>
            {#if coverError}<p class="error" role="alert">{coverError}</p>{/if}
          </div>
        {/if}
      </div>
      <TabWipe bind:this={wiper} />
    </PageShell>
  {/if}
</main>

{#if editing && brief}
  <CoverEditor {id} initial={brief.cover} onsaved={coverSaved} oncancel={() => (editing = false)} />
{/if}

<style>
  main { position: relative; }
  /* Where the Play screen has its door too. */
  .back { position: absolute; z-index: 2; left: 18px; top: 14px; }
  /* The title stands on the cover's dark foot; the pointer still reaches the picture beside it. */
  header { position: relative; margin-top: -72px; pointer-events: none; }
  header > :global(*) { pointer-events: auto; }
  h1 { width: fit-content; font-size: var(--text-title); line-height: 1; }
  small { display: block; margin-top: 6px; font-size: var(--text-head); line-height: 1.2; color: var(--ink-muted); }
  .bar { position: sticky; top: 0; z-index: 4; display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); margin-top: var(--space-12); height: 72px; background: var(--night-100); }
  [type='search'] { box-sizing: border-box; width: 400px; height: 40px; padding: 0; border: 0; border-bottom: 1px solid var(--line-strong); border-radius: 0; background: none; color: var(--ink); transition: border-color var(--dur-hover) var(--ease-out); }
  [type='search']::placeholder { color: var(--ink-faint); }
  [type='search']:hover { border-color: var(--lapis); }
  [type='search']:focus-visible { outline: none; border-color: var(--gold); }
  .bc-tabs { position: relative; }
  .line { position: absolute; bottom: 2px; height: 2px; background: var(--gold); transition: left 460ms var(--ease-reveal), right 260ms var(--ease-reveal); }
  .line.back { transition-duration: 260ms, 460ms; }
  @media (prefers-reduced-motion: reduce) { .line { transition: none; } }
  #panel { scroll-margin-top: 72px; min-height: 640px; padding: 28px 0 72px; }
  .people { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: var(--space-12); align-items: start; }
  .notes { max-width: 70ch; }
  .notes p { margin-bottom: var(--space-4); }
  .acts { display: flex; gap: 28px; margin: var(--space-8) 0 var(--space-4); }
  p { margin: 0; }
  .quiet { color: var(--ink-muted); }
  .error { padding: var(--space-8) 0; color: var(--warn); }
</style>
