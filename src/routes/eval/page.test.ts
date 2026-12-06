import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { JudgeItem, ModelStatus } from '$lib/api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import Page from './+page.svelte';

const invokeMock = vi.mocked(invoke);
const listenMock = vi.mocked(listen);

const qwen: ModelStatus = {
  id: 'qwen3.8-27b',
  name: 'Qwen3.8 27B',
  roles: ['builder', 'translator'],
  location: 'missing',
  detail: null,
  loaded: false,
  is_translator: false,
};

const line: JudgeItem = {
  line_id: 'l1',
  scene: 's',
  kind: 'archaic',
  speaker: 'Ramza',
  listener: null,
  en: 'Sample line.',
  scene_summary: 'Sample scene.',
  outputs: [{ label: 'A', vi: null }],
  rating: null,
};

let handlers: Record<string, (e: { payload: unknown }) => void>;

beforeEach(() => {
  handlers = {};
  invokeMock.mockReset();
  listenMock.mockReset();
  listenMock.mockImplementation(async (name, cb) => {
    handlers[name] = cb as (e: { payload: unknown }) => void;
    return () => {};
  });
});

describe('Model test page', () => {
  it('opens judging even when the run finishes before run_eval returns', async () => {
    invokeMock.mockImplementation(async (cmd) => {
      switch (cmd) {
        case 'list_models':
          return [qwen];
        case 'list_eval_runs':
          return [];
        case 'run_eval':
          // A missing model fails every line at once: done arrives first.
          handlers['eval-done']({ payload: { run_id: 'r1', error: null } });
          return 'r1';
        case 'get_judging':
          return [line];
        default:
          return null;
      }
    });
    render(Page);

    await fireEvent.click(await screen.findByRole('button', { name: 'Run test' }));

    expect(await screen.findByRole('region', { name: 'Line 1 of 1' })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith('get_judging', { runId: 'r1' });
  });
});
