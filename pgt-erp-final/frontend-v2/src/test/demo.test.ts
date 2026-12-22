import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { enableDemoMode } from '../lib/demo';

/** Regression: the demo interceptor must strip "/v1" but keep the leading slash,
 *  otherwise every switch case misses and the whole preview renders empty. */
describe('demo mode request interception', () => {
  const originalFetch = window.fetch;

  beforeEach(() => { enableDemoMode(); });
  afterEach(() => { window.fetch = originalFetch; });

  const get = async (path: string) => {
    const res = await window.fetch(path);
    return (await res.json()) as { data: any; secret?: string };
  };

  it('returns seeded overview data for /v1/reports/overview', async () => {
    const body = await get('/v1/reports/overview');
    expect(body.data.revenue).toBe(6840000);
    expect(body.data.tripCount).toBeGreaterThan(0);
  });

  it('returns seeded intelligence data for /v1/intelligence/summary', async () => {
    const body = await get('/v1/intelligence/summary');
    expect(body.data.forecast).toBeDefined();
    expect(body.data.anomalies.length).toBeGreaterThan(0);
  });

  it('returns the demo user and integration records', async () => {
    expect((await get('/v1/auth/me')).data.name).toBe('Demo Operator');
    expect((await get('/v1/integrations/api-keys')).data.length).toBeGreaterThan(0);
    expect((await get('/v1/tenant')).data.name).toBe('PGT International');
  });

  it('ignores query strings and handles token refresh', async () => {
    expect((await get('/v1/reports/overview?month=2026-12')).data.revenue).toBe(6840000);
    const res = await window.fetch('/v1/auth/refresh', { method: 'POST' });
    expect((await res.json()).access_token).toBe('demo-token');
  });
});
