// Integration management — API keys, webhooks, deliveries and connector catalog.
import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../server.js';
import { authenticate, superAdminOnly } from '../middleware/auth.js';
import { generateApiKey, cleanScopes, presentApiKey, API_SCOPES } from '../lib/ecosystem/keys.js';
import {
  WEBHOOK_EVENTS, generateWebhookSecret, cleanEvents, parseEvents,
  presentWebhook, presentDelivery, dispatch, signPayload,
} from '../lib/ecosystem/webhooks.js';

const router = Router();
router.use(authenticate, superAdminOnly);

const CONNECTORS = [
  { id: 'fbr', name: 'FBR Digital Invoicing', category: 'Tax', status: 'built-in', detail: 'PRAL DI v1.12 — QR, retry queue and idempotency already integrated.' },
  { id: 'webhooks', name: 'Outbound Webhooks', category: 'Automation', status: 'available', detail: 'Signed HMAC events delivered to your endpoint with retries.' },
  { id: 'public-api', name: 'Public REST API', category: 'Developer', status: 'available', detail: 'Scoped API keys over trips, clients and reporting.' },
  { id: 'bank-feed', name: 'Bank Statement Feed', category: 'Finance', status: 'planned', detail: 'Connect a bank via webhook or API key to reconcile payments.' },
  { id: 'whatsapp', name: 'WhatsApp Notifications', category: 'Communication', status: 'planned', detail: 'Send trip and payment alerts to drivers and clients.' },
  { id: 'maps', name: 'Fleet Maps', category: 'Logistics', status: 'planned', detail: 'Live vehicle positions and route progress.' },
  { id: 'ecommerce', name: 'E-commerce Orders', category: 'Sales', status: 'planned', detail: 'Import orders as trips and sync delivery status.' },
];

router.get('/events', (_req, res) => res.json({ data: WEBHOOK_EVENTS }));
router.get('/connectors', (_req, res) => res.json({ data: CONNECTORS, scopes: API_SCOPES }));

// ── API keys ────────────────────────────────────────────────────
router.get('/api-keys', async (_req, res, next) => {
  try {
    const rows = await prisma.apiKey.findMany({ orderBy: { id: 'desc' } });
    res.json({ data: rows.map(presentApiKey) });
  } catch (e) { next(e); }
});

router.post('/api-keys', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (name.length < 2) return res.status(400).json({ error: 'A key name of at least 2 characters is required' });
    const { secret, keyHash, keyPrefix } = generateApiKey();
    const row = await prisma.apiKey.create({
      data: {
        name, keyHash, keyPrefix,
        scopes: JSON.stringify(cleanScopes(req.body?.scopes)),
        createdById: req.user?.id || null,
      },
    });
    res.status(201).json({ data: presentApiKey(row), secret });
  } catch (e) { next(e); }
});

router.delete('/api-keys/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const row = await prisma.apiKey.update({ where: { id }, data: { isActive: false } });
    res.json({ data: presentApiKey(row) });
  } catch (e) { next(e); }
});

// ── Webhooks ────────────────────────────────────────────────────
router.get('/webhooks', async (_req, res, next) => {
  try {
    const rows = await prisma.webhook.findMany({ orderBy: { id: 'desc' }, include: { _count: { select: { deliveries: true } } } });
    res.json({ data: rows.map(h => ({ ...presentWebhook(h), deliveryCount: h._count.deliveries })) });
  } catch (e) { next(e); }
});

router.post('/webhooks', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const url = String(req.body?.url || '').trim();
    const events = cleanEvents(req.body?.events);
    if (name.length < 2) return res.status(400).json({ error: 'A webhook name is required' });
    if (!/^https?:\/\/[^\s]+$/i.test(url)) return res.status(400).json({ error: 'A valid http(s) URL is required' });
    if (!events.length) return res.status(400).json({ error: 'Select at least one supported event' });
    const { secret, secretPrefix } = generateWebhookSecret();
    const row = await prisma.webhook.create({
      data: { name, url, events: JSON.stringify(events), secret, secretPrefix, createdById: req.user?.id || null },
    });
    res.status(201).json({ data: presentWebhook(row), secret });
  } catch (e) { next(e); }
});

router.put('/webhooks/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const data = {};
    if (req.body?.name !== undefined) data.name = String(req.body.name).trim().slice(0, 80);
    if (req.body?.url !== undefined) {
      const url = String(req.body.url).trim();
      if (!/^https?:\/\/[^\s]+$/i.test(url)) return res.status(400).json({ error: 'A valid http(s) URL is required' });
      data.url = url;
    }
    if (req.body?.events !== undefined) {
      const events = cleanEvents(req.body.events);
      if (!events.length) return res.status(400).json({ error: 'Select at least one supported event' });
      data.events = JSON.stringify(events);
    }
    if (req.body?.isActive !== undefined) data.isActive = Boolean(req.body.isActive);
    const row = await prisma.webhook.update({ where: { id }, data });
    res.json({ data: presentWebhook(row) });
  } catch (e) { next(e); }
});

router.delete('/webhooks/:id', async (req, res, next) => {
  try {
    await prisma.webhook.delete({ where: { id: Number(req.params.id) } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/webhooks/:id/deliveries', async (req, res, next) => {
  try {
    const rows = await prisma.webhookDelivery.findMany({
      where: { webhookId: Number(req.params.id) }, orderBy: { id: 'desc' }, take: 100,
    });
    res.json({ data: rows.map(presentDelivery) });
  } catch (e) { next(e); }
});

router.post('/webhooks/:id/test', async (req, res, next) => {
  try {
    const hook = await prisma.webhook.findUnique({ where: { id: Number(req.params.id) } });
    if (!hook) return res.status(404).json({ error: 'Webhook not found' });
    const payload = JSON.stringify({
      id: crypto.randomUUID(), event: 'webhook.test', createdAt: new Date().toISOString(),
      tenantId: hook.tenantId, data: { message: 'PGT ERP test event' },
    });
    const delivery = await prisma.webhookDelivery.create({
      data: { webhookId: hook.id, tenantId: hook.tenantId, event: 'webhook.test', payload, status: 'pending' },
    });
    await dispatch(prisma, delivery.id);
    const result = await prisma.webhookDelivery.findUnique({ where: { id: delivery.id } });
    res.json({ data: presentDelivery(result) });
  } catch (e) { next(e); }
});

// Helper exposed for local verification of signature format.
router.get('/signature-example', (req, res) => {
  const timestamp = String(Date.now());
  res.json({ timestamp, signature: signPayload('whsec_example', timestamp, '{}') });
});

export default router;
