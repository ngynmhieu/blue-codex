import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const readPicture = vi.hoisted(() => vi.fn());
const translateArea = vi.hoisted(() => vi.fn());
const translationModel = vi.hoisted(() => vi.fn(async () => ({ name: 'A model', problem: null as string | null })));
vi.mock('../api', () => ({ readPicture, translateArea, translationModel, cancelLookup: async () => {} }));
const grab = vi.hoisted(() => vi.fn());
vi.mock('../picture', () => ({
  pictureCopier: () => grab,
  cutOut: (_: unknown, area: object) => ({ grey: { width: 9, height: 9, bytes: new Uint8Array(81) }, area, left: 0, top: 0 }),
}));

import type { Grey, Reading, View } from '../api';
import { loadSettings } from '../settings';
import { CARD, CHOICE, MIC2, PC, SOUND, WEBCAM, Stream, Track, fakeSource, refuse, settle } from '../testCard';
import Stage from './Stage.svelte';

const GAME: Grey = { width: 1920, height: 1080, bytes: Uint8Array.from({ length: 5000 }, (_, n) => n % 200) };
const BLACK: Grey = { ...GAME, bytes: new Uint8Array(5000) };
const line = { bubble: 1, speaker: 'Cook', text: 'Súp xong rồi.', area: { left: 0, top: 700, right: 9, bottom: 750 }, older: false };
const reading = (view: Partial<View> = {}, more: Partial<Reading> = {}): Reading => ({
  view: { subtitles: [], marks: [], wrong_script: false, ...view }, heard: [], ocr_ms: 5, restarts: 0, problem: null, ...more,
});

let frames: (() => void)[];
let frozen: boolean;
let hidden: boolean;
let lock: { request: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const showWindow = (visible: boolean) => {
  hidden = !visible;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal('MediaStream', Stream);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  frames = [];
  frozen = hidden = false;
  grab.mockReset().mockReturnValue(GAME);
  readPicture.mockReset().mockResolvedValue(reading());
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  // A picture every 100 ms while the card is well and the window is visible.
  Object.assign(HTMLVideoElement.prototype, {
    requestVideoFrameCallback(done: () => void) {
      frames.push(done);
      return 1;
    },
    cancelVideoFrameCallback() {
      frames = [];
    },
  });
  setInterval(() => {
    if (!frozen && !hidden) frames.splice(0).forEach((done) => done());
  }, 100);
  const release = vi.fn(async () => {});
  lock = { request: vi.fn(async () => ({ release })), release };
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: lock });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(change: (f: ReturnType<typeof fakeSource>) => void = () => {}, props: Record<string, unknown> = {}) {
  const f = fakeSource();
  change(f);
  const onleave = vi.fn();
  const view = render(Stage, { source: f.source, choice: CHOICE, session: 7, onleave, ...props });
  return { ...f, ...view, onleave };
}

