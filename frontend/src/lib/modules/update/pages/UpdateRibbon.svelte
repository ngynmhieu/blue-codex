<script lang="ts">
  /**
   * The update's part of the Library: a gold ribbon on the open book, with the new version
   * on it and a wax seal to press (widgets/ribbon.ts). It stands right under the opening
   * image and lies over it, so it must have the image's height.
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas } from '$lib/shared/dither';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { installUpdate, type NewVersion } from '../api';
  import { isPostponed, newerVersion, postpone } from '../offer';
  import { MIDDLE, NO_WORDS, RIBBON_FONT, rest, ribbon, writeDown } from '../widgets/ribbon';

  /** True while there is a ribbon, also when only its tip shows. */
  let { shown = $bindable(false) }: { shown?: boolean } = $props();

  /** The cell of the opening image, in device pixels. */
  const CELL = 2;

  let found = $state.raw<NewVersion | null>(null);
  let step = $state<'offered' | 'later' | 'working'>('offered');
  let percent = $state<number | null>(null);
  let problem = $state<string | null>(null);
  let pointed = $state(false);
  let fontReady = $state(false);
  /** The image's and the book's width in CSS pixels, and the display scaling. */
  let width = $state(0);
  let book = $state(0);
  let scaling = $state(1);

  const now = rest();
  const counting = $derived(step === 'working' && percent !== null && percent < 100);
  const text = $derived(counting ? `${percent}%` : (found?.version ?? ''));
  const words = $derived(fontReady && text ? writeDown(text, scaling) : NO_WORDS);
  const scene = $derived(
    ribbon(
      words,
      { tip: step === 'later', gold: step === 'working' ? (percent ?? 0) / 100 : 2, pointed, pressed: step === 'working' },
      now,
      width ? book / (2 * width) : 0.5,
    ),
  );

  $effect(() => {
    shown = !!found;
  });

  onMount(() => {
    let gone = false;
    void newerVersion().then((version) => {
      if (gone || !version) return;
      step = isPostponed(version.version) ? 'later' : 'offered';
      found = version;
    });
    void document.fonts?.load(RIBBON_FONT, '0123456789.%').then(
      () => (fontReady = true),
      () => {},
    );
    return () => (gone = true);
  });

  async function update() {
    step = 'working';
    pointed = false;
    problem = percent = null;
    try {
      await installUpdate((p) => (percent = p));
    } catch (e) {
      problem = errorText(e);
      step = 'offered';
    }
  }
  function later() {
    postpone(found!.version);
    problem = null;
    pointed = false;
    step = 'later';
  }
  function back() {
    postpone(null);
    step = 'offered';
  }
  const point = {
    onmouseenter: () => (pointed = true),
    onmouseleave: () => (pointed = false),
    onfocus: () => (pointed = true),
    onblur: () => (pointed = false),
  };
</script>

<svelte:window bind:devicePixelRatio={scaling} />

{#if found}
  <section aria-label="New version">
    <div class="over" bind:clientWidth={width}>
      <DitherCanvas {scene} cellPx={CELL} ground="night" animated />
      <PageShell>
        <div class="book" bind:clientWidth={book} style:--middle="{(1 + MIDDLE) * 50}%">
          {#if step === 'working'}
            <p class="beside" role="status">Blue Codex closes and opens again.</p>
            <div class="ribbon" role="progressbar" aria-label="Updating to version {found.version}" aria-valuenow={percent ?? undefined}></div>
          {:else if step === 'later'}
            <button type="button" class="ribbon tip" aria-label="Show version {found.version} again" onclick={back}></button>
          {:else}
            <button type="button" class="ribbon" aria-label="Update to version {found.version}" onclick={update} {...point}></button>
            <button type="button" class="bc-link later" onclick={later}>Later</button>
          {/if}
        </div>
      </PageShell>
    </div>
    {#if problem}
      <PageShell><p class="problem" role="alert">The update did not work: {problem}. Press the seal to try again.</p></PageShell>
    {/if}
  </section>
{/if}

<style>
  /* flow-root: the message's margin must not move the ribbon off the book. */
  section { position: relative; display: flow-root; }
  /* Over the opening image. It lets the pointer through to the image's light, but for its buttons. */
  .over { position: absolute; left: 0; right: 0; top: -440px; height: 440px; overflow: hidden; pointer-events: none; }
  .book { position: relative; height: 440px; }
  .book button { pointer-events: auto; }
  p { margin: 0; }
  .ribbon { position: absolute; left: var(--middle); top: 270px; width: 80px; height: 168px; margin-left: -40px; padding: 0; border: 0; background: none; cursor: pointer; }
  .tip { height: 52px; }
  .ribbon:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  div.ribbon { cursor: default; }
  .later { position: absolute; left: calc(var(--middle) + 72px); top: 238px; }
  .beside { position: absolute; right: 0; top: 188px; color: var(--ink-muted); }
  .problem { margin-top: var(--space-8); color: var(--warn); overflow-wrap: anywhere; }
</style>
