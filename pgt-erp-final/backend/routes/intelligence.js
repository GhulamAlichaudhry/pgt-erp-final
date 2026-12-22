import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, financialReportsOnly } from '../middleware/auth.js';
import { todayIn } from '../lib/agent/dates.js';
import { buildIntelligence, askIntelligence } from '../lib/intelligence/service.js';

const router = Router();
router.use(authenticate);

const cleanDay = value => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);
const cleanQuestion = value => String(value || '').trim().slice(0, 500);

/** Combined intelligence snapshot for the dashboard and Intelligence page. */
router.get('/summary', financialReportsOnly, async (req, res, next) => {
  try {
    const intel = await buildIntelligence(prisma, { today: cleanDay(req.query.date) || todayIn() });
    return res.json({
      data: {
        asOf: intel.asOf,
        forecast: intel.forecast,
        cash: intel.cash,
        anomalies: intel.anomalies,
        summary: intel.summary,
        fbr: intel.fbr,
        topReceivables: intel.agedClients.slice(0, 5),
        topPayables: intel.agedVendors.slice(0, 5),
        truncated: intel.truncated,
      },
    });
  } catch (err) { next(err); }
});

router.get('/forecast', financialReportsOnly, async (req, res, next) => {
  try {
    const intel = await buildIntelligence(prisma, { today: cleanDay(req.query.date) || todayIn() });
    return res.json({ data: intel.forecast });
  } catch (err) { next(err); }
});

router.get('/anomalies', async (req, res, next) => {
  try {
    const intel = await buildIntelligence(prisma, { today: cleanDay(req.query.date) || todayIn() });
    return res.json({ data: intel.anomalies, summary: intel.summary });
  } catch (err) { next(err); }
});

/** Natural-language analytics — deterministic, no external AI key required. */
router.post('/ask', async (req, res, next) => {
  const question = cleanQuestion(req.body?.question);
  if (!question) return res.status(400).json({ error: 'Question is required' });
  try {
    const today = cleanDay(req.body?.date) || todayIn();
    const intel = await buildIntelligence(prisma, { today });
    const result = askIntelligence(intel, { question, role: req.user.role, today });
    return res.json({ data: result });
  } catch (err) { next(err); }
});

/** Capability list for the UI — no data load. */
router.get('/capabilities', (_req, res) => {
  return res.json({
    data: {
      mode: 'deterministic',
      engine: 'PGT Intelligence',
      examples: [
        'What is our cash position today?',
        'Show the 30-day cash forecast',
        'Which clients owe the most?',
        'Show profit and loss this month',
        'How many trips this month?',
        'Which trips have low margin?',
        'Show current anomalies',
        'What is the FBR submission status?',
      ],
    },
  });
});

export default router;
