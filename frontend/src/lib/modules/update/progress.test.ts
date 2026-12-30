import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ downloadUpdate: vi.fn(), installUpdate: vi.fn() }));
vi.mock('./api', () => api);

let progress: typeof import('./progress.svelte');
let done: () => void;
let fail: (reason: string) => void;
let tell: (percent: number) => void;

beforeEach(async () => {
  vi.resetModules();
  api.installUpdate.mockReset();
  api.downloadUpdate.mockReset().mockImplementation((onpercent) => {
    tell = onpercent;
    return new Promise<void>((resolve, reject) => ((done = resolve), (fail = reject)));
  });
  progress = await import('./progress.svelte');
});

describe('progress', () => {
  it('asks once while a download runs, and when it is there', async () => {
    progress.start('0.4.0');
    progress.start('0.4.0');
    expect(progress.running).toMatchObject({ version: '0.4.0', step: 'loading', percent: null });
    tell(40);
    expect(progress.running.percent).toBe(40);
    done();
    await vi.waitFor(() => expect(progress.running.step).toBe('ready'));
    progress.start('0.4.0');
    expect(api.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it('keeps why a download failed, until it is forgotten', async () => {
    progress.start('0.4.0');
    tell(10);
    fail('no internet');
    await vi.waitFor(() => expect(progress.running.step).toBe('failed'));
    expect(progress.running.problem).toBe('no internet');
    progress.forget();
    expect(progress.running).toMatchObject({ step: 'none', percent: null, problem: null });
  });

  it('starts anew after a failure', async () => {
    progress.start('0.4.0');
    tell(10);
    fail('no internet');
    await vi.waitFor(() => expect(progress.running.step).toBe('failed'));
    progress.start('0.4.0');
    expect(progress.running).toMatchObject({ step: 'loading', percent: null, problem: null });
    expect(api.downloadUpdate).toHaveBeenCalledTimes(2);
  });

  it('installs once, and says why it could not', async () => {
    let refuse!: (reason: string) => void;
    api.installUpdate.mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
    void progress.install();
    void progress.install();
    expect(api.installUpdate).toHaveBeenCalledTimes(1);
    refuse('the installer did not start');
    await vi.waitFor(() => expect(progress.running.step).toBe('failed'));
    expect(progress.running.problem).toBe('the installer did not start');
    void progress.install();
    expect(api.installUpdate).toHaveBeenCalledTimes(2);
  });
});
