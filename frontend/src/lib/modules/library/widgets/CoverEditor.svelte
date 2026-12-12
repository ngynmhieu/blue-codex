<script lang="ts">
  /**
   * Poster to cover: a modal dialog to choose (or drop) a poster, crop it to 3:4 by
   * dragging and zooming, tune the conversion with a live dithered preview, and save
   * the light map. The poster itself is never stored, and nothing is written before
   * Save. Escape or Cancel closes it without saving; Tab stays inside.
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import {
    DEFAULT_COVER,
    DitherCanvas,
    coverCellPx,
    cropBox,
    cropTo,
    lightMapScene,
    toLightMap,
    type Crop,
  } from '$lib/shared/dither';
  import { setCover, type CoverSettings } from '../api';

  let {
    id,
    initial,
    onsaved,
    oncancel,
  }: { id: string; initial: CoverSettings | null; onsaved: () => void; oncancel: () => void } = $props();

  /** The decoded poster, kept in memory only while the editor is open. */
  interface Source {
    img: CanvasImageSource & { close?: () => void };
    w: number;
    h: number;
  }

  // The editor starts from the cover's earlier settings, read once when it opens.
  // svelte-ignore state_referenced_locally
  let settings = $state<CoverSettings>({ ...(initial ?? DEFAULT_COVER) });
  let source = $state.raw<Source | null>(null);
  let crop = $state<Crop>({ cx: 0.5, cy: 0.5, zoom: 1 });
  let error = $state<string | null>(null);
  let saving = $state(false);
  let over = $state(false);

  let dialog: HTMLDialogElement;
  let box = $state<HTMLElement>();

  /** The cropped 240×320 pixels (or why they could not be drawn). */
  const pixels = $derived.by(() => {
    if (!source) return null;
    try {
      return { data: cropTo(source.img, source.w, source.h, crop).data, error: null };
    } catch (e) {
      return { data: null, error: errorText(e) };
    }
  });
  const map = $derived(pixels?.data ? toLightMap(pixels.data, settings) : null);
  const preview = $derived(map ? lightMapScene(map, settings.gold) : null);
  const shownError = $derived(error ?? pixels?.error ?? null);

  /** False once the editor has closed: a poster still decoding is then dropped. */
  let alive = true;
  /** The latest load; an earlier one that finishes later is dropped. */
  let loadToken = 0;
  /** The pending crop-drag frame (at most one conversion per frame). */
  let frame: number | null = null;

  onMount(() => {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    focusables()[0]?.focus();
    return () => {
      alive = false;
      if (frame !== null) cancelAnimationFrame(frame);
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      source?.img.close?.();
    };
  });

  const focusables = () =>
    [...dialog.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]')].filter((el) => !(el as HTMLButtonElement).disabled);

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      oncancel();
    } else if (e.key === 'Tab') {
      const list = focusables();
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  }

  async function load(file: File | undefined) {
    if (!file) return;
    const token = ++loadToken;
    error = null;
    try {
      const bmp = await createImageBitmap(file);
      if (!alive || token !== loadToken) {
        // The editor closed, or a newer poster was chosen meanwhile.
        bmp.close?.();
        return;
      }
      source?.img.close?.();
      source = { img: bmp, w: bmp.width, h: bmp.height };
      crop = { cx: 0.5, cy: 0.5, zoom: 1 };
    } catch {
      if (alive && token === loadToken) error = 'This file is not a picture Blue Codex can read. Try a PNG, JPEG or WebP.';
    }
  }

  /** Moves the crop centre, kept where the crop box stays inside the poster. */
  function moveTo(cx: number, cy: number, zoom = crop.zoom) {
    if (!source) return;
    const { sw, sh } = cropBox(source.w, source.h, { cx, cy, zoom });
    const hx = sw / 2 / source.w;
    const hy = sh / 2 / source.h;
    crop = {
      cx: Math.min(1 - hx, Math.max(hx, cx)),
      cy: Math.min(1 - hy, Math.max(hy, cy)),
      zoom,
    };
  }

  let drag: { x: number; y: number; cx: number; cy: number } | null = null;
  function down(e: PointerEvent) {
    if (!source) return;
    box?.setPointerCapture?.(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy };
  }
  /** The latest pointer position of a drag, applied once per frame. */
  let pending: { x: number; y: number } | null = null;
  function move(e: PointerEvent) {
    if (!drag) return;
    pending = { x: e.clientX, y: e.clientY };
    if (frame === null) frame = requestAnimationFrame(applyDrag);
  }
  function applyDrag() {
    frame = null;
    const p = pending;
    pending = null;
    if (!p || !drag || !source || !box) return;
    const r = box.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const { sw, sh } = cropBox(source.w, source.h, crop);
    // Dragging the picture right shows more of its left side: the crop centre moves left.
    moveTo(drag.cx - ((p.x - drag.x) / r.width) * (sw / source.w), drag.cy - ((p.y - drag.y) / r.height) * (sh / source.h));
  }
  function up() {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      applyDrag();
    }
    drag = null;
  }

  function arrows(e: KeyboardEvent) {
    const step = 0.02;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    moveTo(crop.cx + d[0], crop.cy + d[1]);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    over = false;
    load(e.dataTransfer?.files[0]);
  }

  async function save() {
    if (!map || saving) return;
    saving = true;
    error = null;
    try {
      await setCover(id, map, $state.snapshot(settings));
      onsaved();
    } catch (e) {
      error = errorText(e);
    } finally {
      saving = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="cover-editor-title"
  {onkeydown}
  oncancel={(e) => {
    e.preventDefault();
    oncancel();
  }}
>
  <div class="editor">
    <div class="left">
      <span class="bc-label">Cover</span>
      <h2 id="cover-editor-title">{initial ? 'Change the cover' : 'Set the cover'}</h2>

      <div
        class="stage"
        class:has={!!preview}
        role="group"
        aria-label="Poster"
        data-over={over}
        ondragover={(e) => {
          e.preventDefault();
          over = true;
        }}
        ondragleave={() => (over = false)}
        ondrop={drop}
      >
        {#if preview}
          <!-- A 2D pan has no fitting widget role: role="application" takes the drag and the arrow keys. -->
          <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
          <div
            class="crop"
            bind:this={box}
            role="application"
            aria-label="Crop: drag the picture, or move it with the arrow keys"
            tabindex="0"
            onpointerdown={down}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={up}
            onkeydown={arrows}
          >
            {#key settings.pixel}
              <DitherCanvas scene={preview} cellPx={coverCellPx(settings.pixel)} ground="night" label="Cover preview" />
            {/key}
          </div>
        {:else}
          <label class="pick bc-drop" data-over={over}>
            <span class="pick-title">Drop a poster here</span>
            <span>or click to choose a picture</span>
            <input class="file" type="file" accept="image/*" aria-label="Choose a poster" onchange={(e) => load(e.currentTarget.files?.[0])} />
          </label>
        {/if}
      </div>

      {#if preview}
        <label class="slider">
          <span>Zoom <b>×{crop.zoom.toFixed(1)}</b></span>
          <input type="range" min="1" max="4" step="0.1" value={crop.zoom} oninput={(e) => moveTo(crop.cx, crop.cy, +e.currentTarget.value)} />
        </label>
        <label class="bc-btn bc-btn--ghost again">
          Choose another poster
          <input class="file" type="file" accept="image/*" aria-label="Choose another poster" onchange={(e) => load(e.currentTarget.files?.[0])} />
        </label>
      {:else}
        <label class="slider">
          <span>Zoom <b>×1.0</b></span>
          <input type="range" min="1" max="4" step="0.1" value="1" disabled />
        </label>
      {/if}
    </div>

    <div class="right">
      <div class="field">
        <span class="name" id="pixel-label">Pixel size</span>
        <div class="seg" role="group" aria-labelledby="pixel-label">
          <button type="button" aria-pressed={settings.pixel === 'fine'} onclick={() => (settings.pixel = 'fine')}>Fine</button>
          <button type="button" aria-pressed={settings.pixel === 'bold'} onclick={() => (settings.pixel = 'bold')}>Bold</button>
        </div>
      </div>
      <label class="slider">
        <span>Gold amount <b>{Math.round(settings.gold * 100)}%</b></span>
        <input type="range" min="0" max="0.15" step="0.01" bind:value={settings.gold} />
      </label>
      <label class="slider">
        <span>Brightness <b>{Math.round(settings.brightness * 100)}</b></span>
        <input type="range" min="-0.25" max="0.25" step="0.01" bind:value={settings.brightness} />
      </label>
      <label class="slider">
        <span>Contrast <b>{settings.contrast.toFixed(1)}</b></span>
        <input type="range" min="0.8" max="2" step="0.1" bind:value={settings.contrast} />
      </label>
      <label class="slider">
        <span>Edge detail <b>{settings.detail.toFixed(1)}</b></span>
        <input type="range" min="0" max="1.5" step="0.1" bind:value={settings.detail} />
      </label>
      <p class="note">
        Only the brightest part of the poster turns gold. The poster itself is not kept: only the dithered cover is saved,
        when you press Save.
      </p>
      {#if shownError}<p class="error" role="alert">{shownError}</p>{/if}
      <div class="actions">
        <button type="button" class="bc-btn bc-btn--outline" onclick={oncancel}>Cancel</button>
        <button type="button" class="bc-btn bc-btn--primary" disabled={!map || saving} onclick={save}>
          {saving ? 'Saving…' : 'Save cover'}
        </button>
      </div>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(860px, calc(100vw - 2 * var(--space-8)));
    max-height: calc(100vh - 2 * var(--space-8));
    padding: var(--space-8);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--night-200);
    color: var(--ink);
    font-family: var(--font-ui);
  }
  dialog::backdrop { background: var(--night-000); opacity: 0.85; }
  .editor { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: var(--space-8); }
  .left, .right { display: flex; flex-direction: column; gap: var(--space-4); }
  h2 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 36px; line-height: 1; }
  .stage { position: relative; aspect-ratio: 3 / 4; overflow: hidden; border-radius: var(--radius-sm); background: var(--night-100); border: 1px solid var(--line); }
  .crop { position: absolute; inset: 0; cursor: grab; touch-action: none; }
  .crop:active { cursor: grabbing; }
  .crop:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  .pick { position: absolute; inset: 0; cursor: pointer; border-radius: var(--radius-sm); }
  .pick:focus-within { border-color: var(--gold); }
  .pick-title { font-family: var(--font-display); font-size: 24px; color: var(--ink); }
  .file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .again { position: relative; align-self: flex-start; }
  .again:focus-within { outline: 2px solid var(--gold); outline-offset: 2px; }
  .field { display: flex; flex-direction: column; gap: var(--space-2); }
  .name, .slider span { font-size: 14px; color: var(--ink-muted); }
  .slider { display: flex; flex-direction: column; gap: var(--space-2); }
  .slider span { display: flex; justify-content: space-between; }
  .slider b { color: var(--ink); font-weight: 500; }
  .slider input { accent-color: var(--lapis); }
  .slider input:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  .seg { display: inline-flex; align-self: flex-start; border: 1px solid var(--line-strong); border-radius: var(--radius-xs); overflow: hidden; }
  .seg button { appearance: none; border: 0; background: transparent; color: var(--ink-muted); min-height: 36px; padding: 0 16px; font-family: var(--font-ui); font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; transition: background-color var(--dur-hover) var(--ease-out), color var(--dur-hover) var(--ease-out); }
  .seg button + button { border-left: 1px solid var(--line-strong); }
  .seg button:hover { color: var(--ink); }
  .seg button[aria-pressed='true'] { background: var(--field-500); color: var(--ink); }
  .seg button:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  .note { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .error { margin: 0; color: var(--warn); }
  .actions { display: flex; justify-content: flex-end; gap: var(--space-3); margin-top: auto; }
  .bc-btn:disabled { opacity: 0.5; cursor: default; }
  @media (max-width: 760px) { .editor { grid-template-columns: 1fr; } }
</style>
