/** Offline-first queue for the mobile field app. Trips are captured locally and synced later. */
import { api, type Row } from './api';

export interface QueuedTrip {
  id: string;
  createdAt: string;
  status: 'pending' | 'syncing' | 'synced' | 'error';
  error?: string;
  payload: Row;
}

const KEY = 'pgt_field_queue';

export function loadQueue(): QueuedTrip[] {
  try {
    const raw = localStorage.getItem(KEY);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function saveQueue(items: QueuedTrip[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage unavailable */ }
}

export function enqueueTrip(payload: Row): QueuedTrip {
  const item: QueuedTrip = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    status: 'pending',
    payload,
  };
  const items = loadQueue();
  items.unshift(item);
  saveQueue(items);
  return item;
}

export function removeQueued(id: string) {
  saveQueue(loadQueue().filter(i => i.id !== id));
}

export function clearSynced() {
  saveQueue(loadQueue().filter(i => i.status !== 'synced'));
}

export async function syncQueue(): Promise<{ synced: number; failed: number }> {
  const items = loadQueue();
  let synced = 0; let failed = 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced, failed: items.filter(i => i.status === 'pending').length };
  }
  for (const item of items) {
    if (item.status === 'synced' || item.status === 'syncing') continue;
    item.status = 'syncing';
    saveQueue(items);
    try {
      await api.createTrip(item.payload);
      item.status = 'synced';
      synced += 1;
    } catch (err) {
      item.status = 'error';
      item.error = err instanceof Error ? err.message : 'Sync failed';
      failed += 1;
    }
    saveQueue(items);
  }
  return { synced, failed };
}
