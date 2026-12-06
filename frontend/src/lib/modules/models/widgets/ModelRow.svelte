<script lang="ts">
  import {
    downloadModel,
    loadModel,
    pickGguf,
    setModelEndpoint,
    setModelFile,
    setTranslator,
    unloadModel,
    type DownloadProgress,
    type ModelStatus,
  } from '../api';
  import { errorText } from '$lib/shared/api';

  type Busy = 'download' | 'load' | 'unload' | 'file' | 'server' | 'translator';

  let {
    model,
    progress = null,
    onchange,
    ondownloadend,
    testRunning = false,
  }: {
    model: ModelStatus;
    /** Latest `model-download` event for this model, while it downloads. */
    progress?: DownloadProgress | null;
    /** Something changed on disk or in the runner: reload the list. */
    onchange?: () => void;
    /** The download finished or failed: drop its progress. */
    ondownloadend?: () => void;
    /** The model test owns the graphics card: no loading or unloading. */
    testRunning?: boolean;
  } = $props();

  let busy = $state<Busy | null>(null);
  let error = $state<string | null>(null);
  let serverOpen = $state(false);
  let serverUrl = $state('');

  const roleNames = { builder: 'Builds knowledge', translator: 'Translates' } as const;
  const roles = $derived(model.roles.map((r) => roleNames[r]).join(' · '));
  const canTranslate = $derived(model.roles.includes('translator'));
  const downloading = $derived(busy === 'download' || progress !== null);
  const percent = $derived(
    progress?.total ? Math.min(100, Math.floor((progress.done * 100) / progress.total)) : null,
  );

  const status = $derived.by((): { text: string; state: 'ok' | 'warn' | 'off' } => {
    if (busy === 'load') return { text: 'Loading', state: 'warn' };
    if (downloading) return { text: 'Downloading', state: 'warn' };
    if (model.loaded) return { text: 'Loaded', state: 'ok' };
    if (model.location === 'file') return { text: 'On this PC', state: 'off' };
    if (model.location === 'endpoint') return { text: 'Uses a running server', state: 'off' };
    return { text: 'Not found on this PC', state: 'warn' };
  });

  const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
  const progressText = $derived.by(() => {
    if (!progress) return 'Starting download';
    if (progress.total) return `${percent}% · ${gb(progress.done)} of ${gb(progress.total)} GB`;
    return `${gb(progress.done)} GB`;
  });

  async function run(kind: Busy, action: () => Promise<unknown>) {
    busy = kind;
    error = null;
    try {
      await action();
      onchange?.();
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = null;
    }
  }

  const download = () => run('download', () => downloadModel(model.id)).finally(() => ondownloadend?.());
  const load = () => run('load', () => loadModel(model.id));
  const unload = () => run('unload', () => unloadModel());
  const useAsTranslator = () => run('translator', () => setTranslator(model.id));

  async function chooseFile() {
    error = null;
    let path: string | null;
    try {
      path = await pickGguf();
    } catch (e) {
      error = errorText(e);
      return;
    }
    if (path) await run('file', () => setModelFile(model.id, path));
  }

  function toggleServer() {
    serverOpen = !serverOpen;
    if (serverOpen) serverUrl = model.location === 'endpoint' ? (model.detail ?? '') : '';
  }

  function saveServer(e: SubmitEvent) {
    e.preventDefault();
    const url = serverUrl.trim();
    run('server', () => setModelEndpoint(model.id, url === '' ? null : url));
  }
</script>

