import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateApiKey, hashApiKey, cleanScopes, hasScope, API_SCOPES,
} from '../lib/ecosystem/keys.js';
import {
  generateWebhookSecret, cleanEvents, parseEvents, signPayload, verifySignature,
  subscribes, retryDelay, presentDelivery, emit, dispatch, WEBHOOK_EVENTS,
} from '../lib/ecosystem/webhooks.js';

test('API keys are hashed, prefixed and scoped', () => {
  const key = generateApiKey();
  assert.ok(key.secret.startsWith('pgt_live_'));
  assert.equal(key.keyHash, hashApiKey(key.secret));
  assert.equal(key.keyPrefix, key.secret.slice(0, 16));
  assert.deepEqual(cleanScopes(['read:trips', 'bogus', 'read:trips']), ['read:trips']);
  assert.deepEqual(cleanScopes(['bogus']), ['read:trips', 'read:clients', 'read:reports']);
  assert.ok(API_SCOPES.includes('write:trips'));
  assert.equal(hasScope({ scopes: JSON.stringify(['read:trips']) }, 'read:trips'), true);
  assert.equal(hasScope({ scopes: JSON.stringify(['read:trips']) }, 'write:trips'), false);
  assert.equal(hasScope({ scopes: JSON.stringify(['*']) }, 'write:trips'), true);
  assert.equal(hasScope({ scopes: 'not json' }, 'read:trips'), false);
});

test('webhook secrets and event filters are validated', () => {
  const s = generateWebhookSecret();
  assert.ok(s.secret.startsWith('whsec_'));
  assert.equal(s.secretPrefix, s.secret.slice(0, 14));
  assert.deepEqual(cleanEvents(['trip.created', 'fake', 'trip.created']), ['trip.created']);
  assert.deepEqual(parseEvents('["trip.created"]'), ['trip.created']);
  assert.deepEqual(parseEvents('bad json'), []);
  assert.equal(subscribes({ isActive: true, events: '["trip.created"]' }, 'trip.created'), true);
  assert.equal(subscribes({ isActive: false, events: '["trip.created"]' }, 'trip.created'), false);
  assert.equal(subscribes({ isActive: true, events: '["trip.created"]' }, 'payment.recorded'), false);
  assert.ok(WEBHOOK_EVENTS.length >= 4);
  assert.equal(retryDelay(1), 30_000);
  assert.equal(retryDelay(99), 600_000);
});

test('HMAC signatures verify payload and timestamp and reject tampering', () => {
  const ts = String(Date.now());
  const body = '{"event":"trip.created"}';
  const sig = signPayload('whsec_test', ts, body);
  assert.ok(sig.startsWith('sha256='));
  assert.equal(verifySignature('whsec_test', ts, body, sig), true);
  assert.equal(verifySignature('whsec_test', ts, body + ' ', sig), false);
  assert.equal(verifySignature('wrong', ts, body, sig), false);
  assert.equal(verifySignature('whsec_test', String(Date.now() - 600_000), body, sig), false);
  assert.equal(verifySignature('whsec_test', 'not-a-time', body, sig), false);
});

test('delivery presentation hides payload and secret', () => {
  const view = presentDelivery({
    id: 1, webhookId: 2, event: 'trip.created', status: 'delivered', attempts: 1,
    responseStatus: 200, error: null, nextRetryAt: null, deliveredAt: new Date(),
    createdAt: new Date(), payload: 'secret data', secret: 'whsec_secret',
  });
  assert.equal(view.status, 'delivered');
  assert.equal('payload' in view, false);
  assert.equal('secret' in view, false);
});

test('emit creates one delivery per subscriber and dispatches them', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return { status: 204 };
  };
  const hook = { id: 7, tenantId: 'default', isActive: true, events: '["trip.created"]', secret: 'whsec_x', url: 'https://example.test/hook' };
  const delivery = { id: 11, webhookId: 7, tenantId: 'default', event: 'trip.created', payload: '{}', status: 'pending', attempts: 0 };
  const prisma = {
    webhook: { findMany: async () => [hook] },
    webhookDelivery: {
      create: async ({ data }) => ({ ...delivery, ...data }),
      findUnique: async () => ({ ...delivery, webhook: hook }),
      update: async ({ data }) => ({ ...delivery, ...data }),
    },
  };
  try {
    const created = await emit(prisma, 'trip.created', { tripId: 1 });
    assert.equal(created.length, 1);
    assert.equal(created[0].webhookId, 7);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers['X-PGT-Event'], 'trip.created');
    assert.ok(calls[0].headers['X-PGT-Signature'].startsWith('sha256='));
  } finally { globalThis.fetch = originalFetch; }
});

test('failed deliveries are scheduled for retry, not dropped', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  const delivery = { id: 12, webhookId: 7, tenantId: 'default', event: 'trip.created', payload: '{}', status: 'pending', attempts: 0 };
  let saved = null;
  const prisma = {
    webhookDelivery: {
      findUnique: async () => ({ ...delivery, webhook: { id: 7, isActive: true, secret: 'whsec_x', url: 'https://example.test' } }),
      update: async ({ data }) => { saved = data; return { ...delivery, ...data }; },
    },
  };
  try {
    await dispatch(prisma, 12);
    assert.equal(saved.status, 'retrying');
    assert.equal(saved.attempts, 1);
    assert.ok(saved.nextRetryAt instanceof Date);
  } finally { globalThis.fetch = originalFetch; }
});
