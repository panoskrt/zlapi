import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TilePlan } from '../../lib/offline/tiles';
import { SaveOfflinePanel } from './SaveOffline';

const plan: TilePlan = {
  bbox: [22.3, 40.05, 22.4, 40.12],
  tiles: 120,
  ranges: [{ key: '/r0', offset: 0, length: 16384 }],
  glyphs: ['/g0'],
  bytes: 3 * 1024 * 1024,
};

const tiles = vi.hoisted(() => ({
  planArea: vi.fn(),
  downloadArea: vi.fn(),
  releaseKeys: vi.fn(),
}));
vi.mock('../../lib/offline/tiles', () => tiles);

const persist = vi.fn();

function setup(free: number) {
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: { estimate: () => Promise.resolve({ quota: free, usage: 0 }), persist },
  });
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(<SaveOfflinePanel bbox={plan.bbox} onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel, user: userEvent.setup() };
}

beforeEach(() => {
  vi.clearAllMocks();
  tiles.planArea.mockResolvedValue(plan);
});

describe('SaveOfflinePanel', () => {
  it('shows the size and free space, and downloads only after the user agrees', async () => {
    tiles.downloadArea.mockResolvedValue({ keys: ['/r0', '/g0'], bytes: plan.bytes });
    const { onSave, user } = setup(500 * 1024 * 1024);
    expect(screen.getByRole('status')).toHaveTextContent('Working out the map size');
    expect(await screen.findByText(/It needs 3(\.0)? MB of storage/)).toBeInTheDocument();
    expect(screen.getByText(/Free space available to this app: 500(\.0)? MB/)).toBeInTheDocument();
    expect(tiles.downloadArea).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: /^Download map \(3(\.0)? MB\) and save$/ }),
    );
    expect(persist).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ bbox: plan.bbox, bytes: plan.bytes, keys: ['/r0', '/g0'] }),
    );
  });

  it('blocks the download when the device has too little space', async () => {
    const { onSave, user } = setup(1024 * 1024);
    expect(await screen.findByText(/not enough free space/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Download map/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Save without the map' }));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('cancels without downloading', async () => {
    const { onCancel, onSave, user } = setup(500 * 1024 * 1024);
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('offers to save without the map when the size cannot be worked out', async () => {
    tiles.planArea.mockRejectedValue(new Error('archive unreachable'));
    setup(500 * 1024 * 1024);
    expect(await screen.findByText(/could not be downloaded/)).toBeInTheDocument();
  });
});
