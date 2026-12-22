import { karachiParts } from './dates.js';
import { loadBriefingSnapshot } from './data.js';
import { buildBriefing } from './briefing.js';
import { resolveRules } from './alerts.js';
import { sendBriefingEmail, briefingRecipients } from './mail.js';
import { runAsSystem } from '../tenant.js';

export function briefingConfig(env = process.env) {
  const enabled = ['1', 'true', 'yes', 'on'].includes(String(env.BRIEFING_ENABLED || '').trim().toLowerCase());
  const hourNum = Number(env.BRIEFING_HOUR ?? 7);
  const hour = Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23 ? hourNum : 7;
  return {
    enabled,
    hour,
    timeZone: env.BRIEFING_TIMEZONE || 'Asia/Karachi',
    recipients: briefingRecipients(env),
  };
}

/** Due once the configured hour has been reached and today's row is not stored yet. */
export function briefingDue({ now = new Date(), hour = 7, timeZone = 'Asia/Karachi', lastBriefDate }) {
  const parts = karachiParts(now, timeZone);
  if (parts.hour < hour) return { due: false, date: parts.date, hour: parts.hour };
  if (lastBriefDate === parts.date) return { due: false, date: parts.date, hour: parts.hour };
  return { due: true, date: parts.date, hour: parts.hour };
}

async function loadRules(prisma, env) {
  try {
    const stored = await prisma.alertRule.findMany();
    return resolveRules(stored, env);
  } catch (err) {
    console.error('[briefing rules]', err.message);
    return resolveRules([], env);
  }
}

export async function composeBriefing(prisma, { today, env = process.env } = {}) {
  const snapshot = await loadBriefingSnapshot(prisma, today);
  snapshot.rules = await loadRules(prisma, env);
  return buildBriefing(snapshot, { today });
}

export async function saveBriefing(prisma, summary, { emailedTo } = {}) {
  const data = { summary: JSON.stringify(summary), emailedTo: emailedTo || null };
  return prisma.ownerBriefing.upsert({
    where: { briefDate: summary.date },
    create: { briefDate: summary.date, ...data },
    update: data,
  });
}

export async function runScheduledBriefing(prisma, env = process.env, now = new Date()) {
  const cfg = briefingConfig(env);
  if (!cfg.enabled) return { skipped: true, reason: 'disabled' };
  let existing = null;
  try {
    const parts = karachiParts(now, cfg.timeZone);
    const row = await prisma.ownerBriefing.findUnique({ where: { briefDate: parts.date } });
    existing = row?.briefDate || null;
  } catch (err) {
    console.error('[briefing]', err.message);
    return { skipped: true, reason: 'storage' };
  }
  const decision = briefingDue({ now, hour: cfg.hour, timeZone: cfg.timeZone, lastBriefDate: existing });
  if (!decision.due) return { skipped: true, reason: 'not_due', date: decision.date };
  const summary = await composeBriefing(prisma, { today: decision.date, env });
  await saveBriefing(prisma, summary);
  let email = { sent: false, reason: 'no_recipients' };
  if (cfg.recipients.length) {
    email = await sendBriefingEmail({ env, summary, recipients: cfg.recipients });
    if (email.sent) {
      try {
        await prisma.ownerBriefing.update({
          where: { briefDate: summary.date },
          data: { emailedTo: cfg.recipients.join(',') },
        });
      } catch (err) {
        console.error('[briefing email stamp]', err.message);
      }
    }
  }
  return { skipped: false, summary, email };
}

export function startBriefingJob(prisma, env = process.env) {
  const cfg = briefingConfig(env);
  if (!cfg.enabled) {
    console.log('[briefing] disabled (set BRIEFING_ENABLED=true for the morning summary)');
    return null;
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      // Background jobs have no HTTP tenant context; they operate system-wide.
      const result = await runAsSystem(() => runScheduledBriefing(prisma, env));
      if (result.summary) console.log('[briefing] stored', result.summary.date);
    } catch (err) {
      console.error('[briefing]', err.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, 60 * 1000);
  if (typeof timer.unref === 'function') timer.unref();
  setTimeout(tick, 5000);
  return timer;
}
