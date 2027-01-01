import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, financialReportsOnly, requireAnyRole } from '../middleware/auth.js';
import { aiConfig, completeChat } from '../lib/agent/llm.js';
import { runAgentChat } from '../lib/agent/chat.js';
import { cleanDate, todayIn } from '../lib/agent/dates.js';
import { normalize, PRESETS, presetRange } from '../lib/agent/intent.js';
import { resolveVoiceIntent, answerLanguage } from '../lib/agent/voiceIntent.js';
import { answerIntent } from '../lib/agent/voiceAnswer.js';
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

function quickAnswer(report, { lang, preset, intent }) {
  return { answer: intent ? answerIntent(report, { lang, preset, intent }) : sentence(report, { lang, preset }), report: report.ok ? { ...report, preset, period: periodLabel({ preset, from: report.from, to: report.to }, lang) } : null, lang, denied: report.error === 'forbidden' };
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
  if (!/[a-z]{3}/.test(q)) return {name:null};
  const [clients, vendors] = await Promise.all([
    prisma.client.findMany({ where: { isActive: true }, select: { name: true } }),
    prisma.vendor.findMany({ where: { isActive: true }, select: { name: true } }),
  ]);
  const short = name => normalize(name.split(',')[0]);
  const hits = [...clients, ...vendors].map(p => p.name).filter(name => short(name).length >= 4 && q.includes(` ${short(name)} `));
  const exact = [...new Set(hits)].filter(name => !hits.some(other => other !== name && short(other).length > short(name).length && short(other).includes(short(name))));
  if(exact.length>1) return {name:null,names:exact.slice(0,8)};
  return {name:exact[0]||null};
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
  const b=req.body||{};
  const lang=answerLanguage(message,b.lang);
  const from=cleanDate(b.from),to=cleanDate(b.to)||today;
  const selected=from && from<=to ? {preset:'custom',from,to} : presetRange(PRESETS.includes(b.preset)?b.preset:'today',today);
  const intent=resolveVoiceIntent(message,{today,fallback:selected,history:b.history});
  const ur=lang==='ur';
  const plain=answer=>({answer,report:null,lang,denied:false});
  const unclear=()=>{
    if(intent.clarification==='readOnly')return plain(ur?'میں صرف معلومات دکھا سکتا ہوں۔ ادائیگی یا ریکارڈ میں تبدیلی کے لیے متعلقہ صفحہ کھولیں۔':'Ask PGT is read-only. Open the relevant ERP page to make a payment or change a record.');
    if(intent.clarification==='date')return plain(ur?'تاریخ واضح نہیں ہے۔ آغاز اور اختتام کی درست تاریخ بتائیں۔':'I could not understand the date range. Please say or type the start and end dates.');
    return plain(ur?'اس سوال کا درست جواب دینے کے لیے مزید تفصیل چاہیے۔ موضوع، نام اور تاریخ واضح کریں۔':'I could not verify that specific answer. Please ask one question at a time, with the report, account name if relevant, and date range.');
  };
  const quickHit=rateLimitHit(`quick:${req.user.id}`,{limit:QUICK_LIMIT,windowMs:60*60*1000});
  if(!quickHit.ok)return res.status(429).json({error:'Too many requests. Try again in a few minutes.'});
  let party={name:null};
  try {
    if(!intent.clarification && roleSatisfies(req.user.role,'financial')){
      party=await namedParty(message);
      if(!party.name&&!party.names&&intent.followUp&&Array.isArray(b.history)){
        const previous=b.history.filter(h=>h?.role==='user'&&typeof h.content==='string').at(-1);
        if(previous)party=await namedParty(previous.content.slice(0,2000));
      }
    }
    const tripCountQuestion = intent.topic==='trips' && !intent.tripStatus && (!intent.focus || intent.focus==='trips');
    const lastPaymentQuestion=/last payment|last receipt|آخری ادائیگی/.test(normalize(message));
    const namedPeriod=party.name && !lastPaymentQuestion && (['paid','received'].includes(intent.topic)||tripCountQuestion);
    const namedCurrent=party.name && (!intent.topic || ['receivables','payables','cash'].includes(intent.topic)&&!intent.explicitPeriod || lastPaymentQuestion);
    const supportedNamed=!!(namedPeriod||namedCurrent);
    const missingNamed = !party.name && ['receivables','payables','paid','received'].includes(intent.topic) && /(?:^| )(?:does|did) (?!we |our |the company |pgt )[^ ]+(?: [^ ]+){0,8} (?:owe|owes|pay|payment)(?: |$)/.test(normalize(message));
    const useModel=cfg.enabled && !missingNamed && !intent.clarification && !party.names && !supportedNamed && (!intent.topic||intent.complex||!!party.name);
    if(!useModel){
      let result,tool=null;
      if(intent.clarification)result=unclear();
      else if(party.names)result=plain(ur?`کئی نام ملے: ${party.names.join('، ')}۔ پورا نام بتائیں۔`:`Several accounts match: ${party.names.join('; ')}. Please say the full name.`);
      else if(supportedNamed){
        const r=await partyReport(prisma,{name:party.name,role:req.user.role,today,...(namedPeriod?{range:intent}:{})});
        const focus=namedPeriod?(intent.topic==='trips'?'trips':r.page==='clients'?'received':'vendorPaid'):/last payment|last receipt|آخری ادائیگی/.test(normalize(message))?'lastPayment':intent.topic==='trips'?'trips':r.page==='clients'?'partyOwes':'partyOwed';
        result=focus==='lastPayment'&&r.ok&&!r.cards.some(c=>c.id==='lastPayment')?plain(ur?'اس کھاتے کی کوئی ادائیگی درج نہیں ہے۔':'No payment is recorded for that account.'):quickAnswer(r,{lang,preset:intent.preset,intent:{focus}});
        tool='party';
      } else if(party.name)result=unclear();
      else if(missingNamed)result=plain(ur?'کلائنٹ یا وینڈر کا پورا نام بتائیں۔':'I could not match that account. Please say or type the full client or vendor name.');
      else if(intent.topic && !intent.complex){
        const r=await quickReport(prisma,{...intent,role:req.user.role,today});
        result=quickAnswer(r,{lang,preset:intent.preset,intent});
        tool=`quick:${intent.topic}`;
      } else result=intent.topic?unclear():plain(HELP[lang]);
      await logAgentQuery(prisma,{userId:req.user.id,source:'chat',question:message,tools:tool?[tool]:[],answerSummary:result.answer,denied:result.denied,ip:req.ip});
      return res.json({data:result});
    }
  } catch(err){return next(err);}
  const limit = limitFromEnv(process.env, 'AI_RATE_LIMIT_PER_HOUR', 30);
  const hit = rateLimitHit(`user:${req.user.id}`, { limit, windowMs: 60 * 60 * 1000 });
  if (!hit.ok) {
    return res.status(429).json({ error: 'Ask PGT rate limit reached. Try again later.', retryAfterMs: hit.retryAfterMs });
  }
  try {
    const result = await runAgentChat({
      question: message,
      history: req.body?.history,
      context: { from:intent.from,to:intent.to,lang,explicitPeriod:intent.explicitPeriod },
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
