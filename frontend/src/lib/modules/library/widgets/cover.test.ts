import { render, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api', () => ({ getCover: vi.fn() }));

import { getCover, type CoverSettings } from '../api';
import { crest } from '$lib/shared/dither';
import CoverProbe from './CoverProbe.svelte';
import type { CoverView } from './cover.svelte';

const get = vi.mocked(getCover);
const settings: CoverSettings = { version: 1, pixel: 'bold', gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
const map = new Uint8Array(76_800).fill(100);

/** A `getCover` whose answer the test gives when it wants to. */
function held() {
  let give!: (map: Uint8Array<ArrayBuffer>) => void;
  let fail!: (reason: string) => void;
  get.mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        give = resolve;
        fail = reject;
      }),
  );
  return { give: () => give(map), fail: () => fail('cover.bin is missing') };
}

function probe(cover: CoverSettings | null) {
  let view!: CoverView;
  const { rerender } = render(CoverProbe, { id: 'bay', cover, onview: (v: CoverView) => (view = v) });
  return { view: () => view, rerender };
}

beforeEach(() => {
  get.mockReset();
});

describe('useCover', () => {
  it('does not fetch and is not pending without a cover', () => {
    const { view } = probe(null);
    expect(view().pending).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it('loads the cover once and is pending until it is there', async () => {
    const load = held();
    const { view, rerender } = probe(settings);
    expect(view().pending).toBe(true);
    await rerender({ id: 'bay', cover: settings });
    load.give();
    await waitFor(() => expect(view().pending).toBe(false));
    expect(view().own).toBe(true);
    await rerender({ id: 'bay', cover: settings });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('bay');
  });

  it('keeps the fallback and stops pending when the cover cannot be read', async () => {
    const load = held();
    const { view } = probe(settings);
    load.fail();
    await waitFor(() => expect(view().pending).toBe(false));
    expect(view().own).toBe(false);
    expect(view().scene).toBe(crest);
  });

  it('is pending again when the cover changes, and keeps the old picture until then', async () => {
    get.mockResolvedValueOnce(map);
    const { view, rerender } = probe(settings);
    await waitFor(() => expect(view().pending).toBe(false));

    const next = held();
    void rerender({ id: 'bay', cover: { ...settings } });
    expect(view().pending).toBe(true);
    await tick();
    expect(view().own).toBe(true);
    next.fail();
    await waitFor(() => expect(view().pending).toBe(false));
  });

  it('is pending on the way back to a game whose cover it dropped', async () => {
    get.mockResolvedValueOnce(map);
    const { view, rerender } = probe(settings);
    await waitFor(() => expect(view().pending).toBe(false));

    held();
    await rerender({ id: 'reef', cover: settings });
    const back = held();
    await rerender({ id: 'bay', cover: settings });
    expect(view().pending).toBe(true);
    back.give();
    await waitFor(() => expect(view().pending).toBe(false));
  });
});
