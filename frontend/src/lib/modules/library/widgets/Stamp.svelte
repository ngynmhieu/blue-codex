<script lang="ts">
  /** One place on a page of stamps: a game (a link to its page), "Add a game", or nothing yet. */
  import { Tween } from 'svelte/motion';
  import { reducedMotion } from '$lib/shared/dither';
  import { PaperArt } from '$lib/shared/paper';
  import type { GameSummary } from '../api';
  import type { Adding } from '../book/adding.svelte';
  import { NAME_BELOW, type Place } from '../book/layout';
  import { frame, plus, reach, stamp, type StampPicture } from '../book/stamp';

  let {
    place,
    cell,
    game,
    name = '',
    nameWidth,
    picture = null,
    shown = false,
    adding,
  }: {
    place: Place;
    cell: number;
    game?: GameSummary;
    /** The game's name as it fits here. */
    name?: string;
    nameWidth: number;
    picture?: StampPicture | null;
    /** Lifted without being pointed at: a game that was just added. */
    shown?: boolean;
    adding?: Adding;
  } = $props();

  const LIFT_MS = 180;
  const lift = new Tween(0, { duration: LIFT_MS });
  let pointed = $state(false);
  let focused = $state(false);
  $effect(() => {
    void lift.set(pointed || focused || shown ? 1 : 0, reducedMotion() ? { duration: 0 } : undefined);
  });

  const room = $derived(reach(cell));
  const draw = $derived.by(() => {
    if (adding) return plus(room, lift.current, adding.busy);
    if (!game) return frame(room);
    if (game.error) return frame(room, true);
    return stamp(picture, room, lift.current, !reducedMotion());
  });
  const label = $derived.by(() => {
    if (!game) return '';
    if (game.error) return `${game.title}, cannot be read`;
    return game.characters + game.terms + game.scenes === 0 ? `${game.title}, no Brief yet` : game.title;
  });
  const over = {
    onpointerenter: () => (pointed = true),
    onpointerleave: () => (pointed = false),
    // A click also gives focus; only the keyboard's lifts the stamp.
    onfocus: (e: FocusEvent) => (focused = (e.currentTarget as HTMLElement).matches(':focus-visible')),
    onblur: () => (focused = false),
  };
</script>

{#snippet inside(words: string)}
  <span class="art" style:inset="{-room * cell}px"><PaperArt {draw} /></span>
  {#if game?.error}<span class="unread" aria-hidden="true">Cannot read</span>{/if}
  <span class="name" style:top="{place.h + NAME_BELOW}px" style:width="{nameWidth}px" aria-hidden={!!game}>{words}</span>
{/snippet}

<li style:left="{place.x}px" style:top="{place.y}px" style:width="{place.w}px" style:height="{place.h}px" aria-hidden={!game && !adding}>
  {#if game}
    <a href="/games/{game.id}" aria-label={label} {...over}>{@render inside(name)}</a>
  {:else if adding}
    <button type="button" aria-disabled={adding.busy} onclick={() => adding.start()} {...over}>{@render inside(adding.busy ? 'Adding…' : 'Add a game')}</button>
  {:else}
    {@render inside('')}
  {/if}
</li>

<style>
  li { position: absolute; }
  a, button { position: absolute; inset: 0; display: block; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: none; cursor: pointer; }
  button[aria-disabled='true'] { cursor: progress; }
  .art { position: absolute; pointer-events: none; }
  .name { position: absolute; left: 50%; transform: translateX(-50%); text-align: center; white-space: nowrap; line-height: 1.1; }
  .unread { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; line-height: 1.1; }
</style>
