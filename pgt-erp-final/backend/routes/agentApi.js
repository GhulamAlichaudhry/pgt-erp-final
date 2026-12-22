import { Router } from 'express';
import { prisma } from '../server.js';
import { todayIn } from '../lib/agent/dates.js';
import { executeTool, publicSpecs } from '../lib/agent/tools.js';
import { resolveApiKey } from '../lib/agent/keys.js';
import { limitFromEnv, rateLimitHit } from '../lib/agent/rateLimit.js';
import { logAgentQuery } from '../lib/agent/log.js';
import { collectLiveAlerts } from '../lib/agent/live.js';
import { runWithTenant } from '../lib/tenant.js';

const router = Router();

async function authenticateApiKey(req, res, next) {
  const header = req.headers.authorization || '';
  const token = req.headers['x-api-key'] || (header.startsWith('Bearer ') ? header.slice(7).trim() : '');
  if (!String(token).startsWith('pgt_')) {
    return res.status(401).json({ error: 'API key required' });
  }
  try {
    const key = await resolveApiKey(prisma, token);
    if (!key) return res.status(401).json({ error: 'API key is invalid or revoked' });
    const limit = limitFromEnv(process.env, 'AGENT_API_RATE_LIMIT_PER_HOUR', 120);
    const hit = rateLimitHit(`apikey:${key.id}`, { limit, windowMs: 60 * 60 * 1000 });
    if (!hit.ok) return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: hit.retryAfterMs });
    prisma.agentApiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    req.agentKey = key;
    // A key can only see data belonging to its own tenant.
    return runWithTenant(key.tenantId, () => next());
  } catch (err) {
    return next(err);
  }
}

router.use(authenticateApiKey);

router.get('/tools', (req, res) => {
  return res.json({ role: req.agentKey.role, data: publicSpecs(req.agentKey.role) });
});

router.post('/tools/:name', async (req, res, next) => {
  try {
    const today = todayIn();
    const result = await executeTool(req.params.name, req.body || {}, {
      role: req.agentKey.role,
      prisma,
      today,
    });
    await logAgentQuery(prisma, {
      apiKeyId: req.agentKey.id,
      source: 'api',
      question: `tool:${req.params.name}`,
      tools: [req.params.name],
      answerSummary: result.summary || result.message || result.error || '',
      denied: result.error === 'forbidden' || result.error === 'unknown_tool',
      ip: req.ip,
    });
    if (result.error === 'forbidden') return res.status(403).json({ error: result.message });
    if (result.error === 'unknown_tool') return res.status(404).json({ error: result.message });
    if (result.error === 'bad_args') return res.status(400).json({ error: result.message });
    return res.json({ data: result });
  } catch (err) { return next(err); }
});

router.get('/briefing', async (req, res, next) => {
  try {
    const row = await prisma.ownerBriefing.findFirst({ orderBy: { briefDate: 'desc' } });
    let summary = null;
    if (row) {
      try { summary = JSON.parse(row.summary); } catch { summary = null; }
    }
    await logAgentQuery(prisma, {
      apiKeyId: req.agentKey.id,
      source: 'api',
      question: 'briefing:latest',
      tools: ['briefing'],
      answerSummary: row ? `Briefing ${row.briefDate}` : 'No briefing stored',
      denied: false,
      ip: req.ip,
    });
    return res.json({ data: row ? { date: row.briefDate, summary } : null });
  } catch (err) { return next(err); }
});

router.get('/alerts', async (req, res, next) => {
  try {
    const data = await collectLiveAlerts(prisma, { role: req.agentKey.role });
    return res.json({ data });
  } catch (err) { return next(err); }
});

export default router;
