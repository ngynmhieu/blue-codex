import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({ checkPlay: vi.fn(), updateGameText: vi.fn() }));
vi.mock('$lib/modules/library', () => ({ listGames: vi.fn(), pickGameFolder: vi.fn() }));

import { listGames, pickGameFolder } from '$lib/modules/library';
import { checkPlay, updateGameText, type PlayCheck } from '../api';
import { loadSettings, saveSettings } from '../settings';
import { CARD, PC, SOUND, WEBCAM, fakeSource } from '../testCard';
import Setup from './Setup.svelte';

const CHECK: PlayCheck = {
  sentences: 6071, translated: 12, refused: 0, too_long: 0, damaged: null, text_problem: null, ocr_problem: null, hero_name: 'Ramza',
};
const game = (id: string, title: string) => ({ id, title, characters: 0, terms: 0, scenes: 0, error: null, cover: null });
const FFT = game('fft', 'Final Fantasy Tactics');

function open(devices = PC, games = [FFT]) {
  vi.mocked(listGames).mockResolvedValue({ dir: 'C:/games', games });
  const { source, change } = fakeSource();
  source.devices = devices;
  const onstart = vi.fn();
  const { unmount } = render(Setup, { source, onstart });
  return { source, change, onstart, unmount };
}
const start = () => screen.getByRole('button', { name: 'Start' });

beforeEach(() => {
  localStorage.clear();
  vi.mocked(checkPlay).mockReset().mockResolvedValue(CHECK);
  vi.mocked(updateGameText).mockReset();
  vi.mocked(pickGameFolder).mockReset();
});

