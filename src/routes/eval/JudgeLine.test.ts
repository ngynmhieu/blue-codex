import { render, screen, fireEvent, waitFor, within } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { JudgeItem } from '$lib/api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import JudgeLine from './JudgeLine.svelte';

const invokeMock = vi.mocked(invoke);

function item(over: Partial<JudgeItem> = {}): JudgeItem {
  return {
    line_id: 'adr-03',
    scene: 'c1-eagrose',
    kind: 'address',
    speaker: 'Ramza',
    listener: 'Zalbaag',
    en: 'Sample line: thank you, brother.',
    scene_summary: 'A brief homecoming at the castle.',
    outputs: [
      { label: 'A', vi: 'Cảm ơn anh.' },
      { label: 'B', vi: 'Đa tạ huynh.' },
      { label: 'C', vi: 'Cám ơn anh trai.' },
    ],
    rating: null,
    ...over,
  };
}

const card = (label: string) => screen.getByRole('article', { name: `Translation ${label}` });
const pick = (label: string, score: number) =>
  fireEvent.click(within(card(label)).getByRole('radio', { name: new RegExp(`^${score}:`) }));

// A block body: a function returned from beforeEach would run as a cleanup hook.
beforeEach(() => {
  invokeMock.mockReset();
});

describe('JudgeLine', () => {
  it('shows the line, who speaks to whom, the scene, and three unnamed outputs', () => {
    const { container } = render(JudgeLine, { runId: 'r1', item: item(), position: 3, total: 30, onnext: vi.fn() });

    expect(screen.getByText('Sample line: thank you, brother.')).toBeInTheDocument();
    expect(screen.getByText(/Ramza/)).toHaveTextContent(/Ramza\s*→\s*to\s*Zalbaag/);
    expect(screen.getByText('A brief homecoming at the castle.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Line 3 of 30' })).toBeInTheDocument();
    for (const label of ['A', 'B', 'C']) expect(card(label)).toBeInTheDocument();
    expect(screen.getByText('Đa tạ huynh.')).toBeInTheDocument();

    const text = container.textContent ?? '';
    for (const name of ['Qwen', 'Hy-MT', 'Gemma', 'qwen3.8-27b', 'hy-mt3-7b', 'translategemma']) {
      expect(text).not.toContain(name);
    }
  });

  it('saves the scores and best pick for each label, once all three are scored', async () => {
    invokeMock.mockResolvedValue(undefined);
    const onnext = vi.fn();
    render(JudgeLine, { runId: 'r1', item: item(), position: 3, total: 30, onnext });
    const next = screen.getByRole('button', { name: 'Next' });

    expect(next).toBeDisabled();
    await pick('A', 3);
    await pick('B', 1);
    expect(next).toBeDisabled();
    await pick('C', 2);
    expect(next).toBeEnabled();
    await fireEvent.click(screen.getByRole('button', { name: 'Best: B' }));
    expect(screen.getByRole('button', { name: 'Best: B' })).toHaveAttribute('aria-pressed', 'true');

    await fireEvent.click(next);

    await waitFor(() => expect(onnext).toHaveBeenCalled());
    expect(invokeMock).toHaveBeenCalledWith('save_rating', {
      runId: 'r1',
      lineId: 'adr-03',
      scores: { A: 3, B: 1, C: 2 },
      best: 'B',
    });
  });

  it('scores the focused card with 0–3 and moves on with Enter', async () => {
    invokeMock.mockResolvedValue(undefined);
    const onnext = vi.fn();
    render(JudgeLine, { runId: 'r1', item: item(), position: 30, total: 30, onnext });

    for (const [label, key] of [['A', '2'], ['B', '0'], ['C', '3']]) {
      card(label).focus();
      await fireEvent.keyDown(card(label), { key });
    }
    expect(within(card('B')).getByRole('radio', { name: /^0:/ })).toHaveAttribute('aria-checked', 'true');
    await fireEvent.keyDown(card('C'), { key: 's' });
    expect(screen.getByRole('button', { name: 'Best: C' })).toHaveAttribute('aria-pressed', 'true');
    // Only the cards take Tab focus; the score buttons and star are reached by key or click.
    expect(within(card('A')).getByRole('button', { name: 'Best: A' })).toHaveAttribute('tabindex', '-1');
    await fireEvent.keyDown(card('C'), { key: 'Enter' });

    await waitFor(() => expect(onnext).toHaveBeenCalled());
    expect(invokeMock).toHaveBeenCalledWith('save_rating', {
      runId: 'r1',
      lineId: 'adr-03',
      scores: { A: 2, B: 0, C: 3 },
      best: 'C',
    });
    expect(screen.getByRole('button', { name: 'See results' })).toBeInTheDocument();
  });

  it('focuses the first card on each new line and takes keys after a mouse click inside a card', async () => {
    invokeMock.mockResolvedValue(undefined);
    const onnext = vi.fn();
    render(JudgeLine, { runId: 'r1', item: item(), position: 3, total: 30, onnext });

    expect(card('A')).toHaveFocus();
    await pick('B', 1);
    const scoreButton = within(card('B')).getByRole('radio', { name: /^1:/ });
    scoreButton.focus();
    await fireEvent.keyDown(scoreButton, { key: '3' });
    expect(within(card('B')).getByRole('radio', { name: /^3:/ })).toHaveAttribute('aria-checked', 'true');
    await fireEvent.keyDown(scoreButton, { key: 's' });
    expect(screen.getByRole('button', { name: 'Best: B' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('scores a failed output 0 and keeps a saved rating when coming back', () => {
    render(JudgeLine, {
      runId: 'r1',
      item: item({
        outputs: [
          { label: 'A', vi: 'Cảm ơn anh.' },
          { label: 'B', vi: null },
          { label: 'C', vi: 'Cám ơn anh trai.' },
        ],
        rating: { scores: { A: 2, C: 3 }, best: 'C' },
      }),
      position: 3,
      total: 30,
      onnext: vi.fn(),
    });

    expect(within(card('B')).getByText(/No translation/)).toBeInTheDocument();
    expect(within(card('B')).getByRole('radio', { name: /^0:/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(card('B')).getByRole('radio', { name: /^2:/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Best: C' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('shows a save error and stays on the line', async () => {
    invokeMock.mockRejectedValue('cannot write ratings: disk full');
    const onnext = vi.fn();
    render(JudgeLine, {
      runId: 'r1',
      item: item({ rating: { scores: { A: 1, B: 1, C: 1 }, best: null } }),
      position: 3,
      total: 30,
      onnext,
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
    expect(onnext).not.toHaveBeenCalled();
  });
});
