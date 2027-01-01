<script lang="ts">
  /**
   * A button that is a small dithered picture (buttons.ts). It lights up while it is
   * pointed at, reached with the keyboard, or `held`. With `word` its label then shows at its right;
   * `pointed` lets the caller show it elsewhere. With `href` it is a link.
   */
  import type { Picture } from './buttons';
  import DitherIcon from './DitherIcon.svelte';

  let { picture, label, keys, held = false, word = false, expanded, href, onclick, pointed = $bindable(false) }: {
    picture: Picture;
    label: string;
    /** Its keyboard shortcut. */
    keys?: string;
    held?: boolean;
    word?: boolean;
    expanded?: boolean;
    href?: string;
    onclick?: () => void;
    pointed?: boolean;
  } = $props();
</script>

<svelte:element
  this={href ? 'a' : 'button'}
  class="button"
  role={href ? 'link' : 'button'}
  type={href ? undefined : 'button'}
  {href}
  aria-label={label}
  aria-keyshortcuts={keys}
  aria-expanded={expanded}
  {onclick}
  onmouseenter={() => (pointed = true)}
  onmouseleave={() => (pointed = false)}
  onfocus={(e: FocusEvent & { currentTarget: Element }) => (pointed ||= e.currentTarget.matches(':focus-visible'))}
  onblur={() => (pointed = false)}
>
  <DitherIcon {picture} lit={pointed || held} />
  {#if word}<span class:on={pointed} aria-hidden="true">{label}</span>{/if}
</svelte:element>

<style>
  .button { position: relative; display: grid; place-items: center; width: 66px; height: 60px; padding: 0; border: 0; background: none; cursor: var(--pointer-hand, pointer); }
  .button:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  /* It may lie on any picture, so a dark edge keeps it readable. */
  span { position: absolute; left: calc(100% + 10px); white-space: nowrap; font-family: var(--font-display); font-size: 22px; font-weight: 500; color: var(--ink); text-shadow: 0 0 2px var(--night-000), 0 0 2px var(--night-000), 0 0 3px var(--night-000), 0 0 6px var(--night-000), 0 0 14px var(--night-000); opacity: 0; translate: -8px 0; transition: opacity 200ms, translate 300ms var(--ease-out); pointer-events: none; }
  .on { opacity: 1; translate: none; }
  @media (prefers-reduced-motion: reduce) { span { transition: none; } }
</style>