describe('Setup', () => {
  it('finds the game, the card and its sound, and starts with them', async () => {
    const { onstart } = open();
    expect(await screen.findByText('12 of 6,071 sentences translated')).toBeInTheDocument();
    expect(screen.getByText('Final Fantasy Tactics')).toBeInTheDocument();
    expect(screen.getByLabelText('Card')).toHaveDisplayValue('UGREEN 25854');
    expect(screen.getByLabelText('Sound')).toHaveDisplayValue('Digital Audio Interface (UGREEN 25854)');
    await fireEvent.input(screen.getByLabelText("Hero's name"), { target: { value: ' Hiếu ' } });
    await fireEvent.click(start());
    await waitFor(() => expect(onstart).toHaveBeenCalledWith({ game: 'fft', hero: 'Hiếu', choice: { video: CARD, audio: SOUND } }));
    expect(loadSettings()).toMatchObject({ game: 'fft', heroes: { fft: 'Hiếu' }, choice: { video: CARD } });
  });

  it('starts with the game played last, and can change it', async () => {
    saveSettings({ game: 'zelda' });
    open(PC, [FFT, game('zelda', 'Zelda')]);
    const list = await screen.findByLabelText('Game');
    expect(list).toHaveDisplayValue('Zelda');
    expect(checkPlay).toHaveBeenLastCalledWith('zelda');
    await fireEvent.change(list, { target: { value: 'fft' } });
    expect(checkPlay).toHaveBeenLastCalledWith('fft');
  });

  it('shows each problem, and still starts', async () => {
    vi.mocked(checkPlay).mockResolvedValue({ ...CHECK, text_problem: 'This game has no script yet.', ocr_problem: 'Windows cannot read English.' });
    open();
    expect(await screen.findByText('This game has no script yet.')).toBeInTheDocument();
    expect(screen.getByText('Windows cannot read English.')).toBeInTheDocument();
    expect(screen.queryByText(/sentences translated/)).toBeNull();
    expect(start()).toBeEnabled();
  });

  it('tells about the previous copy and left-out translations', async () => {
    vi.mocked(checkPlay).mockResolvedValue({ ...CHECK, damaged: 'Row 3.', refused: 4 });
    open();
    expect(await screen.findByText(/^The game's text is damaged, so the previous copy is used/)).toBeInTheDocument();
    expect(screen.getByText("4 translations do not match this game's script and are left out.")).toBeInTheDocument();
  });

  it('asks for the card when it is not sure, and remembers the answer', async () => {
    const { onstart } = open({ video: [WEBCAM], audio: [] });
    expect(await screen.findByText(/Pick your capture card/)).toBeInTheDocument();
    expect(start()).toBeDisabled();
    await fireEvent.change(screen.getByLabelText('Card'), { target: { value: WEBCAM.id } });
    expect(start()).toBeEnabled();
    await fireEvent.click(start());
    await waitFor(() => expect(onstart).toHaveBeenCalled());
    expect(loadSettings().choice).toEqual({ video: WEBCAM, audio: null });
  });

  it('remembers "No sound"', async () => {
    const { onstart, unmount } = open();
    await fireEvent.change(await screen.findByLabelText('Sound'), { target: { value: '' } });
    await fireEvent.click(start());
    await waitFor(() => expect(onstart).toHaveBeenCalled());
    unmount();
    open();
    expect(await screen.findByLabelText('Sound')).toHaveDisplayValue('No sound');
  });

  it('notices a card that is plugged in later', async () => {
    const { source, change } = open({ video: [], audio: [] });
    expect(await screen.findByText(/No capture card found/)).toBeInTheDocument();
    source.devices = PC;
    change();
    await waitFor(() => expect(start()).toBeEnabled());
  });

  it('explains a refused camera and tries again', async () => {
    vi.mocked(listGames).mockResolvedValue({ dir: '', games: [FFT] });
    const { source } = fakeSource();
    source.unlock = () => Promise.reject(new DOMException('', 'NotAllowedError'));
    render(Setup, { source, onstart: vi.fn() });
    expect(await screen.findByText(/^Windows does not let Blue Codex use the card/)).toBeInTheDocument();
    source.unlock = async () => {};
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(start()).toBeEnabled());
  });

  it("updates the game's text from a folder", async () => {
    open();
    const button = await screen.findByRole('button', { name: "Update the game's text" });
    await screen.findByText('12 of 6,071 sentences translated');
    vi.mocked(pickGameFolder).mockResolvedValue(null);
    await fireEvent.click(button);
    expect(updateGameText).not.toHaveBeenCalled();
    vi.mocked(pickGameFolder).mockResolvedValue('D:/new/fft');
    vi.mocked(updateGameText).mockRejectedValue('That folder is for "zelda", not "fft".');
    await fireEvent.click(button);
    expect(await screen.findByText('That folder is for "zelda", not "fft".')).toBeInTheDocument();
    vi.mocked(updateGameText).mockResolvedValue({ ...CHECK, translated: 40 });
    await fireEvent.click(button);
    expect(await screen.findByText('40 of 6,071 sentences translated')).toBeInTheDocument();
    expect(updateGameText).toHaveBeenLastCalledWith('fft', 'D:/new/fft');
    expect(screen.queryByText(/That folder is for/)).toBeNull();
  });

  it('waits for the game and the saved name when Start is quick', async () => {
    saveSettings({ game: 'zelda', heroes: { zelda: 'Hiếu' } });
    let answer = (_: PlayCheck) => {};
    vi.mocked(checkPlay).mockReturnValue(new Promise((done) => (answer = done)));
    const { onstart } = open(PC, [FFT, game('zelda', 'Zelda')]);
    await waitFor(() => expect(start()).toBeEnabled());
    await fireEvent.click(start());
    await new Promise((done) => setTimeout(done, 20));
    expect(onstart).not.toHaveBeenCalled();
    answer(CHECK);
    await waitFor(() => expect(onstart).toHaveBeenCalledWith(expect.objectContaining({ game: 'zelda', hero: 'Hiếu' })));
    expect(loadSettings().game).toBe('zelda');
  });

  it('does not start after the page was left', async () => {
    let answer = (_: PlayCheck) => {};
    vi.mocked(checkPlay).mockReturnValue(new Promise((done) => (answer = done)));
    const { onstart, unmount } = open();
    await waitFor(() => expect(start()).toBeEnabled());
    await fireEvent.click(start());
    unmount();
    answer(CHECK);
    await new Promise((done) => setTimeout(done, 20));
    expect(onstart).not.toHaveBeenCalled();
  });

  it('plays without a game too', async () => {
    const { onstart } = open(PC, []);
    expect(await screen.findByText(/No games yet/)).toBeInTheDocument();
    await waitFor(() => expect(start()).toBeEnabled());
    await fireEvent.click(start());
    await waitFor(() => expect(onstart).toHaveBeenCalledWith(expect.objectContaining({ game: null })));
  });
});
