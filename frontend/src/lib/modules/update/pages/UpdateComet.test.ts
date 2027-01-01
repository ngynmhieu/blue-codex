import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ downloadUpdate: vi.fn(), installUpdate: vi.fn() }));
vi.mock('../api', () => api);
const offer = vi.hoisted(() => ({ newerVersion: vi.fn(), postpone: vi.fn(), isPostponed: vi.fn() }));
vi.mock('../offer', () => offer);
const looks = vi.hoisted(() => [] as { state: string; text: string; gold: number; pointed: boolean }[]);
vi.mock('../widgets/comet', async (original) => {
  const real = await original<typeof import('../widgets/comet')>();
  return { ...real, cometScene: (stage: never, look: never, now: never) => (looks.push(look), real.cometScene(stage, look, now)) };
});

/** A fresh comet and a fresh running update for each case, with the Svelte that goes with them. */
let library: typeof import('@testing-library/svelte');
let tick: typeof import('svelte').tick;
let render: typeof import('@testing-library/svelte').render;
let fireEvent: typeof import('@testing-library/svelte').fireEvent;
let screen: typeof import('@testing-library/svelte').screen;
let UpdateComet: typeof import('./UpdateComet.svelte').default;
let done: () => void;
let fail: (reason: string) => void;
let tell: (percent: number) => void;

const look = () => looks[looks.length - 1];
const comet = () => screen.findByRole('button', { name: 'Update to version 0.4.0' });
const button = (name: string) => screen.getByRole('button', { name });
const star = () => screen.getByRole('button', { name: 'Show version 0.4.0 again' });
const bar = () => screen.getByRole('progressbar', { name: 'Updating to version 0.4.0' });
/** Lets promises, effects and `ms` of timers happen. */
const pass = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms);
  await tick();
};
async function downloading() {
  const view = render(UpdateComet);
  await fireEvent.click(await comet());
  await pass();
  return view;
}

beforeEach(async () => {
  vi.resetModules();
  library = await import('@testing-library/svelte');
  ({ render, fireEvent, screen } = library);
  ({ tick } = await import('svelte'));
  UpdateComet = (await import('./UpdateComet.svelte')).default;
  looks.length = 0;
  offer.newerVersion.mockReset().mockResolvedValue({ version: '0.4.0', notes: '- One thing' });
  offer.isPostponed.mockReset().mockReturnValue(false);
  offer.postpone.mockReset();
  api.installUpdate.mockReset().mockReturnValue(new Promise(() => {}));
  api.downloadUpdate.mockReset().mockImplementation((onpercent) => {
    tell = onpercent;
    return new Promise<void>((resolve, reject) => ((done = resolve), (fail = reject)));
  });
});

