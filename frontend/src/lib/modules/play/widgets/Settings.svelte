<script lang="ts">
  /**
   * The settings beside the game: card, sound, volume and the hero's name. Every change
   * counts at once, so there is nothing to confirm; the stage carries it out.
   */
  import { onMount } from 'svelte';
  import { reducedMotion, wipe, type Wipe } from '$lib/shared/dither';
  import { plainName, same, soundOf, type CardSource, type Choice, type Devices } from '../card';
  import PickList from './PickList.svelte';

  let { open, source, choice, volume, muted, hero = null, onpick, onvolume, onhero }: {
    open: boolean;
    source: CardSource;
    choice: Choice;
    volume: number;
    muted: boolean;
    /** Null: this game has no hero to name. */
    hero?: string | null;
    onpick: (choice: Choice) => void;
    onvolume: (volume: number) => void;
    onhero?: (name: string) => void;
  } = $props();

  const UNCOVER_MS = 460;
  const OWN = 'own';
  const NONE = 'none';

  let panel: HTMLElement;
  let canvas: HTMLCanvasElement;
  let cover: Wipe | undefined;
  let devices = $state.raw<Devices>({ video: [], audio: [] });

  const video = $derived(same(devices.video, choice.video));
  const own = $derived(video ? soundOf(video, devices.audio) : null);
  const cards = $derived(devices.video.map((d) => ({ id: d.id, name: plainName(d) || 'A device without a name' })));
  const sounds = $derived([
    ...(own ? [{ id: OWN, name: "The card's own sound" }] : []),
    ...devices.audio.filter((d) => d !== own).map((d) => ({ id: d.id, name: plainName(d) || 'A device without a name' })),
    { id: NONE, name: 'No sound' },
  ]);
  const heard = $derived.by(() => {
    if (!choice.audio) return NONE;
    const device = same(devices.audio, choice.audio);
    return !device ? null : device === own ? OWN : device.id;
  });

  async function list() {
    try {
      // Windows may still hide the names, when the card has never opened.
      await source.unlock();
      devices = await source.list();
    } catch {
      // The stage already says what is wrong with the card.
    }
  }

  function pickCard(id: string) {
    const card = devices.video.find((d) => d.id === id)!;
    onpick({ video: card, audio: soundOf(card, devices.audio) });
  }
  function pickSound(id: string) {
    const card = video ?? choice.video;
    if (id === NONE) onpick({ video: card, audio: null, silent: true });
    else onpick({ video: card, audio: id === OWN ? own : devices.audio.find((d) => d.id === id)! });
  }

  $effect(() => {
    if (!open) {
      // A name that was still being written counts too.
      if (panel.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      return;
    }
    void list();
    if (!reducedMotion() && canvas.getContext('2d')) {
      cover?.resize();
      cover?.cover();
      void cover?.move(0);
    }
    return source.onChange(() => void list());
  });

  onMount(() => {
    cover = wipe(canvas, UNCOVER_MS, () => ({ width: panel.clientWidth, height: panel.clientHeight }), () => true);
    return () => cover?.stop();
  });
</script>

<aside aria-label="Settings" class:open inert={!open} bind:this={panel}>
  <div class="inside">
    <h2>Settings</h2>
    <PickList label="Card" options={cards} picked={video?.id ?? null} onpick={pickCard} />
    <PickList label="Sound" options={sounds} picked={heard} onpick={pickSound} />
    <p class="name">{muted ? 'Volume, muted' : 'Volume'}</p>
    <input
      type="range" min="0" max="1" step="0.05" aria-label="Volume" value={muted ? 0 : volume} style:--part={muted ? 0 : volume}
      oninput={(e) => onvolume(Number(e.currentTarget.value))}
    />
    {#if hero !== null}
      <label class="name" for="hero-name">The hero's name</label>
      <input id="hero-name" type="text" autocomplete="off" spellcheck="false" value={hero} onchange={(e) => onhero?.(e.currentTarget.value.trim())} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    {/if}
  </div>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
</aside>

<style>
  aside { position: absolute; inset: 0 0 0 auto; width: var(--side); background: var(--night-100); font-family: var(--font-display); font-size: 22px; font-weight: 500; line-height: 1.36; overflow: hidden; visibility: hidden; translate: 100% 0; transition: translate 420ms var(--ease-out), visibility 0s 420ms; }
  aside.open { visibility: visible; translate: none; transition-delay: 0s; }
  .inside { height: 100%; padding: 26px 44px 26px 40px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--lapis) transparent; }
  h2 { margin: 0 0 22px; font-family: inherit; font-size: 40px; font-weight: 400; line-height: 1.1; color: var(--ink); }
  .name { display: block; margin: 0; color: var(--lapis); }
  input[type='text'] { width: 100%; height: 40px; padding: 0; border: 0; border-bottom: 1px solid var(--lapis); border-radius: 0; background: none; color: var(--ink); font: inherit; }
  input[type='text']:focus-visible { outline: 0; border-color: var(--gold); }
  input[type='range'] { appearance: none; display: block; width: 100%; height: 30px; margin: 0 0 24px; background: none; cursor: pointer; }
  input[type='range']:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }
  input[type='range']::-webkit-slider-runnable-track {
    height: 12px;
    background:
      repeating-conic-gradient(var(--lapis) 0 25%, transparent 0 50%) 0 0 / 4px 4px,
      repeating-linear-gradient(90deg, var(--lapis) 0 2px, transparent 2px 6px) 0 5px / 100% 2px no-repeat;
    /* The dense part ends at the thumb. */
    mask: linear-gradient(90deg, var(--ink) calc(var(--part) * 100%), transparent 0), linear-gradient(var(--ink), var(--ink)) 0 5px / 100% 2px no-repeat;
  }
  input[type='range']::-webkit-slider-thumb { appearance: none; width: 4px; height: 12px; border-radius: 0; background: var(--ink); }
  canvas { position: absolute; left: 0; top: 0; image-rendering: pixelated; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { aside { transition: none; } }
</style>
