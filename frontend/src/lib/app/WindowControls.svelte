<script lang="ts">
  /**
   * The window's own Minimise, Maximise/Restore and Close buttons (the window has no
   * system frame, see tauri.conf.json `decorations: false`). They call Tauri's window
   * API; the middle label follows `isMaximized()` and is read again on every resize.
   * Outside Tauri (Vite alone in a browser) there is no window: the buttons render and
   * do nothing.
   */
  import { onMount } from 'svelte';
  import { getCurrentWindow, type Window } from '@tauri-apps/api/window';

  function currentWindow(): Window | null {
    try {
      return getCurrentWindow();
    } catch {
      return null;
    }
  }

  const win = currentWindow();
  let maximised = $state(false);

  function call(fn: (w: Window) => Promise<unknown>) {
    if (!win) return;
    fn(win).catch(() => {});
  }

  onMount(() => {
    if (!win) return;
    let alive = true;
    let unlisten: (() => void) | null = null;
    const read = () =>
      win.isMaximized().then(
        (m) => alive && (maximised = m),
        () => {},
      );
    read();
    win.onResized(read).then(
      (u) => (alive ? (unlisten = u) : u()),
      () => {},
    );
    return () => {
      alive = false;
      unlisten?.();
    };
  });
</script>

<div class="controls">
  <button type="button" class="ctl" aria-label="Minimise" title="Minimise" onclick={() => call((w) => w.minimize())}>
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" /></svg>
  </button>
  <button
    type="button"
    class="ctl"
    aria-label={maximised ? 'Restore' : 'Maximise'}
    title={maximised ? 'Restore' : 'Maximise'}
    onclick={() => call((w) => w.toggleMaximize())}>
    {#if maximised}
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0.5 2.5h7v7h-7z M2.5 2.5v-2h7v7h-2" /></svg>
    {:else}
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0.5 0.5h9v9h-9z" /></svg>
    {/if}
  </button>
  <button type="button" class="ctl ctl--close" aria-label="Close" title="Close" onclick={() => call((w) => w.close())}>
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" /></svg>
  </button>
</div>

<style>
  .controls { display: flex; align-self: stretch; }
  .ctl {
    width: 46px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    cursor: var(--pointer-arrow, default);
    transition: background var(--dur-hover) var(--ease-out), color var(--dur-hover) var(--ease-out);
  }
  .ctl:hover { background: var(--night-300); color: var(--ink); }
  .ctl--close:hover { background: var(--warn); color: var(--night-000); }
  .ctl:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 1; }
</style>
