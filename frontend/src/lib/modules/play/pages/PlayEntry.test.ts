import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({ checkPlay: vi.fn(), updateGameText: vi.fn() }));
vi.mock('$lib/modules/library', () => ({ pickGameFolder: vi.fn() }));

import { pickGameFolder } from '$lib/modules/library';
import { checkPlay, updateGameText, type PlayCheck } from '../api';
import { loadSettings, saveSettings } from '../settings';
import { CARD, CHOICE, PC, SOUND, WEBCAM, device, fakeSource } from '../testCard';
import PlayEntry from './PlayEntry.svelte';

const CHECK: PlayCheck = {
  sentences: 6071, translated: 6071, refused: 0, too_long: 0, damaged: null, text_problem: null, ocr_problem: null, hero_name: 'Ramza',
};
const NO_TEXT: PlayCheck = { ...CHECK, sentences: 0, translated: 0, hero_name: null, text_problem: 'This game has no script yet. Put it at C:/games' };

function open(devices = PC) {
  const { source, change } = fakeSource();
  source.devices = devices;
  const unlock = vi.spyOn(source, 'unlock');
  const onplay = vi.fn();
  const { unmount, component } = render(PlayEntry, { game: 'fft', source, onplay });
  return { source, change, onplay, unmount, unlock, component };
}
const play = () => screen.getByRole('button', { name: 'Play' });
const ready = () => waitFor(() => expect(play()).toBeEnabled());

beforeEach(() => {
  localStorage.clear();
  vi.mocked(checkPlay).mockReset().mockResolvedValue(CHECK);
  vi.mocked(updateGameText).mockReset();
  vi.mocked(pickGameFolder).mockReset();
});

