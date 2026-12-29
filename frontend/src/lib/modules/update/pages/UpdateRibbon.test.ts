import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const installUpdate = vi.hoisted(() => vi.fn());
vi.mock('../api', () => ({ installUpdate }));
const offer = vi.hoisted(() => ({ newerVersion: vi.fn(), postpone: vi.fn(), isPostponed: vi.fn() }));
vi.mock('../offer', () => offer);

import UpdateRibbon from './UpdateRibbon.svelte';

const seal = () => screen.findByRole('button', { name: 'Update to version 0.2.0' });

beforeEach(() => {
  offer.newerVersion.mockReset().mockResolvedValue({ version: '0.2.0', notes: '- One thing' });
  offer.isPostponed.mockReset().mockReturnValue(false);
  offer.postpone.mockReset();
  installUpdate.mockReset();
});

describe('UpdateRibbon', () => {
  it('is not there without a new version', async () => {
    offer.newerVersion.mockResolvedValue(null);
    const { container } = render(UpdateRibbon);
    await vi.waitFor(() => expect(offer.newerVersion).toHaveBeenCalled());
    expect(container.querySelector('section')).toBeNull();
  });

  it('counts the download once the seal is pressed', async () => {
    let tell = (_: number) => {};
    installUpdate.mockImplementation((onpercent) => ((tell = onpercent), new Promise(() => {})));
    render(UpdateRibbon);
    await fireEvent.click(await seal());
    const bar = screen.getByRole('progressbar', { name: 'Updating to version 0.2.0' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByRole('status')).toHaveTextContent('Blue Codex closes and opens again.');
    tell(40);
    await vi.waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '40'));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says why an update did not work, and tries again', async () => {
    installUpdate.mockRejectedValue('no internet');
    render(UpdateRibbon);
    await fireEvent.click(await seal());
    expect(await screen.findByRole('alert')).toHaveTextContent('The update did not work: no internet');
    await fireEvent.click(await seal());
    expect(installUpdate).toHaveBeenCalledTimes(2);
  });

  it('leaves its tip after Later, which brings it back', async () => {
    render(UpdateRibbon);
    await fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
    expect(offer.postpone).toHaveBeenLastCalledWith('0.2.0');
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show version 0.2.0 again' }));
    expect(offer.postpone).toHaveBeenLastCalledWith(null);
    expect(await seal()).toBeInTheDocument();
  });

  it('shows only the tip of a version that was put off before', async () => {
    offer.isPostponed.mockReturnValue(true);
    render(UpdateRibbon);
    expect(await screen.findByRole('button', { name: 'Show version 0.2.0 again' })).toBeInTheDocument();
  });
});
