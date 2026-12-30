/** Development only: invented games with drawn covers, for `/dev/book`. Nothing here is from a real game. */
import { COVER_H, COVER_W, rnd } from '$lib/shared/dither';
import type { CoverSettings, GameSummary } from '../api';

type Draw = (x: number, y: number, seed: number) => number;
const near = (x: number, y: number, s: number) => Math.exp(-(x * x + y * y) / s);
const wave = (x: number, s: number) => Math.sin(x * 7 + s) * 0.5 + Math.sin(x * 17 + s * 2.3) * 0.25 + Math.sin(x * 41 + s * 5) * 0.1;

/** Brightness 0..1 at a place; the middle of the cover is 0, its height 1. */
const DRAWN: Draw[] = [
  // A moon over hills.
  (x, y, s) => {
    const d = Math.hypot(x - 0.1 * Math.sin(s), y + 0.17);
    let L = d < 0.15 ? 0.75 : 0.42 * Math.exp(-(d - 0.15) * 6);
    for (let k = 0; k < 3; k++) {
      const h = 0.12 + k * 0.13 + wave(x, s + k * 4) * 0.07;
      if (y > h) L = 0.04 + 0.3 * Math.max(0, 1 - (y - h) * 5) * (1 - k * 0.25);
    }
    return L;
  },
  // A sword.
  (x, y) => {
    let L = 0.08 + 0.34 * near(x, y, 0.05);
    if (y > -0.42 && y < 0.18 && Math.abs(x) < 0.032 * Math.min(1, (y + 0.42) * 9)) L = x > 0 ? 0.95 : 0.5;
    if (Math.abs(y - 0.19) < 0.018 && Math.abs(x) < 0.13) L = 0.8;
    if (y > 0.2 && y < 0.33 && Math.abs(x) < 0.017) L = 0.3;
    if (Math.hypot(x, y - 0.35) < 0.03) L = 0.9;
    return L;
  },
  // A planet with a ring.
  (x, y, s) => {
    let L = rnd(Math.floor(x * 70) * 7 + Math.floor(y * 70) * 113 + s) > 0.985 ? 0.6 : 0.04;
    const d = Math.hypot(x, y + 0.04);
    const v = (y + 0.04) * 0.92 - x * 0.4;
    const q = Math.hypot(x * 0.92 + (y + 0.04) * 0.4, v * 3.6);
    if (d < 0.18) L = 0.12 + 0.5 * Math.min(1, Math.max(0, 0.5 - (x + y) * 2.4));
    if (q > 0.24 && q < 0.32 && (v > 0 || d > 0.18)) L = 0.85;
    return L;
  },
  // A rising sun.
  (x, y, s) => {
    const d = Math.hypot(x, y - 0.05);
    if (y > 0.12 + wave(x, s) * 0.05) return 0.05 + 0.12 * Math.max(0, 1 - (y - 0.12) * 4);
    return d < 0.13 ? 0.9 : (Math.sin(Math.atan2(y - 0.05, x) * 16 + s) > 0 ? 0.42 : 0.14) * (1 - d * 0.7);
  },
  // A keep.
  (x, y) => {
    let L = 0.1 + 0.34 * Math.max(0, 0.5 - Math.hypot(x, y + 0.1));
    for (const [c, w, h] of [[-0.2, 0.1, -0.02], [0.2, 0.1, -0.06], [0, 0.16, -0.2]]) {
      const d = Math.abs(x - c);
      if (d < w / 2 && y > h) L = 0.07 + 0.3 * Math.max(0, (x - c) / w + 0.3);
      if (y <= h && d < (y - h + w * 1.1) * 0.5) L = 0.55;
    }
    if (Math.abs(x) < 0.035 && y > 0.16) L = 0.95;
    return y > 0.33 ? 0.04 : L;
  },
  // Like many real covers: bright, busy, with dark figures on white.
  (x, y, s) => {
    for (let k = 0; k < 5; k++) {
      const cx = -0.28 + k * 0.14;
      const top = -0.1 + 0.08 * Math.sin(k * 2.4 + s);
      if (Math.hypot(x - cx, y - top) < 0.04) return 0.5;
      if (y > top + 0.03 && Math.abs(x - cx) < 0.03 + (y - top) * 0.14) return 0.12 + 0.34 * rnd(Math.floor(x * 60) + Math.floor(y * 60) * 41 + k);
    }
    return 0.86 + 0.14 * wave(x * 1.6 + y, s) * wave(y * 2.2 - x, s + 3);
  },
];

const NAMES = [
  'The Long Thaw', 'The Ninth Blade', 'Blue Giant', 'Dawnbreak', 'Keep of Ash', 'The White Parade', 'Moon over Arden', 'Oathsteel',
  'Far Orbit', 'Harvest King', 'Gatehouse', "The Clockmaker's Winter: The First Snow", 'Two Rivers', 'Vow of Iron', 'Ring of Ends',
  "The Clockmaker's Winter: The Last Bell", 'Lanterns over Hollow Bay and the Sea Beyond', 'Crowd of Birds',
];

const settings = (n: number): CoverSettings => ({ version: 1, pixel: n % 9 === 7 ? 'bold' : 'fine', gold: 0.06, brightness: 0, contrast: 1, detail: 0 });

/** Number 8 has no cover, 9 one that cannot be read, 10 no Brief; 13 cannot be read at all; the cover of 4 is slow. */
export function inventedGames(count: number): GameSummary[] {
  return Array.from({ length: count }, (_, n) => ({
    id: `invented-${n}`,
    title: NAMES[n % NAMES.length] + (n < NAMES.length ? '' : ` ${Math.floor(n / NAMES.length) + 1}`),
    characters: n === 10 ? 0 : 11,
    terms: n === 10 ? 0 : 29,
    scenes: n === 10 ? 0 : 7,
    error: n === 13 ? 'knowledge/terms.json is not valid.' : null,
    cover: n === 8 ? null : settings(n),
  }));
}

export async function inventedCover(id: string): Promise<Uint8Array> {
  const n = Number(id.split('-')[1]);
  await new Promise((done) => setTimeout(done, n === 4 ? 2500 : 30));
  if (n === 9) throw new Error('There is no such cover.');
  const draw = DRAWN[n % DRAWN.length];
  const map = new Uint8Array(COVER_W * COVER_H);
  for (let i = 0; i < map.length; i++)
    map[i] = 255 * Math.min(1, Math.max(0, draw(((i % COVER_W) - COVER_W / 2) / COVER_H, Math.floor(i / COVER_W) / COVER_H - 0.5, n * 1.7 + 1)));
  return map;
}

export const INVENTED_LINE = { title: 'The Long Thaw', en: 'The last boat never came back.', vi: 'Chuyến thuyền cuối không bao giờ trở lại.' };
