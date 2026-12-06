import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ModelStatus } from '$lib/api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import ModelRow from './ModelRow.svelte';

const invokeMock = vi.mocked(invoke);
const openMock = vi.mocked(open);

const QWEN_PATH = 'C:\\Users\\Hieu\\.cache\\huggingface\\hub\\Qwen3.8-27B-UD-Q3_K_XL.gguf';

function model(over: Partial<ModelStatus> = {}): ModelStatus {
  return {
    id: 'qwen3.8-27b',
    name: 'Qwen3.8 27B',
    roles: ['builder', 'translator'],
    location: 'file',
    detail: QWEN_PATH,
    loaded: false,
    is_translator: false,
    ...over,
  };
}

beforeEach(() => {
  invokeMock.mockReset();
  openMock.mockReset();
});

describe('ModelRow', () => {
  it('offers Download and Choose file for a missing model', () => {
    render(ModelRow, { model: model({ location: 'missing', detail: null }) });
    expect(screen.getByText('Not found on this PC')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose file…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load' })).not.toBeInTheDocument();
  });

  it('shows the path and Load for a model found on disk', () => {
    render(ModelRow, { model: model() });
    expect(screen.getByText(QWEN_PATH)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument();
  });

  it('shows download progress as a percentage', () => {
    render(ModelRow, {
      model: model({ location: 'missing', detail: null }),
      progress: { id: 'qwen3.8-27b', done: 250, total: 1000 },
    });
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '25');
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument();
  });

  it('marks the chosen translator with a gold label', () => {
    render(ModelRow, { model: model({ is_translator: true }) });
    const label = screen.getByText('Translator');
    expect(label).toHaveClass('bc-label', 'bc-label--gold');
    expect(screen.queryByRole('button', { name: 'Use as translator' })).not.toBeInTheDocument();
  });

  it('offers Use as translator only to translator models', () => {
    const { unmount } = render(ModelRow, { model: model() });
    expect(screen.getByRole('button', { name: 'Use as translator' })).toBeInTheDocument();
    unmount();
    render(ModelRow, { model: model({ roles: ['builder'] }) });
    expect(screen.queryByRole('button', { name: 'Use as translator' })).not.toBeInTheDocument();
  });

  it('shows Loaded and Unload for the running model', () => {
    render(ModelRow, { model: model({ loaded: true }) });
    expect(screen.getByText('Loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unload' })).toBeInTheDocument();
  });

  it('chooses a .gguf file and saves it', async () => {
    openMock.mockResolvedValue('D:\\Models\\qwen.gguf');
    invokeMock.mockResolvedValue(undefined);
    const onchange = vi.fn();
    render(ModelRow, { model: model({ location: 'missing', detail: null }), onchange });

    await fireEvent.click(screen.getByRole('button', { name: 'Choose file…' }));

    await waitFor(() => expect(onchange).toHaveBeenCalled());
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({ filters: [{ name: 'GGUF model', extensions: ['gguf'] }] }),
    );
    expect(invokeMock).toHaveBeenCalledWith('set_model_file', {
      id: 'qwen3.8-27b',
      path: 'D:\\Models\\qwen.gguf',
    });
  });

  it('locks Load and Unload while a model test runs', () => {
    const { unmount } = render(ModelRow, { model: model(), testRunning: true });
    expect(screen.getByRole('button', { name: 'Load' })).toBeDisabled();
    expect(screen.getByText('In use by the model test')).toBeInTheDocument();
    unmount();
    render(ModelRow, { model: model({ loaded: true }), testRunning: true });
    expect(screen.getByRole('button', { name: 'Unload' })).toBeDisabled();
  });

  it('shows a load error in the row', async () => {
    invokeMock.mockRejectedValue('llama-server exited: CUDA error: out of memory');
    render(ModelRow, { model: model() });

    await fireEvent.click(screen.getByRole('button', { name: 'Load' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('CUDA error: out of memory');
    expect(invokeMock).toHaveBeenCalledWith('load_model', { id: 'qwen3.8-27b' });
  });

  it('saves and clears a running server URL', async () => {
    invokeMock.mockResolvedValue(undefined);
    const onchange = vi.fn();
    render(ModelRow, { model: model(), onchange });

    await fireEvent.click(screen.getByRole('button', { name: 'Use a running server…' }));
    const input = screen.getByLabelText('Server URL');
    await fireEvent.input(input, { target: { value: ' http://192.168.1.5:8080 ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith('set_model_endpoint', {
        id: 'qwen3.8-27b',
        url: 'http://192.168.1.5:8080',
      }),
    );

    await fireEvent.input(input, { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith('set_model_endpoint', { id: 'qwen3.8-27b', url: null }),
    );
    expect(onchange).toHaveBeenCalledTimes(2);
  });
});
