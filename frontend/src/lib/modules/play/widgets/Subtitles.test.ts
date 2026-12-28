import { render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import type { Mark, Shown, View } from '../api';
import Subtitles from './Subtitles.svelte';

const area = { left: 300, top: 750, right: 1500, bottom: 850 };
const shown = (bubble: number, text: string, older = false): Shown => ({ bubble, speaker: 'Cook', text, area, older });
const mark = (reason: Mark['reason']): Mark => ({ bubble: 9, area, reason, ids: [] });
const view = (subtitles: Shown[], marks: Mark[] = []): View => ({ subtitles, marks, wrong_script: false });
const box = { left: 10, top: 20, width: 960, height: 540 };
const video = document.createElement('video');

it('shows the name and the Vietnamese, the older line dimmed', async () => {
  render(Subtitles, { view: view([shown(1, 'Đợi đã.', true), shown(2, 'Súp xong rồi.')]), video, box });
  const older = (await screen.findByText('Đợi đã.')).closest('p')!;
  expect(older).toHaveClass('older');
  expect(older).toHaveTextContent('Cook Đợi đã.');
  expect(screen.getByText('Súp xong rồi.').closest('p')).not.toHaveClass('older');
});

it('shows narration without a name, and without the space for one', async () => {
  render(Subtitles, { view: view([{ ...shown(1, 'Ngày xưa có một gian bếp.'), speaker: '' }]), video, box });
  const line = (await screen.findByText('Ngày xưa có một gian bếp.')).closest('p')!;
  expect(line.querySelector('b')).toBeNull();
  expect(line.textContent).toBe('Ngày xưa có một gian bếp.');
});

it('says why there is no subtitle', async () => {
  const { rerender } = render(Subtitles, { view: view([], [mark('not_translated')]), video, box });
  expect(await screen.findByText('No translation yet')).toBeInTheDocument();
  await rerender({ view: view([], [mark('not_found')]) });
  expect(screen.queryByText(/./, { selector: '.mark' })).toBeNull();
  await rerender({ view: view([], [mark('unsure'), mark('not_found')]) });
  expect(screen.getByText('Not sure which line')).toBeInTheDocument();
  await rerender({ view: view([shown(1, 'Đợi đã.')], [mark('unsure')]) });
  expect(screen.queryByText('Not sure which line')).toBeNull();
});

it('is laid over the picture, whatever its size', () => {
  const { container } = render(Subtitles, { view: view([]), video, box });
  const layer = container.querySelector<HTMLElement>('.layer')!;
  expect(layer.style.left).toBe('10px');
  expect(layer.style.top).toBe('20px');
  expect(layer.style.transform).toBe('scale(0.5)');
});
