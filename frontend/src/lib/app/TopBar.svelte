<script lang="ts">
  /**
   * The app's own title bar (the window has no system frame). It sits on the same
   * night surface as the page with no line under it: brand, the two sections, a drag
   * spacer, the optional status, then the window buttons. The bar and the spacer carry
   * `data-tauri-drag-region`, so dragging them moves the window and a double click
   * maximises it; links and buttons stay clickable.
   */
  import type { Snippet } from 'svelte';
  import LogoMark from '$lib/shared/ui/LogoMark.svelte';
  import WindowControls from './WindowControls.svelte';

  type Section = 'library' | 'play';
  let {
    active,
    status,
  }: {
    active: Section;
    /**
     * Right-hand status. Render one `.bc-status` element so it gets the dot:
     * `<span class="bc-status" data-state="ok|warn|off">PC ready</span>`.
     */
    status?: Snippet;
  } = $props();

  const links: { id: Section; label: string; href: string }[] = [
    { id: 'library', label: 'Library', href: '/' },
    { id: 'play', label: 'Play', href: '/play' },
  ];
</script>

<header class="bar" data-tauri-drag-region>
  <a class="brand" href="/">
    <LogoMark size={22} />
    <span class="wordmark">Blue Codex</span>
  </a>

  <nav class="sections" aria-label="Sections">
    {#each links as link (link.id)}
      <a
        class="link"
        href={link.href}
        aria-current={active === link.id ? 'page' : undefined}>{link.label}</a>
    {/each}
  </nav>

  <div class="drag" data-tauri-drag-region></div>

  {#if status}<div class="status" data-tauri-drag-region>{@render status()}</div>{/if}

  <WindowControls />
</header>

<style>
  .bar {
    display: flex;
    align-items: stretch;
    height: var(--titlebar-h);
    flex: none;
    background: var(--night-100);
    user-select: none;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 10px 0 var(--space-4);
    color: var(--ink);
    text-decoration: none;
  }
  .wordmark { font-family: var(--font-display); font-weight: 600; font-size: 19px; line-height: 1; }
  .sections { display: flex; align-items: stretch; gap: 2px; margin-left: 22px; }
  .drag { flex: 1; }
  .status { display: flex; align-items: center; padding: 0 var(--space-4); }
  .link {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 var(--space-3);
    font-family: var(--font-ui);
    font-stretch: 75%;
    font-weight: 500;
    font-size: 12px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--ink-muted);
    text-decoration: none;
    transition: color var(--dur-hover) var(--ease-out);
  }
  .link::after {
    content: '';
    position: absolute;
    left: var(--space-3);
    right: var(--space-3);
    bottom: var(--space-2);
    height: 2px;
    background: transparent;
    transition: background var(--dur-hover) var(--ease-out);
  }
  .link:hover { color: var(--ink); }
  .link[aria-current='page'] { color: var(--ink); }
  .link[aria-current='page']::after { background: var(--gold); }
  .link:focus-visible, .brand:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
</style>
