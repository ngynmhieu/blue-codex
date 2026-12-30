/**
 * The book drawn by the graphics card: the night, the pages, and a page that bends as it
 * turns, all as brightness first and dithered in one go at the end.
 */
import { readPalette, startGl, type Picture } from '$lib/shared/dither';
import { PAPER, type Box, type PagePicture } from '$lib/shared/paper';
import { bookShape, opened, type Area } from './layout';
import { DITHER, FULL, NIGHT, PAGE_LIGHT, PAGE_SHAPE } from './shaders';

export type Side = 'L' | 'R';
export type Pages = Map<string, PagePicture>;

export interface View {
  at: number;
  spreads: number;
  /** Seconds, for the stars; 0 when they stand still. */
  t: number;
  /** The light under the pointer, in CSS pixels, and how much it is on. */
  light: { x: number; y: number; on: number };
  /** Do the sharp words of this spread lie above its picture? */
  sharp: (spread: number) => boolean;
}

export interface Stage {
  resize(area: Area): void;
  /** A page has a new picture, or only a part of it; without a picture it is forgotten. */
  page(key: string, picture?: PagePicture, part?: Box): void;
  draw(view: View): void;
  /** Graphics memory of all pictures, in bytes. */
  bytes(): number;
  stop(): void;
}

export const pageKey = (spread: number, side: Side) => `${spread}${side}`;

/** The mesh of a page: finer at the top, where the paper curls. */
const ACROSS = 64;
const DOWN = 40;
/** How far the page bends in the middle of its turn. */
const BEND = 1.1;
/** The stack of pages behind, wider the more pages it has. */
const STACK = { least: 0.006, most: 0.022 };

/** Null where the graphics card cannot do it. */
export function createStage(canvas: HTMLCanvasElement): Stage | null {
  const made = startGl(canvas);
  if (!made) return null;
  const { gl, program, picture, patch, free, pattern, bytes } = made;

  const night = program(FULL, NIGHT);
  const leaf = program(PAGE_SHAPE, PAGE_LIGHT);
  const dither = program(FULL, DITHER);

  const buffer = (data: Float32Array<ArrayBuffer>) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const quad = buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  const points: number[] = [];
  const corners: number[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++) points.push(i / ACROSS, (j / DOWN) ** 2);
  for (let j = 0; j < DOWN; j++)
    for (let i = 0; i < ACROSS; i++) {
      const a = j * (ACROSS + 1) + i;
      const below = a + ACROSS + 1;
      corners.push(a, a + 1, below, a + 1, below + 1, below);
    }
  const mesh = buffer(new Float32Array(points));
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);

  const ranks = pattern();
  const blank = picture(1, 1, new Uint8Array([PAPER, PAPER]));
  const pages = new Map<string, Picture & { w: number; h: number }>();
  const depth = gl.createRenderbuffer();
  const target = gl.createFramebuffer();
  let scene: Picture | null = null;
  let area: Area = { width: 0, height: 0, cell: 1 };
  /** The canvas in CSS pixels: whole cells, so a little more than the area. */
  let R: [number, number] = [0, 0];
  const colours = readPalette('night').map((c) => c.map((v) => v / 255));

  const bind = (unit: number, texture: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  };
  const full = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    resize(next) {
      area = next;
      const w = (canvas.width = Math.max(1, Math.ceil(area.width / area.cell)));
      const h = (canvas.height = Math.max(1, Math.ceil(area.height / area.cell)));
      R = [w * area.cell, h * area.cell];
      canvas.style.width = `${R[0]}px`;
      canvas.style.height = `${R[1]}px`;
      if (scene) free(scene);
      gl.activeTexture(gl.TEXTURE0);
      scene = picture(w, h, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene.texture, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    },

    page(key, next, part) {
      gl.activeTexture(gl.TEXTURE0);
      const old = pages.get(key);
      if (next && old && part && old.w === next.w && old.h === next.h) {
        if (part.w > 0 && part.h > 0) patch(old, next.data, next.w, part);
        return;
      }
      if (old) free(old);
      if (next) pages.set(key, { ...picture(next.w, next.h, next.data, true), w: next.w, h: next.h });
      else pages.delete(key);
    },

    draw({ at, spreads, t, light, sharp }) {
      if (!scene || gl.isContextLost()) return;
      const { spread, turn, open } = opened(at, spreads);
      const book = bookShape(area, open);
      const pointer = [light.x, light.y, light.on] as const;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(night.program);
      gl.uniform2f(night.at.R, ...R);
      gl.uniform1f(night.at.mid, book.middle);
      gl.uniform1f(night.at.cell, area.cell);
      gl.uniform1f(night.at.t, t);
      gl.uniform1f(night.at.o, open);
      gl.uniform3f(night.at.mouse, ...pointer);
      full();

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const u = leaf.at;
      gl.useProgram(leaf.program);
      gl.uniform2f(u.R, ...R);
      gl.uniform1f(u.mid, book.middle);
      gl.uniform1f(u.cell, area.cell);
      gl.uniform3f(u.mouse, ...pointer);
      gl.uniform1i(u.A, 0);
      gl.uniform1i(u.B, 1);
      gl.uniform1f(u.top, book.top);
      gl.uniform1f(u.h, book.height);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // The outer edge of the turning page, for the shadow that it throws.
      const angle = Math.PI * turn;
      const bend = BEND * Math.sin(angle) + 0.0008;
      const start = angle - bend * 0.35;
      gl.uniform1f(u.shX, (Math.sin(start + bend) - Math.sin(start)) / bend);

      const texture = (n: number, side: Side) => pages.get(pageKey(n, side))?.texture ?? blank.texture;
      /** `front` and `back` as [spread, side]. */
      const lay = (th: number, front: [number, Side], back: [number, Side], z: number, shadow: number, half = book.half, stack = false) => {
        bind(0, texture(...front));
        bind(1, texture(...back));
        gl.uniform2f(u.words, sharp(front[0]) ? 0 : 1, sharp(back[0]) ? 0 : 1);
        gl.uniform1f(u.half_, half);
        gl.uniform1f(u.th, th);
        gl.uniform1f(u.z0, z);
        gl.uniform1f(u.shA, shadow);
        gl.uniform1i(u.mode, stack ? 1 : 0);
        gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0);
      };
      const read = (at + 0.6) / spreads;
      const stack = (share: number) => book.half * (1 + STACK.least + STACK.most * Math.max(0, share));
      const [here, next] = [spread, spread + 1];
      lay(0, [here, 'R'], [here, 'R'], -0.02, 0, stack(1 - read), true);
      lay(Math.PI, [here, 'R'], [here, 'R'], -0.02, 0, stack(read), true);
      const shadow = Math.sin(angle);
      lay(0, [next, 'R'], [next, 'R'], 0, shadow);
      lay(Math.PI, [here, 'L'], [here, 'L'], 0, shadow);
      lay(turn <= 0 ? 0 : turn >= 1 ? Math.PI : angle, [here, 'R'], [next, 'L'], 0.01, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(dither.program);
      bind(1, ranks.texture);
      bind(0, scene.texture);
      gl.uniform1i(dither.at.S, 0);
      gl.uniform1i(dither.at.M, 1);
      gl.uniform3fv(dither.at.D, colours[0]);
      gl.uniform3fv(dither.at.I, colours[1]);
      gl.uniform3fv(dither.at.G, colours[2]);
      full();
    },

    bytes,
    stop() {
      for (const p of pages.values()) free(p);
      pages.clear();
      if (scene) free(scene);
      scene = null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