describe('Stage', () => {
  it('reads the picture and shows the subtitle', async () => {
    readPicture.mockResolvedValue(reading({ subtitles: [line] }));
    open();
    await run(600);
    expect(readPicture).toHaveBeenCalledWith(7, GAME);
    expect(screen.getByText('Súp xong rồi.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('plays without a session, and starts reading when it opens', async () => {
    const { rerender } = open(undefined, { session: null });
    await run(1000);
    expect(readPicture).not.toHaveBeenCalled();
    await rerender({ session: 8 });
    await run(600);
    expect(readPicture).toHaveBeenCalledWith(8, GAME);
  });

  it('shows a busy card and tries again', async () => {
    const { source } = open((f) => (f.source.video = refuse('NotReadableError')));
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('The card does not send its picture.');
    source.video = async () => new Track('video');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await run(500);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('loses the subtitle with the card, and gets both back', async () => {
    readPicture.mockResolvedValue(reading({ subtitles: [line] }));
    const { source, videos } = open();
    await run(600);
    source.devices = { video: [], audio: [] };
    videos[0].die();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('Capture card disconnected.');
    expect(screen.queryByText('Súp xong rồi.')).toBeNull();
    source.devices = PC;
    await run(3000);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Súp xong rồi.')).toBeInTheDocument();
  });

  it('opens a frozen picture again once, then says so', async () => {
    const { videos } = open();
    await run(1000);
    frozen = true;
    await run(2500);
    expect(videos.length).toBe(2);
    expect(screen.queryByRole('status')).toBeNull();
    await run(2500);
    expect(videos.length).toBe(2);
    expect(screen.getByRole('status')).toHaveTextContent('The picture stopped.');
    frozen = false;
    await run(500);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says nothing while a frozen picture is being opened again, however long it takes', async () => {
    const { source, videos } = open();
    await run(1000);
    source.video = () => new Promise((done) => setTimeout(() => done(new Track('video')), 5000));
    frozen = true;
    await run(4500);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Opening the capture card…')).toBeInTheDocument();
    frozen = false;
    await run(4000);
    expect(videos.length).toBe(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('opens a frozen picture again on Retry when the sound failed too', async () => {
    const { source, videos } = open();
    await run(1000);
    source.audio = refuse('NotReadableError');
    frozen = true;
    await run(5500);
    expect(screen.getByRole('status')).toHaveTextContent('The picture stopped.');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await settle();
    expect(videos.length).toBe(3);
  });

  it('says when the Switch sends nothing, but not over a line on black', async () => {
    grab.mockReturnValue(BLACK);
    open();
    await run(4000);
    expect(screen.getByRole('status')).toHaveTextContent('No picture from the Switch.');
    readPicture.mockResolvedValue(reading({ subtitles: [line] }));
    await run(500);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('opens the card again after the PC slept', async () => {
    const { videos } = open();
    await run(1000);
    vi.setSystemTime(Date.now() + 60_000);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60_000);
    await run(300);
    expect(videos.length).toBe(2);
  });

  it('shows nothing from before when the window was hidden', async () => {
    readPicture.mockResolvedValue(reading({ subtitles: [line] }));
    const { videos } = open();
    await run(600);
    showWindow(false);
    await run(300_000);
    readPicture.mockClear();
    showWindow(true);
    await settle();
    expect(screen.queryByText('Súp xong rồi.')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    await run(3000);
    expect(screen.queryByRole('status')).toBeNull();
    expect(videos.length).toBe(1);
    expect(screen.getByText('Súp xong rồi.')).toBeInTheDocument();
  });

  it('throws away an answer for a picture from before the window was hidden', async () => {
    const { container } = open();
    await run(600);
    let answer = (_: Reading) => {};
    readPicture.mockReturnValueOnce(new Promise((done) => (answer = done))).mockReturnValue(new Promise(() => {}));
    await run(300);
    showWindow(false);
    showWindow(true);
    await run(150);
    answer(reading({ subtitles: [line] }));
    await settle();
    expect(container).not.toHaveTextContent('Súp xong rồi.');
  });

  it('tells about the reader, and forgets it after a good read', async () => {
    readPicture.mockResolvedValue(reading({}, { problem: 'Reading the text stopped. Trying again.' }));
    open();
    await run(600);
    expect(screen.getByRole('status')).toHaveTextContent('Reading the text stopped.');
    readPicture.mockRejectedValue('Play is not open.');
    await run(1500);
    expect(screen.getByRole('status')).toHaveTextContent('Subtitles stopped: Play is not open.');
    readPicture.mockResolvedValue(reading());
    await run(600);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows a notice and the size warning for a while only', async () => {
    open(undefined, { session: null, notice: 'This game has no script yet.' });
    await run(500);
    expect(screen.getByRole('status')).toHaveTextContent('no script yet');
    await run(13_000);
    expect(screen.queryByRole('status')).toBeNull();
    open((f) => (f.source.video = async () => new Track('video', { width: 1280, height: 720 })));
    await run(500);
    expect(screen.getByRole('status')).toHaveTextContent('The card sends 1280×720');
    await run(13_000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('goes by the size the picture really has', async () => {
    const { container } = open();
    await run(500);
    const video = container.querySelector('video')!;
    Object.defineProperties(video, { videoWidth: { value: 1280 }, videoHeight: { value: 720 } });
    await fireEvent(video, new Event('resize'));
    expect(screen.getByRole('status')).toHaveTextContent('The card sends 1280×720');
  });

  it('mutes, remembers the volume, and goes full screen', async () => {
    const { container } = open();
    await settle();
    const video = container.querySelector('video')!;
    const stage = container.querySelector<HTMLElement>('.stage')!;
    stage.requestFullscreen = vi.fn(async () => {});
    await fireEvent.keyDown(window, { key: 'm' });
    expect(video.muted).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Volume, muted')).toBeInTheDocument();
    await fireEvent.input(screen.getByLabelText('Volume'), { target: { value: '0.3' } });
    expect(video.volume).toBeCloseTo(0.3);
    expect(video.muted).toBe(false);
    expect(loadSettings()).toMatchObject({ volume: 0.3, muted: false });
    await fireEvent.keyDown(window, { key: 'F' });
    await fireEvent.dblClick(video);
    expect(stage.requestFullscreen).toHaveBeenCalledTimes(2);
    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    const field = document.body.appendChild(document.createElement('input'));
    await fireEvent.keyDown(field, { key: 'f' });
    field.remove();
    expect(stage.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('hides the controls when the mouse rests', async () => {
    const { container } = open();
    const stage = container.querySelector('.stage')!;
    await fireEvent.mouseMove(stage);
    expect(stage).not.toHaveClass('resting');
    await run(3100);
    expect(stage).toHaveClass('resting');
    await fireEvent.mouseMove(stage);
    expect(stage).not.toHaveClass('resting');
  });

  it('opens the settings beside the game, and keeps the controls there', async () => {
    const { container } = open();
    await settle();
    const button = screen.getByRole('button', { name: 'Settings' });
    const side = container.querySelector('aside')!;
    expect(side.inert).toBe(true);
    await fireEvent.click(button);
    await settle();
    expect(side.inert).toBe(false);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radio', { name: 'UGREEN 25854' })).toBeChecked();
    expect(screen.getByRole('radio', { name: "The card's own sound" })).toBeChecked();
    await run(4000);
    expect(container.querySelector('.stage')).not.toHaveClass('resting');
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(side.inert).toBe(true);
    await fireEvent.click(button);
    await fireEvent.click(container.querySelector('video')!);
    expect(side.inert).toBe(true);
  });

  it('lists what it reads and what became of it, beside the game', async () => {
    const said = { bubble: 1, speaker: 'Cook', text: 'The soup is ready.', vi: null, state: 'reading' as const };
    readPicture.mockResolvedValue(reading({}, { heard: [said] }));
    const { rerender } = open();
    await fireEvent.click(screen.getByRole('button', { name: 'What the app reads' }));
    await run(600);
    const list = screen.getByRole('complementary', { name: 'What the app reads' });
    expect(list).toHaveTextContent('Cook The soup is ready. Reading…');
    readPicture.mockResolvedValue(reading({}, { heard: [{ ...said, state: 'found', vi: 'Súp xong rồi.' }] }));
    await run(600);
    expect(list).toHaveTextContent('Cook The soup is ready. Súp xong rồi.');
    readPicture.mockResolvedValue(reading());
    await run(600);
    expect(list).toHaveTextContent('Súp xong rồi.');
    await rerender({ session: 8 });
    expect(list).toHaveTextContent('Nothing yet.');
  });

  it('hides the subtitles while an area is translated, and Esc ends only that', async () => {
    readPicture.mockResolvedValue(reading({ subtitles: [line] }));
    translateArea.mockResolvedValue({ found: [], problem: null });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(540);
    const { container } = open(undefined, { game: 'fft' });
    await run(600);
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const stage = container.querySelector('.stage')!;
    const video = container.querySelector('video')!;
    Object.defineProperties(video, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
    for (const [type, x] of [['pointerdown', 100], ['pointermove', 400], ['pointerup', 400]] as const) {
      await fireEvent(video, new MouseEvent(type, { clientX: x, clientY: x }));
    }
    await settle();
    expect(stage).toHaveClass('looking');
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(stage).not.toHaveClass('looking');
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Súp xong rồi.')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('has one panel beside the game at a time', async () => {
    const { container } = open();
    await settle();
    const [settings, heard] = container.querySelectorAll('aside');
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    await press('Settings');
    expect([settings.inert, heard.inert]).toEqual([false, true]);
    await press('What the app reads');
    expect([settings.inert, heard.inert]).toEqual([true, false]);
    await press('What the app reads');
    expect([settings.inert, heard.inert]).toEqual([true, true]);
  });

  it('changes the card and the sound while the game runs', async () => {
    const onpick = vi.fn();
    const { source, opened, heard, videos, live } = open(undefined, { onpick });
    await settle();
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await settle();
    await fireEvent.click(screen.getByRole('radio', { name: 'Microphone (MCHOSE V9 Turbo+)' }));
    await settle();
    expect(heard).toEqual([SOUND.id, MIC2.id]);
    expect(videos.length).toBe(1);
    expect(onpick).toHaveBeenLastCalledWith({ video: CARD, audio: MIC2 });
    await fireEvent.click(screen.getByRole('radio', { name: 'No sound' }));
    expect(onpick).toHaveBeenLastCalledWith({ video: CARD, audio: null, silent: true });
    let arrive = (_: Track) => {};
    source.video = () => new Promise((done) => (arrive = done));
    await fireEvent.click(screen.getByRole('radio', { name: 'UGREEN Camera 4K' }));
    expect(live(videos)).toBe(0);
    expect(screen.getByText('Opening the capture card…')).toBeInTheDocument();
    await settle();
    arrive(new Track('video'));
    await settle();
    expect(opened).toEqual([CARD.id, WEBCAM.id]);
    expect(live(videos)).toBe(1);
    expect(onpick.mock.lastCall![0]).toMatchObject({ video: WEBCAM });
  });

  it('shows the translation model and whether it is ready', async () => {
    translationModel.mockResolvedValueOnce({ name: 'A model', problem: 'It is not running.' });
    open();
    expect(translationModel).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(await screen.findByText('It is not running.')).toBeInTheDocument();
    await fireEvent(window, new Event('focus'));
    expect(await screen.findByText('Ready, on this PC')).toBeInTheDocument();
    expect(screen.getByText('A model')).toBeInTheDocument();
  });

  it('changes the name of the hero once it is written, if there is one', async () => {
    const onhero = vi.fn();
    const { rerender } = open(undefined, { onhero });
    expect(screen.queryByLabelText("The hero's name")).toBeNull();
    await rerender({ hero: 'Pip' });
    const field = screen.getByLabelText("The hero's name");
    expect(field).toHaveValue('Pip');
    await fireEvent.input(field, { target: { value: ' Hiếu ' } });
    expect(onhero).not.toHaveBeenCalled();
    await fireEvent.change(field);
    expect(onhero).toHaveBeenCalledWith('Hiếu');
  });

  it('keeps the PC awake while it is open', async () => {
    const { unmount } = open();
    await settle();
    expect(lock.request).toHaveBeenCalledTimes(1);
    showWindow(false);
    showWindow(true);
    expect(lock.request).toHaveBeenCalledTimes(2);
    await settle();
    unmount();
    await settle();
    expect(lock.release).toHaveBeenCalled();
    lock.request.mockRejectedValue(new Error('no'));
    open();
    await settle();
  });

  it('leaves nothing running', async () => {
    const { unmount, live, videos, audios, onleave } = open();
    await run(600);
    await fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onleave).toHaveBeenCalled();
    unmount();
    readPicture.mockClear();
    await run(2000);
    expect(readPicture).not.toHaveBeenCalled();
    expect([live(videos), live(audios)]).toEqual([0, 0]);
  });
});
