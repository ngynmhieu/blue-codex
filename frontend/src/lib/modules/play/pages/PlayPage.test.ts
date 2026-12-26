import { render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ openPlay: vi.fn(), closePlay: vi.fn(async () => {}), checkPlay: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../devices', () => ({ realDevices: () => ({}) }));
const props = vi.hoisted(() => ({ stage: null as any }));
vi.mock('../widgets/Stage.svelte', () => ({ default: (_: unknown, p: unknown) => void (props.stage = p) }));

import { loadSettings, saveSettings } from '../settings';
import { CHOICE, WEBCAM } from '../testCard';
import PlayPage from './PlayPage.svelte';

const onleave = vi.fn();
const play = () => render(PlayPage, { game: 'fft', onleave });

beforeEach(() => {
  localStorage.clear();
  saveSettings({ choice: CHOICE, heroes: { fft: 'Hiếu' } });
  api.openPlay.mockReset();
  api.checkPlay.mockReset().mockResolvedValue({ hero_name: 'Pip', translated: 9 });
  api.closePlay.mockClear();
  onleave.mockClear();
  props.stage = null;
});

describe('PlayPage', () => {
  it('shows the picture at once and reads when the session is open', async () => {
    let open = (_: number) => {};
    api.openPlay.mockReturnValue(new Promise((done) => (open = done)));
    const { unmount } = play();
    expect(props.stage.choice).toEqual(CHOICE);
    expect(api.openPlay).toHaveBeenCalledWith('fft', 'Hiếu');
    expect(props.stage.session).toBeNull();
    open(4);
    await waitFor(() => expect(props.stage.session).toBe(4));
    props.stage.onleave();
    expect(onleave).toHaveBeenCalledOnce();
    unmount();
    expect(api.closePlay).toHaveBeenCalledWith(4);
  });

  it('plays on when the session does not open', async () => {
    api.openPlay.mockRejectedValue('This game has no script yet.');
    play();
    await waitFor(() => expect(props.stage.notice).toBe('This game has no script yet.'));
    expect(props.stage.session).toBeNull();
  });

  it('closes a session that opens after leaving', async () => {
    let open = (_: number) => {};
    api.openPlay.mockReturnValue(new Promise((done) => (open = done)));
    play().unmount();
    open(1);
    await waitFor(() => expect(api.closePlay).toHaveBeenCalledWith(1));
  });

  it('remembers another card', () => {
    api.openPlay.mockResolvedValue(1);
    play();
    props.stage.onpick({ video: WEBCAM, audio: null });
    expect(loadSettings().choice).toEqual({ video: WEBCAM, audio: null });
  });

  it('reads on with another name for the hero', async () => {
    api.openPlay.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { unmount } = play();
    await waitFor(() => expect(props.stage.hero).toBe('Hiếu'));
    props.stage.onhero('Hiếu');
    expect(api.openPlay).toHaveBeenCalledTimes(1);
    props.stage.onhero('An');
    await waitFor(() => expect(props.stage.session).toBe(2));
    expect(api.openPlay).toHaveBeenLastCalledWith('fft', 'An');
    expect(loadSettings().heroes).toEqual({ fft: 'An' });
    // Nothing written means the name in the game's text.
    api.openPlay.mockResolvedValueOnce(3);
    props.stage.onhero('');
    await waitFor(() => expect(props.stage.session).toBe(3));
    expect(props.stage.hero).toBe('Pip');
    unmount();
    expect(api.closePlay).toHaveBeenCalledWith(3);
  });

  it('asks for no name when nothing would use it', async () => {
    api.openPlay.mockResolvedValue(1);
    api.checkPlay.mockResolvedValue({ hero_name: 'Pip', translated: 0 });
    play();
    await waitFor(() => expect(api.checkPlay).toHaveBeenCalled());
    expect(props.stage.hero).toBeNull();
  });

  it('goes back to the game when no card was chosen yet', () => {
    localStorage.clear();
    play();
    expect(onleave).toHaveBeenCalledOnce();
    expect(props.stage).toBeNull();
    expect(api.openPlay).not.toHaveBeenCalled();
  });
});
