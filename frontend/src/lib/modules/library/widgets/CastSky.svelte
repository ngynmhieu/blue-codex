<script lang="ts">
  /**
   * The people as a night sky: one star per character, a line for each form of address
   * (sky.ts), drawn live by DitherCanvas (skyScene). Names are HTML options over the
   * canvas. The whole sky is one focusable listbox: the arrow keys select the nearest
   * star that way, Enter selects the active star, a click on a star selects it.
   * In a large cast only the names with room show, the ones that matter now first
   * (`namesThatFit`); pointing at a star shows its name.
   */
  import { DitherCanvas, skyScene } from '$lib/shared/dither';
  import type { Character } from '../api';
  import { layoutSky, nameOrderIn, namesThatFit, nearestInDirection, skyLinks, type Direction } from './sky';

  let {
    characters,
    selected,
    matches,
    onselect,
  }: {
    characters: Character[];
    selected: number | null;
    matches: Set<number> | null;
    onselect: (i: number) => void;
  } = $props();

  const uid = $props.id();
  const points = $derived(layoutSky(characters));
  const links = $derived(skyLinks(characters));
  const scene = $derived(skyScene(points, links, selected, matches));
  /** The star the keyboard is on: the selected one, else the first. */
  const active = $derived(selected ?? (characters.length ? 0 : null));

  let width = $state(0);
  let height = $state(0);
  /** The names with room to show; pointing at a star shows any. */
  const named = $derived(
    namesThatFit(points, characters.map((c) => c.name), { width, height }, nameOrderIn(characters.length, links, active, matches)),
  );

  const KEYS: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

  function onkeydown(e: KeyboardEvent) {
    if (active === null) return;
    const dir = KEYS[e.key];
    if (dir) {
      e.preventDefault();
      const next = nearestInDirection(points, active, dir);
      if (next !== null) onselect(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onselect(active);
    }
  }
</script>

<div
  class="sky"
  role="listbox"
  tabindex="0"
  bind:clientWidth={width}
  bind:clientHeight={height}
  aria-label="The people as a sky. Arrow keys move between stars."
  aria-activedescendant={active === null ? undefined : `${uid}-star-${active}`}
  {onkeydown}
>
  <DitherCanvas {scene} ground="night" animated />
  {#each characters as c, i (i)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (options are reached through aria-activedescendant; the listbox has the focus and the keys) -->
    <div
      class="star"
      role="option"
      id="{uid}-star-{i}"
      aria-selected={i === selected}
      data-quiet={named.has(i) ? undefined : 'true'}
      data-dim={matches !== null && !matches.has(i) ? 'true' : undefined}
      style:left="{points[i].x * 100}%"
      style:top="{points[i].y * 100}%"
      onclick={() => onselect(i)}
    >
      <span class="name">{c.name}</span>
    </div>
  {/each}
</div>

<style>
  /* A fixed height, not the panel's: stars sit at % positions, so a box that followed
     the panel beside it would move every star when the selection changes. */
  .sky {
    position: relative;
    height: clamp(560px, 70vh, 720px);
    cursor: var(--pointer-hand, pointer);
  }
  .sky:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  .star {
    position: absolute;
    width: 32px;
    height: 32px;
    transform: translate(-50%, -50%);
  }
  /* Each name sits on a flat night chip a little below its star, so the dither never
     runs through the letters. */
  .name {
    position: absolute;
    left: 50%;
    top: calc(100% + 4px);
    transform: translateX(-50%);
    padding: 0 6px;
    border-radius: var(--radius-xs);
    background: var(--night-100);
    white-space: nowrap;
    line-height: 1.1;
    color: var(--ink-muted);
  }
  .star[aria-selected='true'] { z-index: 2; }
  .star:hover { z-index: 3; }
  .star:hover .name, .star[aria-selected='true'] .name { color: var(--ink); }
  .star[data-quiet='true']:not(:hover) .name { opacity: 0; }
  .star[data-dim='true'] .name { color: var(--ink-faint); }
  .sky:focus-visible .star[aria-selected='true']::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-full);
  }
</style>
