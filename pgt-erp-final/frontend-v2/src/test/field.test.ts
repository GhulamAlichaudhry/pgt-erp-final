import { beforeEach, describe, expect, it, vi } from 'vitest';

const createTrip = vi.fn();
vi.mock('../lib/api', () => ({ api: { createTrip: (...args: unknown[]) => createTrip(...args) } }));

import { clearSynced, enqueueTrip, loadQueue, removeQueued, syncQueue } from '../lib/field';

describe('offline field queue', () => {
  beforeEach(() => {
    localStorage.clear();
    createTrip.mockReset();
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  });

  it('stores trips locally and reads them back', () => {
    const item = enqueueTrip({ client: 'Al-Falah Traders', route: 'Lahore → Karachi' });
    expect(item.status).toBe('pending');
    expect(loadQueue()).toHaveLength(1);
    expect(loadQueue()[0].payload.client).toBe('Al-Falah Traders');
  });

  it('syncs pending trips and marks them synced', async () => {
    createTrip.mockResolvedValue({ data: { id: 1 } });
    enqueueTrip({ client: 'A' });
    enqueueTrip({ client: 'B' });
    const result = await syncQueue();
    expect(result).toEqual({ synced: 2, failed: 0 });
    expect(loadQueue().every(i => i.status === 'synced')).toBe(true);
    expect(createTrip).toHaveBeenCalledTimes(2);
    clearSynced();
    expect(loadQueue()).toHaveLength(0);
  });

  it('keeps a failed trip in the queue for retry', async () => {
    createTrip.mockRejectedValue(new Error('offline'));
    enqueueTrip({ client: 'C' });
    const result = await syncQueue();
    expect(result).toEqual({ synced: 0, failed: 1 });
    expect(loadQueue()[0].status).toBe('error');
    expect(loadQueue()[0].error).toBe('offline');
  });

  it('does not attempt network calls while offline', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    enqueueTrip({ client: 'D' });
    const result = await syncQueue();
    expect(result).toEqual({ synced: 0, failed: 1 });
    expect(createTrip).not.toHaveBeenCalled();
    expect(loadQueue()[0].status).toBe('pending');
  });

  it('removes a single queued trip', () => {
    const item = enqueueTrip({ client: 'E' });
    removeQueued(item.id);
    expect(loadQueue()).toHaveLength(0);
  });
});
