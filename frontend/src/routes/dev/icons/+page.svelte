<script lang="ts">
  /**
   * Dev-only page that makes the app icon and favicon from the dithered logo.
   * It draws the resting logo (light at the top-left corner, no pointer) at each icon
   * size, scaled up by whole cells with nearest-neighbour, and the button POSTs the PNGs
   * (and the .ico) to the dev-only Vite endpoint `/__dev/icons/<name>`, which writes
   * them into the repo (vite-plugins/devIconWriter.js). In a production build it
   * redirects to `/` and renders nothing. Re-run it after any logo change.
   * See frontend/docs/dithering_guidelines.md, "Making the app icon".
   */
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { BAYER8, LOGO_LETTER, codexLogo, rasterizeLogoParts, readPalette, tone } from '$lib/shared/dither';
  import { encodeIco } from '$lib/shared/dither/ico';

  const dev = import.meta.env.DEV;
  const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
  const ICO_SIZES = [16, 24, 32, 48, 64, 256];
  /** Files written: name on the endpoint and the pixel size of its PNG. */
  const FILES = [
    ['32x32.png', 32],
    ['64x64.png', 64],
    ['128x128.png', 128],
    ['128x128@2x.png', 256],
    ['icon.png', 512],
    ['favicon.png', 64],
  ] as const;

  let canvases: Record<number, HTMLCanvasElement> = $state({});
  let status = $state('');
  let busy = $state(false);
  let ready = $state(false);

  /** Paints the resting logo at `size` pixels: grid min(size, 64), each cell size/grid pixels. */
  function paint(canvas: HTMLCanvasElement, size: number) {
    const n = Math.min(size, 64);
    const cell = size / n;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const [dark, mid, bright] = readPalette('night');
    const colours = [dark, mid, bright];
    const scene = codexLogo(rasterizeLogoParts(n));
    const light = { x: 0.5, y: 0.5, on: 0 };
    ctx.clearRect(0, 0, size, size);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const L = scene((c + 0.5) / n, (r + 0.5) / n, 0, light, 1);
        if (L < 0) continue;
        const [R, G, B] = colours[tone(L, BAYER8[r % 8][c % 8])];
        ctx.fillStyle = `rgb(${R} ${G} ${B})`;
        ctx.fillRect(Math.round(c * cell), Math.round(r * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  async function pngBytes(size: number): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    paint(canvas, size);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error(`No PNG for ${size}`);
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function send(name: string, bytes: Uint8Array) {
    const res = await fetch(`/__dev/icons/${encodeURIComponent(name)}`, {
      method: 'POST',
      body: bytes as BodyInit,
    });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
  }

  async function writeAll() {
    busy = true;
    status = 'Writing...';
    try {
      for (const [name, size] of FILES) await send(name, await pngBytes(size));
      const images = [];
      for (const size of ICO_SIZES) images.push({ size, png: await pngBytes(size) });
      await send('icon.ico', encodeIco(images));
      status = `Wrote ${FILES.length + 1} files.`;
    } catch (e) {
      status = `Failed: ${e instanceof Error ? e.message : e}`;
    } finally {
      busy = false;
    }
  }

  onMount(async () => {
    if (!dev) {
      void goto('/');
      return;
    }
    await document.fonts.load(LOGO_LETTER.font, LOGO_LETTER.text);
    for (const size of SIZES) paint(canvases[size], size);
    ready = true;
  });
</script>

{#if dev}
  <main class="icons">
    <h1>App icon</h1>
    <p>The resting logo at each size. Write icon files saves them into the repo.</p>
    <button type="button" class="write" disabled={busy || !ready} onclick={writeAll}>
      Write icon files
    </button>
    <p role="status">{status}</p>
    <div class="sizes">
      {#each SIZES as size (size)}
        <figure>
          <canvas bind:this={canvases[size]} width={size} height={size}></canvas>
          <figcaption>{size}</figcaption>
        </figure>
      {/each}
    </div>
  </main>
{/if}

<style>
  .icons {
    padding: 2rem;
    color: var(--text, inherit);
  }
  .sizes {
    display: flex;
    flex-wrap: wrap;
    gap: 1.5rem;
    align-items: flex-end;
    margin-top: 1rem;
  }
  canvas {
    display: block;
    image-rendering: pixelated;
    background: var(--night-200, transparent);
  }
  figure {
    margin: 0;
  }
</style>
