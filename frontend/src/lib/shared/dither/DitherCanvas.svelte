<script lang="ts">
  /**
   * Live dithered art: draws a Scene (a brightness function) through the 8×8 Bayer
   * matrix into three flat tones, one pixel per cell, and shows it enlarged with hard
   * edges. It fills its parent, whose background should be the dark tone.
   *
   * Cells are whole device pixels (cells.ts): `fit` 'inside' keeps them within the box,
   * 'cover' reaches its every edge and may overhang, so the parent should clip. With
   * `lantern`, the pointer over the parent, and keyboard focus inside the nearest focusable
   * ancestor (a link, button or [tabindex] other than -1, else the parent), moves a soft light
   * the scene can use; when the light goes off it also drifts back to the centre. The canvas
   * animates only while that light is still easing. Otherwise it is drawn once, and again when
   * it is laid out, unless `animated` asks for the shared loop (engine.ts) to redraw it every
   * frame. A new `scene` is painted at once, so a still canvas (or reduced motion) still shows
   * a changed selection. Every event that may need a draw wakes the shared loop, which idles
   * otherwise. It is laid out again on a resize and when `cellPx`, `fit` or the display
   * scaling changes; the palette is read from the tokens each time.
   */
  import { onMount, untrack } from 'svelte';
  import { BAYER8, tone } from './bayer';
  import { readPalette, type Ground } from './palette';
  import { cellLayout } from './cells';
  import { register, wake, type Drawable } from './engine';
  import type { Light, Scene } from './scenes';

  let {
    scene,
    cellPx = 4,
    fit = 'inside',
    ground = 'field',
    lantern = false,
    animated = false,
    label,
  }: {
    scene: Scene;
    /** A cell's side in device pixels, a whole number. */
    cellPx?: number;
    fit?: 'inside' | 'cover';
    ground?: Ground;
    lantern?: boolean;
    animated?: boolean;
    label?: string;
  } = $props();

  /** Light easing per frame: position, and the on/off level. */
  const EASE_POS = 0.1;
  const EASE_ON = 0.08;

  let canvas: HTMLCanvasElement;
  /** Paints one frame now; set once mounted. */
  let repaint: () => void = () => {};
  /** Lays the cells out again in the box's last size; set once mounted. */
  let relayout: () => void = () => {};

  onMount(() => {
    const parent = canvas.parentElement;
    const ctx = canvas.getContext('2d');
    if (!parent || !ctx) return;

    const light: Light = { x: 0.5, y: 0.5, on: 0 };
    const target = { x: 0.5, y: 0.5, on: 0 };
    let cells = { w: 0, h: 0 };
    /** The parent's size in CSS px, as last observed. */
    let box = { width: 0, height: 0 };
    let aspect = 1;
    let image: ImageData | null = null;
    let pal = readPalette(ground);

    /** True while the lantern light has not settled. */
    const easing = () =>
      target.on > 0 ||
      light.on > 0.003 ||
      Math.abs(target.x - light.x) > 0.001 ||
      Math.abs(target.y - light.y) > 0.001;

    const drawable: Drawable = {
      visible: false,
      get animated() {
        return animated || (lantern && easing());
      },
      draw,
    };

    function draw(t: number) {
      if (!image) return;
      if (lantern) {
        light.x += (target.x - light.x) * EASE_POS;
        light.y += (target.y - light.y) * EASE_POS;
        light.on += (target.on - light.on) * EASE_ON;
      }
      const { w, h } = cells;
      const px = image.data;
      let i = 0;
      for (let y = 0; y < h; y++) {
        const row = BAYER8[y % 8];
        for (let x = 0; x < w; x++) {
          const L = scene((x + 0.5) / w, (y + 0.5) / h, t, light, aspect);
          if (L < 0) {
            px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0;
          } else {
            const c = pal[tone(L, row[x % 8])];
            px[i] = c[0];
            px[i + 1] = c[1];
            px[i + 2] = c[2];
            px[i + 3] = 255;
          }
          i += 4;
        }
      }
      ctx!.putImageData(image, 0, 0);
    }

    function layout() {
      const { width, height } = box;
      const dpr = window.devicePixelRatio || 1;
      const c = cellLayout(width, height, dpr, cellPx, fit);
      if (c.w === 0 || c.h === 0) {
        image = null;
        return;
      }
      cells = { w: c.w, h: c.h };
      aspect = width / height;
      canvas.width = c.w;
      canvas.height = c.h;
      canvas.style.width = `${c.cssW}px`;
      canvas.style.height = `${c.cssH}px`;
      image = ctx!.createImageData(c.w, c.h);
      pal = readPalette(ground);
      // Setting the size cleared the canvas: paint again now rather than wait for the loop.
      draw(performance.now() / 1000);
      wake();
    }

    const sizeObserver =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver((entries) => {
            const r = entries[0].contentRect;
            box = { width: r.width, height: r.height };
            layout();
          })
        : null;
    sizeObserver?.observe(parent);

    // A change of display scaling (Windows scaling, or another monitor) changes the
    // cells' size while the CSS box may stay the same. The query matches only the
    // current ratio, so it fires once and is set up again for the new one.
    let resolution: MediaQueryList | null = null;
    const watchResolution = () => {
      resolution?.removeEventListener?.('change', onResolution);
      resolution =
        typeof matchMedia === 'function' ? matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`) : null;
      resolution?.addEventListener?.('change', onResolution);
    };
    function onResolution() {
      watchResolution();
      layout();
    }
    watchResolution();

    const seen =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            drawable.visible = entries[entries.length - 1].isIntersecting;
            wake();
          })
        : null;
    if (seen) seen.observe(canvas);
    else drawable.visible = true;

    const point = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      target.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      target.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      target.on = 1;
      wake();
    };
    const off = () => {
      target.on = 0;
      target.x = target.y = 0.5;
      wake();
    };
    const focusIn = () => {
      target.on = 1;
      wake();
    };
    // Focus lands on the link or button around the art, not on the canvas's parent. A
    // tabindex -1 box (the app's scroll area, focused from code after each navigation)
    // is not the user aiming at the art, so it does not count.
    const focusHost = canvas.closest('a,button,[tabindex]:not([tabindex="-1"])') ?? parent;
    if (lantern) {
      parent.addEventListener('pointermove', point);
      parent.addEventListener('pointerleave', off);
      focusHost.addEventListener('focusin', focusIn);
      focusHost.addEventListener('focusout', off);
    }

    const unregister = register(drawable);
    repaint = () => {
      draw(performance.now() / 1000);
      wake();
    };
    relayout = layout;

    return () => {
      unregister();
      sizeObserver?.disconnect();
      resolution?.removeEventListener?.('change', onResolution);
      seen?.disconnect();
      parent.removeEventListener('pointermove', point);
      parent.removeEventListener('pointerleave', off);
      focusHost.removeEventListener('focusin', focusIn);
      focusHost.removeEventListener('focusout', off);
    };
  });

  $effect(() => {
    void scene;
    repaint();
  });

  $effect(() => {
    void cellPx;
    void fit;
    // Untracked: painting reads the scene, which has its own effect above.
    untrack(relayout);
  });
</script>

<canvas
  bind:this={canvas}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
></canvas>

<style>
  canvas {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
    image-rendering: pixelated;
  }
</style>
