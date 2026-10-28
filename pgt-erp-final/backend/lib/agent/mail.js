import { formatBriefingText } from './briefing.js';

export function smtpConfig(env = process.env) {
  const host = String(env.SMTP_HOST || '').trim();
  const user = String(env.SMTP_USER || '').trim();
  const pass = String(env.SMTP_PASS || '');
  const from = String(env.SMTP_FROM || user || '').trim();
  const port = Number(env.SMTP_PORT || 587);
  const secure = String(env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  return {
    configured: Boolean(host && from && user && pass),
    host,
    port,
    user,
    pass,
    from,
    secure,
  };
}

export function briefingRecipients(env = process.env) {
  return String(env.BRIEFING_RECIPIENTS || '')
    .split(',')
    .map(item => item.trim())
    .filter(item => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))
    .slice(0, 10);
}

export async function sendBriefingEmail({ env = process.env, summary, recipients, transport }) {
  const cfg = smtpConfig(env);
  const to = recipients || briefingRecipients(env);
  if (!cfg.configured) return { sent: false, reason: 'smtp_not_configured' };
  if (!to.length) return { sent: false, reason: 'no_recipients' };
  const text = formatBriefingText(summary);
  try {
    let tx = transport;
    if (!tx) {
      const nodemailer = await import('nodemailer');
      tx = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
      });
    }
    await tx.sendMail({
      from: cfg.from,
      to: to.join(', '),
      subject: `PGT briefing ${summary.date}`,
      text,
    });
    return { sent: true, count: to.length };
  } catch (err) {
    console.error('[briefing email]', err.message);
    return { sent: false, reason: 'send_failed' };
  }
}
