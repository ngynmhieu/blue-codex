import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkUpdate = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ checkUpdate }));

const HOUR = 60 * 60 * 1000;
const NEW = { version: '0.2.0', notes: '- New' };
let offer: typeof import('./offer');

beforeEach(async () => {
  vi.resetModules();
  checkUpdate.mockReset().mockResolvedValue(NEW);
  offer = await import('./offer');
});

describe('newerVersion', () => {
  it('asks once, and again after some hours', async () => {
    expect(await offer.newerVersion(0)).toEqual(NEW);
    expect(await offer.newerVersion(HOUR)).toEqual(NEW);
    expect(checkUpdate).toHaveBeenCalledTimes(1);
    await offer.newerVersion(7 * HOUR);
    expect(checkUpdate).toHaveBeenCalledTimes(2);
  });

  it('says nothing without internet, and asks again the next time', async () => {
    checkUpdate.mockRejectedValueOnce('no internet');
    expect(await offer.newerVersion(0)).toBeNull();
    expect(await offer.newerVersion(1)).toEqual(NEW);
  });
});

describe('postpone', () => {
  it('puts off one version, until it is taken back', () => {
    offer.postpone('0.2.0');
    expect([offer.isPostponed('0.2.0'), offer.isPostponed('0.3.0')]).toEqual([true, false]);
    offer.postpone(null);
    expect(offer.isPostponed('0.2.0')).toBe(false);
  });
});