describe('PlayEntry', () => {
  it('finds the card by itself, and Play starts the game', async () => {
    saveSettings({ heroes: { fft: 'Hiếu' } });
    const { onplay } = open();
    expect(await screen.findByText('Vietnamese ready')).toBeInTheDocument();
    expect(await screen.findByText(/UGREEN 25854, with sound/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/hero/)).toBeNull();
    await fireEvent.click(play());
    await waitFor(() => expect(onplay).toHaveBeenCalledOnce());
    expect(loadSettings()).toMatchObject({ heroes: { fft: 'Hiếu' }, choice: { video: CARD, audio: SOUND } });
  });

  it("asks for the hero's name once", async () => {
    const { onplay, unmount } = open();
    await ready();
    await fireEvent.click(play());
    const field = await screen.findByLabelText('What did you name the hero?');
    expect(field).toHaveValue('Ramza');
    expect(onplay).not.toHaveBeenCalled();
    await fireEvent.input(field, { target: { value: ' Hiếu ' } });
    await fireEvent.click(play());
    await waitFor(() => expect(onplay).toHaveBeenCalledOnce());
    expect(loadSettings().heroes).toEqual({ fft: 'Hiếu' });
    unmount();
    const again = open();
    await ready();
    await fireEvent.click(play());
    await waitFor(() => expect(again.onplay).toHaveBeenCalledOnce());
  });

  it('says before playing that there is no Vietnamese, and still plays without asking a name', async () => {
    vi.mocked(checkPlay).mockResolvedValue(NO_TEXT);
    const { onplay } = open();
    expect(await screen.findByText('No Vietnamese yet.')).toBeInTheDocument();
    await fireEvent.click(play());
    await waitFor(() => expect(onplay).toHaveBeenCalledOnce());
  });

  it('counts a translation that is not finished', async () => {
    vi.mocked(checkPlay).mockResolvedValue({ ...CHECK, translated: 12 });
    open();
    expect(await screen.findByText('12 of 6,071 sentences in Vietnamese')).toBeInTheDocument();
  });

  it('says each problem, and still plays', async () => {
    vi.mocked(checkPlay).mockResolvedValue({ ...CHECK, translated: 0, text_problem: 'Row 3 of the script is damaged.', ocr_problem: 'Windows cannot read English.', damaged: 'Row 3.', refused: 4 });
    open();
    expect(await screen.findByText('Row 3 of the script is damaged.')).toBeInTheDocument();
    expect(screen.getByText('Windows cannot read English.')).toBeInTheDocument();
    expect(screen.getByText(/^The game's text is damaged, so the previous copy is used/)).toBeInTheDocument();
    expect(screen.getByText("4 translations do not match this game's script and are left out.")).toBeInTheDocument();
    expect(play()).toBeEnabled();
  });

  it('asks for the card only when it is not sure, and remembers the answer', async () => {
    const { onplay } = open({ video: [WEBCAM], audio: [] });
    expect(await screen.findByText(/Which one is your capture card/)).toBeInTheDocument();
    expect(play()).toBeDisabled();
    await fireEvent.click(await screen.findByRole('button', { name: 'UGREEN Camera 4K' }));
    saveSettings({ heroes: { fft: '' } });
    await fireEvent.click(play());
    await waitFor(() => expect(onplay).toHaveBeenCalled());
    expect(loadSettings().choice).toEqual({ video: WEBCAM, audio: null });
  });

  describe('while Windows hides the devices (no camera used yet)', () => {
    // What the browser really lists then: one entry a kind, without id or name.
    const HIDDEN = { video: [device('', '')], audio: [device('', '')] };
    const hidden = (then = PC) => {
      saveSettings({ choice: CHOICE, heroes: { fft: '' } });
      const all = open(HIDDEN);
      all.unlock.mockImplementation(async () => void (all.source.devices = then));
      return all;
    };

    it('shows the card it knows without turning a camera on, and finds it when Play is pressed', async () => {
      const { unlock, onplay } = hidden();
      expect(await screen.findByText(/UGREEN 25854, with sound/)).toBeInTheDocument();
      expect(unlock).not.toHaveBeenCalled();
      await fireEvent.click(play());
      await waitFor(() => expect(onplay).toHaveBeenCalledOnce());
      expect(unlock).toHaveBeenCalledOnce();
      expect(loadSettings().choice).toEqual(CHOICE);
    });

    it('stays on the page when the card turns out not to be there', async () => {
      const { onplay } = hidden({ video: [WEBCAM], audio: [] });
      await ready();
      await fireEvent.click(play());
      expect(await screen.findByText(/Which one is your capture card/)).toBeInTheDocument();
      expect(onplay).not.toHaveBeenCalled();
      expect(loadSettings().choice).toEqual(CHOICE);
    });
  });

  it('notices a card that is plugged in later', async () => {
    const { source, change } = open({ video: [], audio: [] });
    expect(await screen.findByText(/No capture card found/)).toBeInTheDocument();
    source.devices = PC;
    change();
    await ready();
  });

  it('explains a refused camera and tries again', async () => {
    const { source } = fakeSource();
    source.devices = { video: [device('x', '')], audio: [] };
    source.unlock = () => Promise.reject(new DOMException('', 'NotAllowedError'));
    render(PlayEntry, { game: 'fft', source, onplay: vi.fn() });
    expect(await screen.findByText(/^Windows does not let Blue Codex use the card/)).toBeInTheDocument();
    source.unlock = async () => void (source.devices = PC);
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await ready();
  });

  it("takes the game's text from a folder", async () => {
    vi.mocked(checkPlay).mockResolvedValue(NO_TEXT);
    const { component } = open();
    vi.mocked(pickGameFolder).mockResolvedValue(null);
    await fireEvent.click(await screen.findByRole('button', { name: 'Add it' }));
    expect(updateGameText).not.toHaveBeenCalled();
    vi.mocked(pickGameFolder).mockResolvedValue('D:/new/fft');
    vi.mocked(updateGameText).mockRejectedValue('That folder is for "zelda", not "fft".');
    await component.updateText();
    expect(await screen.findByText('That folder is for "zelda", not "fft".')).toBeInTheDocument();
    vi.mocked(updateGameText).mockResolvedValue(CHECK);
    await component.updateText();
    expect(await screen.findByText('Vietnamese ready')).toBeInTheDocument();
    expect(updateGameText).toHaveBeenLastCalledWith('fft', 'D:/new/fft');
  });

  it('waits for what is known about the game when Play is quick, and not after leaving', async () => {
    let answer = (_: PlayCheck) => {};
    vi.mocked(checkPlay).mockReturnValue(new Promise((done) => (answer = done)));
    const { onplay, unmount } = open();
    await ready();
    await fireEvent.click(play());
    await new Promise((done) => setTimeout(done, 20));
    expect(onplay).not.toHaveBeenCalled();
    unmount();
    answer(NO_TEXT);
    await new Promise((done) => setTimeout(done, 20));
    expect(onplay).not.toHaveBeenCalled();
  });
});