<article class="model" aria-labelledby="model-{model.id}">
  <div class="info">
    <div class="title">
      <h2 class="name" id="model-{model.id}">{model.name}</h2>
      {#if model.is_translator}
        <span class="bc-label bc-label--gold">Translator</span>
      {/if}
    </div>
    <p class="roles">{roles}</p>

    <div class="where">
      <span class="bc-status" data-state={status.state}>{status.text}</span>
      {#if model.detail}<span class="detail">{model.detail}</span>{/if}
    </div>

    {#if downloading}
      <div class="progress">
        <div
          class="bar"
          role="progressbar"
          aria-label="Downloading {model.name}"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
        >
          <b style:width="{percent ?? 0}%"></b>
        </div>
        <span class="meta">{progressText}</span>
      </div>
    {/if}

    <div class="links">
      {#if !downloading}
        <button class="bc-btn bc-btn--ghost" type="button" disabled={busy !== null} onclick={chooseFile}>Choose file…</button>
      {/if}
      <button class="bc-btn bc-btn--ghost" type="button" aria-expanded={serverOpen} onclick={toggleServer}>Use a running server…</button>
      {#if canTranslate && !model.is_translator}
        <button class="bc-btn bc-btn--ghost" type="button" disabled={busy !== null} onclick={useAsTranslator}>Use as translator</button>
      {/if}
    </div>

    {#if serverOpen}
      <form class="server bc-field" onsubmit={saveServer}>
        <label class="bc-label" for="server-{model.id}">Server URL</label>
        <div class="server__row">
          <input
            id="server-{model.id}"
            class="bc-field__control"
            type="text"
            inputmode="url"
            spellcheck="false"
            autocomplete="off"
            placeholder="http://192.168.1.5:8080"
            bind:value={serverUrl}
          />
          <button class="bc-btn bc-btn--outline" type="submit" disabled={busy !== null}>Save</button>
        </div>
        <p class="hint">An OpenAI-compatible server already running this model. Leave empty to stop using it.</p>
      </form>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>

  <div class="actions">
    {#if model.location === 'missing' && !downloading}
      <button class="bc-btn bc-btn--outline" type="button" disabled={busy !== null} onclick={download}>Download</button>
    {:else if model.location === 'file' && model.loaded}
      <button class="bc-btn bc-btn--outline" type="button" disabled={busy !== null || testRunning} onclick={unload}>Unload</button>
    {:else if model.location === 'file'}
      <button class="bc-btn bc-btn--outline" type="button" disabled={busy !== null || testRunning} onclick={load}>
        {busy === 'load' ? 'Loading…' : 'Load'}
      </button>
    {/if}
    {#if testRunning && model.location === 'file'}<span class="locked">In use by the model test</span>{/if}
  </div>
</article>

<style>
  .model {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-6);
    padding: var(--space-6) 0;
    border-top: 1px solid var(--line);
  }
  .info { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
  .title { display: flex; align-items: baseline; gap: var(--space-3); }
  .name { margin: 0; font-family: var(--font-display); font-weight: 500; font-size: 28px; line-height: 1.05; }
  .roles { margin: 0; font-size: 13px; color: var(--ink-muted); }

  .where { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2) var(--space-4); }
  .detail { font-family: var(--font-code); font-size: 12px; color: var(--ink-faint); overflow-wrap: anywhere; }

  .progress { display: flex; flex-direction: column; gap: var(--space-2); max-width: 480px; }
  .bar { height: 4px; background: var(--night-300); border-radius: var(--radius-full); overflow: hidden; }
  .bar b { display: block; height: 100%; background: var(--lapis); transition: width var(--dur-hover) var(--ease-out); }
  .meta { font-size: 13px; color: var(--ink-faint); }

  .links { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-left: calc(-1 * var(--space-2)); }
  .links .bc-btn { min-height: 32px; font-size: 13px; }

  .server { max-width: 560px; padding-top: var(--space-2); }
  .server__row { display: flex; gap: var(--space-2); }
  .server__row input { flex: 1; min-width: 0; }
  .hint { margin: 0; font-size: 13px; color: var(--ink-faint); }

  .error { margin: 0; font-size: 13px; color: var(--warn); overflow-wrap: anywhere; }

  .actions { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-2); }
  .locked { font-size: 12px; color: var(--ink-faint); }
  .actions .bc-btn { min-width: 112px; }
  .bc-btn:disabled { opacity: 0.5; cursor: default; pointer-events: none; }
</style>