afterEach(() => {
  library.cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('UpdateComet', () => {
  it('is not there without a new version', async () => {
    offer.newerVersion.mockResolvedValue(null);
    const { container } = render(UpdateComet);
    await vi.waitFor(() => expect(offer.newerVersion).toHaveBeenCalled());
    await tick();
    expect(container.querySelector('canvas')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
  });

  it('comes with its number, Update and Later', async () => {
    const { container } = render(UpdateComet);
    await comet();
    expect(button('Update')).toBeInTheDocument();
    expect(button('Later')).toBeInTheDocument();
    expect(look()).toMatchObject({ state: 'offered', text: '0.4.0', gold: 0 });
    const words = container.querySelector('.words')!;
    expect(words.getAttribute('aria-live')).toBe('polite');
    expect(words.hasAttribute('data-quiet')).toBe(true);
  });

  it('lights while it or Update is pointed at', async () => {
    render(UpdateComet);
    for (const target of [await comet(), button('Update')]) {
      await fireEvent.mouseEnter(target);
      expect(look().pointed).toBe(true);
      await fireEvent.mouseLeave(target);
      expect(look().pointed).toBe(false);
    }
  });

  it('counts the download, from the comet or Update', async () => {
    vi.useFakeTimers();
    render(UpdateComet);
    await pass();
    await fireEvent.click(button('Update'));
    await pass();
    expect(bar()).not.toHaveAttribute('aria-valuenow');
    expect(bar()).toHaveTextContent('Downloading');
    expect(document.activeElement).toBe(bar());
    // Without a percentage the comet keeps its version.
    expect(look()).toMatchObject({ state: 'working', text: '0.4.0', gold: 0 });
    tell(40);
    await pass();
    expect(bar()).toHaveAttribute('aria-valuenow', '40');
    expect(look()).toMatchObject({ text: '40%', gold: 0.4 });
    expect(screen.queryByRole('button')).toBeNull();
    expect(api.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it('says that it did not work, and tries again', async () => {
    vi.useFakeTimers();
    await downloading();
    fail('no internet');
    await pass();
    expect(screen.getByText('It did not work').getAttribute('title')).toBe('no internet');
    expect(look()).toMatchObject({ state: 'offered', text: '0.4.0' });
    expect(document.activeElement).toBe(await comet());
    await fireEvent.click(button('Try again'));
    expect(api.downloadUpdate).toHaveBeenCalledTimes(2);
  });

  it('leaves a small star after Later, which brings it back', async () => {
    vi.useFakeTimers();
    render(UpdateComet);
    await pass();
    await fireEvent.click(button('Later'));
    await pass();
    expect(offer.postpone).toHaveBeenLastCalledWith('0.4.0');
    expect(look().state).toBe('later');
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
    expect(document.activeElement).toBe(star());
    await fireEvent.click(star());
    await pass();
    expect(offer.postpone).toHaveBeenLastCalledWith(null);
    expect(document.activeElement).toBe(await comet());
  });

  it('shows only the star of a version put off before', async () => {
    offer.isPostponed.mockReturnValue(true);
    render(UpdateComet);
    await screen.findByRole('button', { name: 'Show version 0.4.0 again' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('forgets a failure that is put off', async () => {
    vi.useFakeTimers();
    await downloading();
    fail('no internet');
    await pass();
    await fireEvent.click(button('Later'));
    await pass();
    const { running } = await import('../progress.svelte');
    expect(running.step).toBe('none');
    await fireEvent.click(star());
    expect(screen.queryByText('It did not work')).toBeNull();
    expect(button('Update')).toBeInTheDocument();
  });

  it('says it opens again, flies off, and only then installs', async () => {
    vi.useFakeTimers();
    const { container } = await downloading();
    tell(100);
    done();
    await pass();
    expect(bar()).toHaveTextContent('Opening again');
    await pass(1299);
    expect(look().state).toBe('working');
    await pass(1);
    expect(look().state).toBe('flying');
    await pass(1699);
    expect(api.installUpdate).not.toHaveBeenCalled();
    await pass(1);
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('goes on where it was, without asking again', async () => {
    vi.useFakeTimers();
    const first = await downloading();
    done();
    await pass();
    first.unmount();
    await pass(10_000);
    expect(api.installUpdate).not.toHaveBeenCalled();
    offer.newerVersion.mockReset().mockResolvedValue(null);
    render(UpdateComet);
    await pass();
    expect(bar()).toHaveTextContent('Opening again');
    expect(offer.newerVersion).not.toHaveBeenCalled();
    await pass(3000);
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
  });

  it('stays once the player is on the way to another page', async () => {
    vi.useFakeTimers();
    const { rerender } = await downloading();
    done();
    await pass(2900);
    expect(look().state).toBe('flying');
    // The old page still shows while the next one comes.
    await rerender({ leaving: true });
    await pass(10_000);
    expect(api.installUpdate).not.toHaveBeenCalled();
    // The way there was broken off: the Library shows again.
    await rerender({ leaving: false });
    await pass(3000);
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
  });

  it('waits while a game is being added', async () => {
    vi.useFakeTimers();
    const { work } = await import('$lib/shared/work.svelte');
    await downloading();
    done();
    await pass(2000);
    work.running = 1;
    await pass(10_000);
    expect(api.installUpdate).not.toHaveBeenCalled();
    expect(look().state).toBe('working');
    work.running = 0;
    await pass(3000);
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
  });

  it('comes back when the installing fails', async () => {
    vi.useFakeTimers();
    api.installUpdate.mockRejectedValue('the installer did not start');
    await downloading();
    done();
    await pass(3000);
    expect(screen.getByText('It did not work').getAttribute('title')).toBe('the installer did not start');
    // The keyboard was on the progress, which had already flown off.
    expect(document.activeElement).toBe(await comet());
  });

  it('does not fly under reduced motion: it is just gone', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.useFakeTimers();
    const { container } = await downloading();
    done();
    await pass();
    await pass(1300);
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
    expect(container.querySelector('canvas')).toBeNull();
    expect(looks.some((l) => l.state === 'flying')).toBe(false);
  });
});
