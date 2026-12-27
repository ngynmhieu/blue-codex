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

describe('versionToOffer', () => {
  it('asks once, and again after some hours', async () => {
    expect(await offer.versionToOffer(0)).toEqual(NEW);
    expect(await offer.versionToOffer(HOUR)).toEqual(NEW);
    expect(checkUpdate).toHaveBeenCalledTimes(1);
    await offer.versionToOffer(7 * HOUR);
    expect(checkUpdate).toHaveBeenCalledTimes(2);
  });

  it('keeps quiet about a version that was put off, but not about the next one', async () => {
    offer.postpone('0.2.0');
    expect(await offer.versionToOffer(0)).toBeNull();
    checkUpdate.mockResolvedValue({ ...NEW, version: '0.3.0' });
    expect((await offer.versionToOffer(7 * HOUR))?.version).toBe('0.3.0');
  });

  it('says nothing without internet, and asks again the next time', async () => {
    checkUpdate.mockRejectedValueOnce('no internet');
    expect(await offer.versionToOffer(0)).toBeNull();
    expect(await offer.versionToOffer(1)).toEqual(NEW);
  });
});
