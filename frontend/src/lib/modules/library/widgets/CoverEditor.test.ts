import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({ setCover: vi.fn() }));

import { setCover } from '../api';
import CoverEditor from './CoverEditor.svelte';

const setCoverMock = vi.mocked(setCover);
const original = HTMLCanvasElement.prototype.getContext;
const defaults = { version: 1, pixel: 'fine', gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };

/** jsdom cannot decode pictures: a fake bitmap and a 2D context that hands out grey pixels. */
beforeEach(() => {
  setCoverMock.mockReset();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1000, height: 200, close: vi.fn() })));
  HTMLCanvasElement.prototype.getContext = (() => ({
    drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < data.length; i++) data[i] = (i * 7) % 256;
      return { width: w, height: h, data };
    },
  })) as never;
});
afterEach(() => {
  vi.unstubAllGlobals();
  HTMLCanvasElement.prototype.getContext = original;
});

const setup = (initial: typeof defaults | null = null) => {
  const onsaved = vi.fn();
  const oncancel = vi.fn();
  render(CoverEditor, { id: 'fft', initial: initial as never, onsaved, oncancel });
  return { onsaved, oncancel };
};

const choosePoster = async () => {
  const input = screen.getByLabelText(/choose a poster/i);
  await fireEvent.change(input, { target: { files: [new File(['x'], 'poster.png', { type: 'image/png' })] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save cover' })).toBeEnabled());
};

describe('CoverEditor', () => {
  it('is a modal dialog with a label on every control', () => {
    setup();
    expect(screen.getByRole('dialog', { name: /cover/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/choose a poster/i)).toBeInTheDocument();
    for (const name of ['Zoom', 'Gold amount', 'Brightness', 'Contrast', 'Edge detail'])
      expect(screen.getByRole('slider', { name: new RegExp(name) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fine' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Save cover' })).toBeDisabled();
  });

  it('saves 76,800 bytes with the current settings, then calls onsaved', async () => {
    setCoverMock.mockResolvedValue(undefined);
    const { onsaved } = setup();
    await choosePoster();
    await fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
    await fireEvent.input(screen.getByRole('slider', { name: /Contrast/ }), { target: { value: '1.5' } });
    expect(setCoverMock).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Save cover' }));
    await waitFor(() => expect(onsaved).toHaveBeenCalledOnce());
    const [id, data, settings] = setCoverMock.mock.calls[0];
    expect(id).toBe('fft');
    expect(data).toBeInstanceOf(Uint8Array);
    expect(data.length).toBe(76_800);
    expect(settings).toEqual({ ...defaults, pixel: 'bold', contrast: 1.5 });
  });

  it('starts from the earlier settings when changing a cover', async () => {
    setCoverMock.mockResolvedValue(undefined);
    setup({ ...defaults, gold: 0.1, detail: 1 });
    await choosePoster();
    await fireEvent.click(screen.getByRole('button', { name: 'Save cover' }));
    await waitFor(() => expect(setCoverMock).toHaveBeenCalled());
    expect(setCoverMock.mock.calls[0][2]).toEqual({ ...defaults, gold: 0.1, detail: 1 });
  });

  it('shows the error when saving fails, and stays open', async () => {
    setCoverMock.mockRejectedValue('Cannot write cover.bin');
    const { onsaved } = setup();
    await choosePoster();
    await fireEvent.click(screen.getByRole('button', { name: 'Save cover' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot write cover.bin');
    expect(onsaved).not.toHaveBeenCalled();
  });

  it('Escape and Cancel cancel without saving', async () => {
    const { oncancel } = setup();
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(oncancel).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(oncancel).toHaveBeenCalledTimes(2);
    expect(setCoverMock).not.toHaveBeenCalled();
  });

  it('says so when the file is not a picture', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('bad'))));
    setup();
    const input = screen.getByLabelText(/choose a poster/i);
    await fireEvent.change(input, { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a picture/i);
  });

  it('drops a poster that finishes decoding after a newer one, and closes it', async () => {
    const resolvers: ((b: unknown) => void)[] = [];
    vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise((r) => resolvers.push(r))));
    setup();
    const input = screen.getByLabelText(/choose a poster/i);
    await fireEvent.change(input, { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
    await fireEvent.change(input, { target: { files: [new File(['b'], 'b.png', { type: 'image/png' })] } });
    const older = { width: 100, height: 100, close: vi.fn() };
    const newer = { width: 1000, height: 200, close: vi.fn() };
    resolvers[1](newer);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save cover' })).toBeEnabled());
    resolvers[0](older);
    await waitFor(() => expect(older.close).toHaveBeenCalled());
    expect(newer.close).not.toHaveBeenCalled();
  });

  it('closes a poster that finishes decoding after the editor closed', async () => {
    let resolve: (b: unknown) => void = () => {};
    vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise((r) => (resolve = r))));
    const { unmount } = render(CoverEditor, { id: 'fft', initial: null, onsaved: vi.fn(), oncancel: vi.fn() });
    await fireEvent.change(screen.getByLabelText(/choose a poster/i), { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
    unmount();
    const bmp = { width: 100, height: 100, close: vi.fn() };
    resolve(bmp);
    await waitFor(() => expect(bmp.close).toHaveBeenCalled());
  });

  it('takes a poster dropped on the box', async () => {
    setup();
    const file = new File(['x'], 'poster.png', { type: 'image/png' });
    await fireEvent.drop(screen.getByRole('group', { name: 'Poster' }), { dataTransfer: { files: [file], types: ['Files'] } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save cover' })).toBeEnabled());
    expect(createImageBitmap).toHaveBeenCalledWith(file);
  });
});
