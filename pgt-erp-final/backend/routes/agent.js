import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, financialReportsOnly, requireAnyRole } from '../middleware/auth.js';
import { aiConfig, completeChat } from '../lib/agent/llm.js';
import { runAgentChat } from '../lib/agent/chat.js';
import { cleanDate, todayIn } from '../lib/agent/dates.js';
import { isRomanUrdu, normalize, parseIntent, PRESETS, presetRange } from '../lib/agent/intent.js';
import { roleSatisfies } from '../lib/agent/permissions.js';
import { allowedTopics, partyReport, periodLabel, quickReport, sentence, TOPICS } from '../lib/agent/quick.js';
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
  // One-tap reports need no AI key, so Ask PGT is always available. `ai` covers free-form questions.
  return res.json({ enabled: true, ai: cfg.enabled, model: cfg.enabled ? cfg.model : null, topics: allowedTopics(req.user.role) });
});

const QUICK_LIMIT = 600;
const pickLang = value => (value === 'ur' ? 'ur' : 'en');

function quickAnswer(report, { lang, preset }) {
  return { answer: sentence(report, { lang, preset }), report: report.ok ? { ...report, preset, period: periodLabel({ preset, from: report.from, to: report.to }, lang) } : null, lang, denied: report.error === 'forbidden' };
}

// One tap: a report for a period. Read-only, no AI model involved.
router.post('/quick', async (req, res, next) => {
  try {
    const hit = rateLimitHit(`quick:${req.user.id}`, { limit: QUICK_LIMIT, windowMs: 60 * 60 * 1000 });
    if (!hit.ok) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const b = req.body || {};
    const today = todayIn();
    const topic = String(b.topic || 'overview');
    if (!Object.hasOwn(TOPICS, topic)) return res.status(400).json({ error: 'Unknown report' });
    let range;
    if (b.from || b.to) {
      const from = cleanDate(b.from); const to = cleanDate(b.to) || today;
      if (!from || from > to) return res.status(400).json({ error: 'Choose a start date that is before the end date' });
      range = { preset: 'custom', from, to };
    } else {
      range = presetRange(PRESETS.includes(b.preset) ? b.preset : 'today', today);
    }
    const lang = pickLang(b.lang);
    const report = await quickReport(prisma, { topic, ...range, role: req.user.role, today });
    if (report.error === 'forbidden') return res.status(403).json({ error: sentence(report, { lang }) });
    return res.json({ data: quickAnswer(report, { lang, preset: range.preset }) });
  } catch (err) { return next(err); }
});

/** A client or vendor whose name is written in the question. */
async function namedParty(question) {
  const q = ` ${normalize(question)} `;
  if (!/[a-z]{3}/.test(q)) return null;
  const [clients, vendors] = await Promise.all([
    prisma.client.findMany({ where: { isActive: true }, select: { name: true } }),
    prisma.vendor.findMany({ where: { isActive: true }, select: { name: true } }),
  ]);
  const short = name => normalize(name.split(',')[0]);
  return [...clients, ...vendors].map(p => p.name)
    .filter(name => short(name).length >= 4 && q.includes(` ${short(name)} `))
    .sort((a, b) => b.length - a.length)[0] || null;
}

const HELP = {
  en: 'I did not understand that. Ask about trips, expenses, money received, money paid, profit, receivables, payables, assets or staff, with a period such as today, 7 days or this month.',
  ur: 'میں یہ سوال نہیں سمجھ سکا۔ ٹرپس، خرچ، وصولی، ادائیگی، منافع، بقایا، گاڑیوں یا عملے کے بارے میں پوچھیں، اور ساتھ مدت بتائیں، جیسے آج، سات دن یا اس مہینے۔',
};

router.post('/chat', async (req, res, next) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Message is required' });
  if (message.length > 2000) return res.status(400).json({ error: 'Message is too long' });
  const cfg = aiConfig();
  const today = todayIn();
  const intent = parseIntent(message, { today, fallback: presetRange(PRESETS.includes(req.body?.preset) ? req.body.preset : 'today', today) });
  // Answer in the language of the question. Roman Urdu follows the language chosen on screen.
  const lang = intent.lang || (isRomanUrdu(message) ? pickLang(req.body?.lang) : 'en');
  const useModel = cfg.enabled && (!intent.topic || intent.complex);
  if (!useModel) {
    try {
      const hit = rateLimitHit(`quick:${req.user.id}`, { limit: QUICK_LIMIT, windowMs: 60 * 60 * 1000 });
      if (!hit.ok) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
      const name = roleSatisfies(req.user.role, 'financial') ? await namedParty(message) : null;
      let result;
      if (name) result = quickAnswer(await partyReport(prisma, { name, role: req.user.role, today }), { lang });
      else if (intent.topic) result = quickAnswer(await quickReport(prisma, { ...intent, role: req.user.role, today }), { lang, preset: intent.preset });
      else result = { answer: HELP[lang], report: null, lang, denied: false };
      await logAgentQuery(prisma, {
        userId: req.user.id, source: 'chat', question: message, tools: name ? ['party'] : intent.topic ? [`quick:${intent.topic}`] : [],
        answerSummary: result.answer, denied: result.denied, ip: req.ip,
      });
      return res.json({ data: result });
    } catch (err) { return next(err); }
  }
  const limit = limitFromEnv(process.env, 'AI_RATE_LIMIT_PER_HOUR', 30);
  const hit = rateLimitHit(`user:${req.user.id}`, { limit, windowMs: 60 * 60 * 1000 });
  if (!hit.ok) {
    return res.status(429).json({ error: 'Ask PGT rate limit reached. Try again later.', retryAfterMs: hit.retryAfterMs });
  }
  try {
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
    return res.json({ data: { ...result, lang } });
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
