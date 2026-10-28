import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, financialReportsOnly, requireAnyRole } from '../middleware/auth.js';
import { aiConfig, completeChat } from '../lib/agent/llm.js';
import { runAgentChat } from '../lib/agent/chat.js';
import { todayIn } from '../lib/agent/dates.js';
import { logAgentQuery } from '../lib/agent/log.js';
import { limitFromEnv, rateLimitHit } from '../lib/agent/rateLimit.js';
import { composeBriefing, saveBriefing } from '../lib/agent/schedule.js';
import { resolveRules, validateRuleInput } from '../lib/agent/alerts.js';
import { collectLiveAlerts } from '../lib/agent/live.js';
import { API_KEY_ROLE, cleanKeyName, generateApiKey, presentApiKey } from '../lib/agent/keys.js';

const router = Router();
router.use(authenticate);

function presentBriefing(row) {
  if (!row) return null;
  let summary = null;
  try { summary = JSON.parse(row.summary); } catch { summary = null; }
  return {
    id: row.id,
    date: row.briefDate,
    createdAt: row.createdAt,
    emailedTo: row.emailedTo,
    summary,
  };
}

router.get('/status', (req, res) => {
  const cfg = aiConfig();
  return res.json({ enabled: cfg.enabled, model: cfg.enabled ? cfg.model : null });
});

router.post('/chat', async (req, res, next) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Message is required' });
  if (message.length > 2000) return res.status(400).json({ error: 'Message is too long' });
  const cfg = aiConfig();
  if (!cfg.enabled) return res.status(503).json({ error: 'Ask PGT is turned off.', code: 'ai_disabled' });
  const limit = limitFromEnv(process.env, 'AI_RATE_LIMIT_PER_HOUR', 30);
  const hit = rateLimitHit(`user:${req.user.id}`, { limit, windowMs: 60 * 60 * 1000 });
  if (!hit.ok) {
    return res.status(429).json({ error: 'Ask PGT rate limit reached. Try again later.', retryAfterMs: hit.retryAfterMs });
  }
  try {
    const today = todayIn();
    const result = await runAgentChat({
      question: message,
      history: req.body?.history,
      role: req.user.role,
      today,
      prisma,
      complete: input => completeChat({ ...input, env: process.env }),
    });
    await logAgentQuery(prisma, {
      userId: req.user.id,
      source: 'chat',
      question: message,
      tools: result.toolsUsed,
      answerSummary: result.answer,
      denied: result.denied,
      ip: req.ip,
    });
    return res.json({ data: result });
  } catch (err) {
    await logAgentQuery(prisma, {
      userId: req.user.id,
      source: 'chat',
      question: message,
      tools: [],
      answerSummary: 'The model request failed',
      denied: false,
      ip: req.ip,
    });
    return next(err);
  }
});

router.get('/briefing/latest', financialReportsOnly, async (req, res) => {
  try {
    const row = await prisma.ownerBriefing.findFirst({ orderBy: { briefDate: 'desc' } });
    return res.json({ data: presentBriefing(row) });
  } catch (err) {
    console.error('[briefing]', err.message);
    return res.json({ data: null });
  }
});

router.get('/briefing/history', financialReportsOnly, async (req, res) => {
  try {
    const rows = await prisma.ownerBriefing.findMany({ orderBy: { briefDate: 'desc' }, take: 30 });
    return res.json({ data: rows.map(presentBriefing) });
  } catch (err) {
    console.error('[briefing]', err.message);
    return res.json({ data: [] });
  }
});

router.post('/briefing/generate', requireAnyRole('Super Admin', 'Manager Finance'), async (req, res, next) => {
  try {
    const today = todayIn();
    const summary = await composeBriefing(prisma, { today });
    try {
      await saveBriefing(prisma, summary);
    } catch (err) {
      console.error('[briefing] save', err.message);
    }
    return res.json({ data: { date: today, summary } });
  } catch (err) { next(err); }
});

router.get('/alerts', async (req, res, next) => {
  try {
    const data = await collectLiveAlerts(prisma, { role: req.user.role });
    return res.json({ data });
  } catch (err) {
    console.error('[alerts]', err.message);
    return res.json({ data: [] });
  }
});

router.get('/alert-rules', requireAnyRole('Super Admin'), async (req, res, next) => {
  try {
    const stored = await prisma.alertRule.findMany();
    return res.json({ data: resolveRules(stored) });
  } catch (err) { next(err); }
});

router.put('/alert-rules', requireAnyRole('Super Admin'), async (req, res, next) => {
  try {
    const parsed = validateRuleInput(req.body || {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    for (const rule of parsed.rules) {
      await prisma.alertRule.upsert({
        where: { kind: rule.kind },
        create: rule,
        update: { threshold: rule.threshold, enabled: rule.enabled },
      });
    }
    return res.json({ data: parsed.rules });
  } catch (err) { next(err); }
});

router.get('/api-keys', requireAnyRole('Super Admin'), async (req, res, next) => {
  try {
    const rows = await prisma.agentApiKey.findMany({ orderBy: { createdAt: 'desc' } });
    return res.json({ data: rows.map(presentApiKey) });
  } catch (err) { next(err); }
});

router.post('/api-keys', requireAnyRole('Super Admin'), async (req, res, next) => {
  try {
    const name = cleanKeyName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Name the key (at least 2 characters).' });
    const generated = generateApiKey();
    const row = await prisma.agentApiKey.create({
      data: {
        name,
        keyHash: generated.keyHash,
        keyPrefix: generated.keyPrefix,
        role: API_KEY_ROLE,
        createdById: req.user.id,
      },
    });
    return res.status(201).json({ data: { ...presentApiKey(row), secret: generated.secret } });
  } catch (err) { next(err); }
});

router.post('/api-keys/:id/revoke', requireAnyRole('Super Admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid key id' });
    const row = await prisma.agentApiKey.findUnique({ where: { id } });
    if (!row) return res.status(404).json({ error: 'Key not found' });
    const updated = await prisma.agentApiKey.update({
      where: { id },
      data: { revokedAt: row.revokedAt || new Date() },
    });
    return res.json({ data: presentApiKey(updated) });
  } catch (err) { next(err); }
});

export default router;
