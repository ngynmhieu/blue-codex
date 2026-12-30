import { beforeEach, expect, it, vi } from 'vitest';
import type { GameSummary } from '../api';

vi.mock('./stamp', () => ({ crestPicture: () => 'crest', pictureOf: (map: Uint8Array) => `cover ${map[0]}` }));

import { createCovers } from './covers.svelte';

const cover = { version: 1, pixel: 'fine', gold: 0.05, brightness: 0, contrast: 1, detail: 0 } as const;
const game = (n: number, more: Partial<GameSummary> = {}): GameSummary => ({ id: `${n}`, title: `Game ${n}`, characters: 1, terms: 1, scenes: 1, error: null, cover, ...more });
const games = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => game(from + i));

/** What is being fetched now; call one to let it arrive. */
let open: Map<string, { done: () => void; fail: () => void }>;
const load = vi.fn((id: string) => new Promise<Uint8Array>((done, fail) => open.set(id, { done: () => done(new Uint8Array([Number(id)])), fail: () => fail(new Error('gone')) })));
const settled = () => new Promise((done) => setTimeout(done));
const arrive = async (...ids: string[]) => {
  for (const id of ids) open.get(id)!.done();
  await settled();
};
beforeEach(() => {
  open = new Map();
  load.mockClear();
});

it('is blank until a cover arrives, and shows the crest without one or with a broken one', async () => {
  const covers = createCovers(load);
  const none = game(3, { cover: null });
  covers.want([game(1), game(2), none]);
  expect([game(1), none].map(covers.of)).toEqual([null, 'crest']);
  open.get('2')!.fail();
  await arrive('1');
  expect([game(1), game(2)].map(covers.of)).toEqual(['cover 1', 'crest']);
  expect(load).toHaveBeenCalledTimes(2);
});

it('fetches four at a time, and not the ones you have left behind', async () => {
  const covers = createCovers(load);
  covers.want(games(0, 9));
  expect(load.mock.calls.flat()).toEqual(['0', '1', '2', '3']);
  covers.want(games(20, 22));
  await arrive('0', '1', '2', '3');
  expect(load.mock.calls.flat().slice(4)).toEqual(['20', '21']);
});

it('remembers 96, and forgets the ones that were near longest ago', async () => {
  const covers = createCovers(async (id) => new Uint8Array([Number(id)]));
  const fetchAll = async (list: GameSummary[]) => {
    covers.want(list);
    await vi.waitFor(() => expect(list.every((g) => covers.of(g))).toBe(true));
  };
  await fetchAll(games(0, 60));
  await fetchAll(games(60, 96));
  covers.want(games(0, 10));
  await fetchAll(games(96, 100));
  expect(covers.of(game(5))).not.toBeNull();
  expect(covers.of(game(12))).toBeNull();
});

it('fetches again after the cover was changed, and nothing after it was stopped', async () => {
  const covers = createCovers(load);
  covers.want([game(1)]);
  await arrive('1');
  const changed = game(1, { cover: { ...cover, gold: 0.1 } });
  covers.want([changed]);
  expect(load).toHaveBeenCalledTimes(2);
  covers.stop();
  await arrive('1');
  expect(covers.of(changed)).toBeNull();
});
