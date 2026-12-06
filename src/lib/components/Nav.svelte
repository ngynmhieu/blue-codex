<script lang="ts">
  import type { Snippet } from 'svelte';

  type Section = 'library' | 'prepare' | 'play' | 'settings' | 'eval';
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
    { id: 'prepare', label: 'Prepare', href: '/prepare' },
    { id: 'play', label: 'Play', href: '/play' },
  ];
</script>

<header class="nav">
  <a class="brand" href="/">
    <svg class="mark" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect x="3" y="2" width="16" height="18" rx="2" fill="none" stroke="var(--lapis)" stroke-width="1.5" />
      <path d="M7 2v18" stroke="var(--lapis)" stroke-width="1.5" />
      <circle cx="13" cy="9" r="2" fill="var(--gold)" />
    </svg>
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

  <div class="right">
    <a
      class="link link--small"
      href="/eval"
      aria-current={active === 'eval' ? 'page' : undefined}>Model test</a>
    <a
      class="link"
      href="/settings/models"
      aria-current={active === 'settings' ? 'page' : undefined}>Settings</a>
    {#if status}<div class="status">{@render status()}</div>{/if}
  </div>
</header>

<style>
  .nav {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: 64px;
    padding: 0 var(--space-6);
    border-bottom: 1px solid var(--line);
  }
  .brand { display: inline-flex; align-items: center; gap: var(--space-2); color: var(--ink); text-decoration: none; justify-self: start; }
  .wordmark { font-family: var(--font-display); font-weight: 500; font-size: 24px; line-height: 1; }
  .sections { display: flex; gap: var(--space-8); }
  .right { display: flex; align-items: center; gap: var(--space-6); justify-self: end; }
  .link {
    font-family: var(--font-ui);
    font-stretch: 75%;
    font-weight: 500;
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-muted);
    text-decoration: none;
    padding: var(--space-2) 0;
    border-bottom: 2px solid transparent;
    transition: color var(--dur-hover) var(--ease-out), border-color var(--dur-hover) var(--ease-out);
  }
  .link--small { font-size: 12px; color: var(--ink-faint); }
  .link:hover { color: var(--ink); }
  .link[aria-current='page'] { color: var(--ink); border-bottom-color: var(--gold); }
  .link:focus-visible, .brand:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
</style>
