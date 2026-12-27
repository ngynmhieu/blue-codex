import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const installUpdate = vi.hoisted(() => vi.fn());
vi.mock('../api', () => ({ installUpdate }));
const offer = vi.hoisted(() => ({ versionToOffer: vi.fn(), postpone: vi.fn() }));
vi.mock('../offer', () => offer);

import UpdateLine from './UpdateLine.svelte';

beforeEach(() => {
  offer.versionToOffer.mockReset().mockResolvedValue({ version: '0.2.0', notes: '- One thing\n- Another' });
  offer.postpone.mockReset();
  installUpdate.mockReset();
});

describe('UpdateLine', () => {
  it('is not there without a new version', async () => {
    offer.versionToOffer.mockResolvedValue(null);
    const { container } = render(UpdateLine);
    await vi.waitFor(() => expect(offer.versionToOffer).toHaveBeenCalled());
    expect(container.textContent!.trim()).toBe('');
  });

  it('says what is new, and shows the download', async () => {
    let tell = (_: number) => {};
    installUpdate.mockImplementation((onpercent) => ((tell = onpercent), new Promise(() => {})));
    render(UpdateLine);
    expect(await screen.findByText('Version 0.2.0 is ready')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['One thing', 'Another']);
    await fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(screen.getByRole('status')).toHaveTextContent('Downloading…');
    tell(40);
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Downloading, 40%'));
    tell(100);
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Installing.'));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says why an update did not work, and tries again', async () => {
    installUpdate.mockRejectedValue('no internet');
    render(UpdateLine);
    await fireEvent.click(await screen.findByRole('button', { name: 'Update' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The update did not work: no internet');
    await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(installUpdate).toHaveBeenCalledTimes(2);
  });

  it('goes away with Later', async () => {
    render(UpdateLine);
    await fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
    expect(screen.queryByText('Version 0.2.0 is ready')).toBeNull();
    expect(offer.postpone).toHaveBeenCalledWith('0.2.0');
  });
});
