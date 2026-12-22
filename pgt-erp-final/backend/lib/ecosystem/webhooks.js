// Outbound webhooks — HMAC signing, dispatch and retry scheduling.
import crypto from 'crypto';

export const WEBHOOK_EVENTS = [
  { name: 'trip.created', description: 'A new trip is booked' },
  { name: 'trip.status_changed', description: 'A trip moves to a new status' },
  { name: 'payment.recorded', description: 'A client or vendor payment is posted' },
  { name: 'invoice.submitted', description: 'A tax invoice is submitted to FBR' },
];

const EVENT_NAMES = WEBHOOK_EVENTS.map(e => e.name);
const MAX_ATTEMPTS = 4;
const RETRY_DELAYS_MS = [30_000, 120_000, 600_000];

export function generateWebhookSecret() {
  const secret = 'whsec_' + crypto.randomBytes(24).toString('base64url');
  return { secret, secretPrefix: secret.slice(0, 14) };
}

export function cleanEvents(input) {
  const raw = Array.isArray(input) ? input : [];
  const valid = raw.filter(e => EVENT_NAMES.includes(e));
  return [...new Set(valid)];
}

export function parseEvents(value) {
  try { const a = JSON.parse(value || '[]'); return Array.isArray(a) ? a : []; }
  catch { return []; }
}

export function parseScopes(value) {
  try { const a = JSON.parse(value || '[]'); return Array.isArray(a) ? a : []; }
  catch { return []; }
}

// Signature is over `${timestamp}.${rawBody}` so replays can be rejected.
export function signPayload(secret, timestamp, rawBody) {
  return 'sha256=' + crypto.createHmac('sha256', String(secret))
    .update(`${timestamp}.${rawBody}`).digest('hex');
}

export function verifySignature(secret, timestamp, rawBody, signature, toleranceMs = 300_000) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > toleranceMs) return false;
  const expected = signPayload(secret, timestamp, rawBody);
  const a = Buffer.from(expected); const b = Buffer.from(String(signature || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function subscribes(webhook, event) {
  return webhook.isActive && parseEvents(webhook.events).includes(event);
}

export function retryDelay(attempts) {
  return RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)] || 0;
}

export function presentWebhook(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: parseEvents(row.events),
    isActive: row.isActive,
    secretPrefix: row.secretPrefix,
    createdAt: row.createdAt,
  };
}

export function presentDelivery(row) {
  if (!row) return null;
  return {
    id: row.id,
    webhookId: row.webhookId,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    responseStatus: row.responseStatus ?? null,
    error: row.error || null,
    nextRetryAt: row.nextRetryAt || null,
    deliveredAt: row.deliveredAt || null,
    createdAt: row.createdAt,
  };
}

// Creates delivery records for every active subscriber, then attempts each one.
// Safe to call fire-and-forget from a route handler.
export async function emit(prisma, event, payload) {
  if (!EVENT_NAMES.includes(event)) return [];
  const hooks = await prisma.webhook.findMany({ where: { isActive: true } });
  const targets = hooks.filter(h => subscribes(h, event));
  const deliveries = [];
  for (const hook of targets) {
    const body = JSON.stringify({
      id: crypto.randomUUID(),
      event,
      createdAt: new Date().toISOString(),
      tenantId: hook.tenantId,
      data: payload,
    });
    const delivery = await prisma.webhookDelivery.create({
      data: { webhookId: hook.id, tenantId: hook.tenantId, event, payload: body, status: 'pending' },
    });
    deliveries.push(delivery);
  }
  await Promise.all(deliveries.map(d => dispatch(prisma, d.id).catch(() => {})));
  return deliveries;
}

export async function dispatch(prisma, deliveryId) {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { webhook: true } });
  if (!delivery || delivery.status === 'delivered') return;
  const hook = delivery.webhook;
  if (!hook || !hook.isActive) {
    await prisma.webhookDelivery.update({ where: { id: deliveryId }, data: { status: 'cancelled', error: 'Webhook disabled' } });
    return;
  }
  const attempts = delivery.attempts + 1;
  const timestamp = String(Date.now());
  const signature = signPayload(hook.secret, timestamp, delivery.payload);
  try {
    const res = await fetch(hook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PGT-Event': delivery.event,
        'X-PGT-Delivery': String(delivery.id),
        'X-PGT-Timestamp': timestamp,
        'X-PGT-Signature': signature,
      },
      body: delivery.payload,
      signal: AbortSignal.timeout(10_000),
      redirect: 'manual',
    });
    const ok = res.status >= 200 && res.status < 300;
    await prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: ok
        ? { status: 'delivered', attempts, responseStatus: res.status, deliveredAt: new Date(), error: null, nextRetryAt: null }
        : { status: attempts >= MAX_ATTEMPTS ? 'failed' : 'retrying', attempts, responseStatus: res.status, error: `HTTP ${res.status}`, nextRetryAt: attempts >= MAX_ATTEMPTS ? null : new Date(Date.now() + retryDelay(attempts)) },
    });
  } catch (err) {
    await prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        status: attempts >= MAX_ATTEMPTS ? 'failed' : 'retrying',
        attempts,
        error: String(err?.message || err).slice(0, 300),
        nextRetryAt: attempts >= MAX_ATTEMPTS ? null : new Date(Date.now() + retryDelay(attempts)),
      },
    });
  }
}

export async function retryDue(prisma, limit = 20) {
  const due = await prisma.webhookDelivery.findMany({
    where: { status: 'retrying', nextRetryAt: { lte: new Date() } },
    take: limit,
  });
  for (const row of due) await dispatch(prisma, row.id).catch(() => {});
  return due.length;
}
