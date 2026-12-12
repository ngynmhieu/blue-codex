import { describe, expect, it } from 'vitest';
import type { Character } from '../api';
import { layoutSky, nearestInDirection, skyLinks } from './sky';

const char = (name: string, aliases: string[] = [], to: string[] = []): Character => ({
  name,
  aliases,
  description: '',
  arc: [],
  addresses: to.map((t) => ({ to: t, since: null, vi_self: 'tôi', vi_other: 'cậu', note: null })),
});

const ramza = char('Ramza', ['Ramza Beoulve'], ['Delita']);
const delita = char('Delita', ['Delita Heiral'], ['Ramza Beoulve']);
const alma = char('Alma', [], ['Ramza', 'Ramza']);
const ovelia = char('Ovelia', [], []);

describe('skyLinks', () => {
  it('joins two characters who address each other once, by name or alias', () => {
    expect(skyLinks([ramza, delita])).toEqual([[0, 1]]);
  });

  it('orders each pair low to high and skips unknown names', () => {
    expect(skyLinks([ovelia, ramza, char('Mustadio', [], ['Nobody']), alma])).toEqual([[1, 3]]);
  });
});

describe('skyLinks with a shared alias', () => {
  it('gives the alias to the same character whatever the order, as layoutSky does', () => {
    const knightA = char('Agrias', ['The Knight']);
    const knightB = char('Meliadoul', ['The Knight']);
    const squire = char('Squire', [], ['The Knight']);
    const named = (cast: Character[]) =>
      skyLinks(cast).map(([a, b]) => [cast[a].name, cast[b].name].sort().join('+'));
    expect(named([knightA, knightB, squire])).toEqual(['Agrias+Squire']);
    expect(named([squire, knightB, knightA])).toEqual(['Agrias+Squire']);
  });
});

describe('layoutSky', () => {
  const inside = (p: { x: number; y: number }) => p.x >= 0.08 && p.x <= 0.92 && p.y >= 0.08 && p.y <= 0.92;

  it('gives nothing for no characters', () => {
    expect(layoutSky([])).toEqual([]);
  });

  it('places one character inside the margins', () => {
    const pts = layoutSky([ramza]);
    expect(pts).toHaveLength(1);
    expect(inside(pts[0])).toBe(true);
  });

  it('gives each name the same place whatever the order', () => {
    const cast = [ramza, delita, alma, ovelia];
    const a = layoutSky(cast);
    const b = layoutSky([...cast].reverse());
    cast.forEach((_, i) => expect(b[cast.length - 1 - i]).toEqual(a[i]));
  });

  it('is deterministic and keeps every star within 0.08..0.92', () => {
    const cast = Array.from({ length: 25 }, (_, i) => char(`Person ${i}`, [], i > 0 ? [`Person ${i - 1}`] : []));
    const a = layoutSky(cast);
    expect(layoutSky(cast)).toEqual(a);
    expect(a.every(inside)).toBe(true);
  });

  it('keeps linked characters closer than unlinked ones', () => {
    const [r, d, , o] = layoutSky([ramza, delita, alma, ovelia]);
    const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
    expect(dist(r, d)).toBeLessThan(dist(d, o));
  });
});

describe('nearestInDirection', () => {
  const pts = [
    { x: 0.5, y: 0.5 },
    { x: 0.8, y: 0.52 },
    { x: 0.6, y: 0.9 },
    { x: 0.2, y: 0.2 },
  ];

  it('finds the nearest point that way, favouring the straight line', () => {
    expect(nearestInDirection(pts, 0, 'right')).toBe(1);
    expect(nearestInDirection(pts, 0, 'down')).toBe(2);
    expect(nearestInDirection(pts, 0, 'up')).toBe(3);
    expect(nearestInDirection(pts, 0, 'left')).toBe(3);
  });

  it('gives null when nothing lies that way', () => {
    expect(nearestInDirection(pts, 1, 'right')).toBeNull();
    expect(nearestInDirection(pts, 3, 'up')).toBeNull();
  });

  it('gives null with one point', () => {
    expect(nearestInDirection([{ x: 0.5, y: 0.5 }], 0, 'left')).toBeNull();
  });
});
