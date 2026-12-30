import { render } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';

const paint = vi.hoisted(() => vi.fn((_lines, _arts, only) => only));
const picture = vi.hoisted(() => ({ w: 100, h: 50, data: new Uint8Array(1) }));
vi.mock('./paint', async (original) => ({
  ...(await original<object>()),
  createPainter: () => ({ picture, paint }),
  readLines: () => [],
  cellsOf: () => ({ x: 1, y: 2, w: 3, h: 4 }),
}));

import Fixture from './PaperFixture.svelte';

const settled = () => new Promise((done) => setTimeout(done, 60));

it('paints once for all that changed, and only the art where only the art changed', async () => {
  const onpaint = vi.fn();
  const { rerender, unmount } = render(Fixture, { word: 'one', draw: () => {}, onpaint });
  await settled();
  expect(onpaint.mock.calls).toEqual([[picture]]);

  await rerender({ draw: () => {} });
  await settled();
  expect(onpaint).toHaveBeenLastCalledWith(picture, { x: 1, y: 2, w: 3, h: 4 });

  await rerender({ word: 'two' });
  await settled();
  expect(onpaint.mock.calls).toHaveLength(3);
  expect(onpaint).toHaveBeenLastCalledWith(picture);

  await rerender({ word: 'three' });
  unmount();
  await settled();
  expect(onpaint.mock.calls).toHaveLength(3);
});
