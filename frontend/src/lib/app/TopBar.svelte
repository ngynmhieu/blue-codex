<script lang="ts">
  /**
   * The app's own title bar (the window has no system frame). It sits on the same
   * night surface as the page with no line under it: the brand (it leads to the
   * Library, the only section there is), a drag spacer, the optional status, then the window buttons. Only the bar and the spacer carry
   * `data-tauri-drag-region`, so dragging them moves the window and a double click
   * maximises it; links and buttons stay clickable.
   */
  import type { Snippet } from 'svelte';
  import LogoMark from '$lib/shared/ui/LogoMark.svelte';
  import WindowControls from './WindowControls.svelte';

  let {
    status,
  }: {
    /**
     * Right-hand status. Render one `.bc-status` element so it gets the dot:
     * `<span class="bc-status" data-state="ok|warn|off">PC ready</span>`.
     */
    status?: Snippet;
  } = $props();
</script>

<header class="bar" data-tauri-drag-region>
  <a class="brand" href="/" title="Library">
    <LogoMark size={22} />
    <span class="wordmark">Blue Codex</span>
  </a>

  <div class="drag" data-tauri-drag-region></div>

  {#if status}<div class="status">{@render status()}</div>{/if}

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
    gap: 8px;
    padding: 0 10px 0 var(--space-4);
    color: var(--ink);
    text-decoration: none;
  }
  /* The book is as high as the letters. Its box has room around it. */
  .brand > :global(.logo-mark) { margin-left: -3px; }
  .wordmark { font-weight: 600; line-height: 1; }
  .drag { flex: 1; }
  .status { display: flex; align-items: center; padding: 0 var(--space-4); }
  .brand:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
</style>
