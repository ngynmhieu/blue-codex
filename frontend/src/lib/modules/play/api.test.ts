import { expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('$lib/shared/api', () => ({ invoke }));

import { closePlay, readPicture } from './api';

it('sends the picture as raw bytes with its size in the headers', async () => {
  const bytes = new Uint8Array([1, 2]);
  await readPicture(3, { width: 2, height: 1, bytes });
  expect(invoke).toHaveBeenCalledWith('read_picture', bytes, { headers: { session: '3', width: '2', height: '1' } });
});

it('closes only the session it names', async () => {
  await closePlay(3);
  expect(invoke).toHaveBeenCalledWith('close_play', { session: 3 });
});
