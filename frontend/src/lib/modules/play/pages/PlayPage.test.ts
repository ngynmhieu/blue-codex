import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ openPlay: vi.fn(), closePlay: vi.fn(async () => {}) }));
vi.mock('../api', () => api);
vi.mock('../devices', () => ({ realDevices: () => ({}) }));
const props = vi.hoisted(() => ({ setup: null as any, stage: null as any }));
vi.mock('../widgets/Setup.svelte', () => ({ default: (_: unknown, p: unknown) => void (props.setup = p) }));
vi.mock('../widgets/Stage.svelte', () => ({ default: (_: unknown, p: unknown) => void (props.stage = p) }));

import { CHOICE } from '../testCard';
import PlayPage from './PlayPage.svelte';

const start = (game: string | null = 'fft') => props.setup.onstart({ game, hero: 'Hiếu', choice: CHOICE });

beforeEach(() => {
  api.openPlay.mockReset();
  api.closePlay.mockClear();
  props.setup = props.stage = null;
});

describe('PlayPage', () => {
  it('shows the picture at once and reads when the session is open', async () => {
    let open = (_: number) => {};
    api.openPlay.mockReturnValue(new Promise((done) => (open = done)));
    render(PlayPage);
    start();
    await waitFor(() => expect(props.stage?.choice).toEqual(CHOICE));
    expect(api.openPlay).toHaveBeenCalledWith('fft', 'Hiếu');
    expect(props.stage.session).toBeNull();
    open(4);
    await waitFor(() => expect(props.stage.session).toBe(4));
    props.stage.onleave();
    expect(api.closePlay).toHaveBeenCalledWith(4);
  });

  it('plays on when the session does not open', async () => {
    api.openPlay.mockRejectedValue('This game has no script yet.');
    render(PlayPage);
    start();
    await waitFor(() => expect(props.stage?.notice).toBe('This game has no script yet.'));
    expect(props.stage.session).toBeNull();
  });

  it('closes a session that opens after leaving', async () => {
    const waiting: ((n: number) => void)[] = [];
    api.openPlay.mockImplementation(() => new Promise((done) => waiting.push(done)));
    const { unmount } = render(PlayPage);
    start();
    await waitFor(() => expect(props.stage).not.toBeNull());
    props.stage.onleave();
    start();
    waiting[0](1);
    await waitFor(() => expect(api.closePlay).toHaveBeenCalledWith(1));
    waiting[1](2);
    await waitFor(() => expect(props.stage.session).toBe(2));
    unmount();
    expect(api.closePlay).toHaveBeenLastCalledWith(2);
  });

  it('needs no game', async () => {
    render(PlayPage);
    start(null);
    await waitFor(() => expect(props.stage).not.toBeNull());
    expect(api.openPlay).not.toHaveBeenCalled();
  });
});
