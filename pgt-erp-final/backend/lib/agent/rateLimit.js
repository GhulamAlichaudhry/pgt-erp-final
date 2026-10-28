const buckets = new Map();

export function rateLimitHit(key, { limit, windowMs, now = Date.now() }) {
  const fresh = (buckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (fresh.length >= limit) {
    buckets.set(key, fresh);
    return { ok: false, remaining: 0, retryAfterMs: windowMs - (now - fresh[0]) };
  }
  fresh.push(now);
  buckets.set(key, fresh);
  return { ok: true, remaining: limit - fresh.length, retryAfterMs: 0 };
}

export function resetRateLimits() {
  buckets.clear();
}

export function limitFromEnv(env, name, fallback) {
  const n = Number(env?.[name]);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(1000, Math.round(n));
}
