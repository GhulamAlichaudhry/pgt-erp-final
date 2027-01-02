/**
 * Daily backup of every business table, kept in the database and downloadable from Settings.
 *
 * It protects against mistakes (a wrong delete or edit). It does not replace Railway's own
 * database backup, because these copies live in the same database. When SMTP and
 * BACKUP_RECIPIENTS are set, each daily copy is also emailed, which gives a copy elsewhere.
 *
 * Left out on purpose: sign-in passwords, external API keys and photo files.
 */
import { gzipSync, gunzipSync } from 'zlib';
import { karachiParts } from './agent/dates.js';
import { smtpConfig } from './agent/mail.js';

export const BACKUP_FORMAT = 'pgt-erp-backup-1';
/** Parents before children, so a restore can insert in this order. */
export const TABLES = [
  'user', 'serviceCode', 'sellerProfile', 'customOption', 'invoiceCounter', 'alertRule',
  'client', 'vendor', 'fleet', 'staff', 'asset', 'assetEvent', 'vehicleLoan', 'trip', 'deletedTrip', 'payment', 'expense', 'adminFundEntry', 'vendorFundEntry', 'assetInstallment', 'ledgerEntry',
  'payrollRun', 'payrollLine', 'staffAdvance', 'taxInvoice', 'reminderLog',
  'ownerBriefing', 'auditLog', 'agentQueryLog',
];
const HIDDEN = { user: ['passwordHash'] };
const KEEP_DAYS = 14;
const KEEP_MONTHS = 6;
const MAX_EMAIL_BYTES = 15 * 1024 * 1024;

export async function collectBackup(prisma, now = new Date()) {
  // One snapshot, so a trip and its payment can never be split across two moments.
  const rows = await prisma.$transaction(TABLES.map(t => prisma[t].findMany()), { isolationLevel: 'RepeatableRead' });
  const tables = {};
  const counts = {};
  TABLES.forEach((t, i) => {
    tables[t] = rows[i].map(row => {
      const copy = { ...row };
      for (const field of HIDDEN[t] || []) delete copy[field];
      return copy;
    });
    counts[t] = rows[i].length;
  });
  return { format: BACKUP_FORMAT, createdAt: now.toISOString(), counts, tables };
}

export const packBackup = backup => gzipSync(Buffer.from(JSON.stringify(backup)));

export function unpackBackup(buffer) {
  const text = (buffer[0] === 0x1f && buffer[1] === 0x8b ? gunzipSync(buffer) : buffer).toString('utf8');
  const backup = JSON.parse(text);
  if (backup?.format !== BACKUP_FORMAT || !backup.tables) throw new Error('This is not a PGT ERP server backup file');
  for (const t of TABLES) {
    if ((backup.tables[t] || []).length !== (backup.counts?.[t] || 0)) throw new Error(`The backup file is damaged: ${t} is incomplete`);
  }
  return backup;
}

/** Days to delete: keep the newest 14, and the last copy of each of the 6 newest months. */
export function expiredDays(days) {
  const sorted = [...new Set(days)].sort().reverse();
  const keep = new Set(sorted.slice(0, KEEP_DAYS));
  const months = new Map();
  for (const d of sorted) if (!months.has(d.slice(0, 7))) months.set(d.slice(0, 7), d);
  [...months.values()].slice(0, KEEP_MONTHS).forEach(d => keep.add(d));
  return sorted.filter(d => !keep.has(d));
}

const recordTotal = counts => ['client', 'vendor', 'trip', 'payment', 'expense', 'staff'].reduce((s, t) => s + (counts?.[t] || 0), 0);

/** Saves today's copy. Asking again on the same day adds a fresher copy beside it. */
export async function createBackup(prisma, { kind = 'daily', now = new Date() } = {}) {
  const day = karachiParts(now).date;
  const backup = await collectBackup(prisma, now);
  const data = packBackup(backup);
  const slot = kind === 'daily' ? day : `${day}-manual`;
  const values = { day, kind, size: data.length, counts: JSON.stringify(backup.counts), data, createdAt: now };
  const previous = await prisma.backup.findFirst({ orderBy: { createdAt: 'desc' }, select: { counts: true } });
  const saved = await prisma.backup.upsert({
    where: { slot }, create: { slot, ...values }, update: values, select: { id: true, day: true, kind: true, size: true, createdAt: true },
  });
  // If records have suddenly vanished, keep every older copy: one of them is needed.
  const before = previous ? recordTotal(JSON.parse(previous.counts)) : 0;
  const shrunk = before > 0 && recordTotal(backup.counts) < before / 2;
  if (shrunk) console.error('[backup] far fewer records than in the last copy; older copies were kept');
  else {
    const days = (await prisma.backup.findMany({ select: { day: true } })).map(r => r.day);
    const old = expiredDays(days);
    if (old.length) await prisma.backup.deleteMany({ where: { day: { in: old } } });
  }
  return { ...saved, counts: backup.counts, data, shrunk };
}

export const backupFilename = row => `PGT_ERP_Backup_${row.day}${row.kind === 'manual' ? '_manual' : ''}.json.gz`;

export function backupRecipients(env = process.env) {
  return String(env.BACKUP_RECIPIENTS || '').split(',').map(s => s.trim()).filter(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)).slice(0, 5);
}

export async function emailBackup(backup, { env = process.env, transport } = {}) {
  const cfg = smtpConfig(env);
  const to = backupRecipients(env);
  if (!to.length) return { sent: false, reason: 'no_recipients' };
  if (!cfg.configured) return { sent: false, reason: 'smtp_not_configured' };
  if (backup.data.length > MAX_EMAIL_BYTES) return { sent: false, reason: 'too_large' };
  let tx = transport;
  if (!tx) {
    const nodemailer = await import('nodemailer');
    tx = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: { user: cfg.user, pass: cfg.pass } });
  }
  await tx.sendMail({
    from: cfg.from, to: to.join(', '), subject: `PGT ERP backup ${backup.day}`,
    text: `Backup of ${backup.day}. Trips ${backup.counts.trip}, clients ${backup.counts.client}, payments ${backup.counts.payment}, expenses ${backup.counts.expense}.\nKeep this file private. It holds all business records.`,
    attachments: [{ filename: backupFilename(backup), content: backup.data }],
  });
  return { sent: true };
}

/** One copy a day, from 2 am Karachi time. If the server was off then, it is made as soon as it is back. */
export async function runDailyBackup(prisma, { now = new Date(), env = process.env, transport } = {}) {
  const parts = karachiParts(now);
  if (parts.hour < 2) return { skipped: true };
  if (await prisma.backup.findUnique({ where: { slot: parts.date }, select: { id: true } })) return { skipped: true };
  const backup = await createBackup(prisma, { now });
  let email = { sent: false };
  try { email = await emailBackup(backup, { env, transport }); } catch (err) { console.error('[backup email]', err.message); }
  return { skipped: false, day: backup.day, size: backup.size, email };
}

export function startBackupJob(prisma) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runDailyBackup(prisma);
      if (!r.skipped) console.log('[backup] saved', r.day, `${Math.round(r.size / 1024)} KB`, r.email.sent ? 'and emailed' : '');
    } catch (err) {
      console.error('[backup]', err.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, 10 * 60 * 1000);
  timer.unref?.();
  setTimeout(tick, 20 * 1000).unref?.();
  return timer;
}

/** Fills an EMPTY database from a backup. Refuses if there is any business record. */
export async function restoreBackup(prisma, backup, { passwordHash }) {
  for (const t of ['client', 'vendor', 'trip', 'payment', 'expense', 'staff', 'fleet', 'asset', 'adminFundEntry', 'vendorFundEntry']) {
    if (await prisma[t].count()) throw new Error(`Restore needs an empty database, but ${t} already has records. Nothing was changed.`);
  }
  const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  const revive = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' && /(At|Date)$/.test(k) && iso.test(v) ? new Date(v) : v]));
  await prisma.$transaction(async tx => {
    for (const t of [...TABLES].reverse()) await tx[t].deleteMany({}); // starter rows of a new database
    for (const t of TABLES) {
      // A copy made before a table existed has no rows for it.
      const rows = (backup.tables[t] || []).map(revive).map(r => (t === 'user' ? { ...r, passwordHash } : r));
      for (let i = 0; i < rows.length; i += 500) await tx[t].createMany({ data: rows.slice(i, i + 500) });
    }
    // Move every id counter past the restored rows.
    await tx.$executeRawUnsafe(`DO $$ DECLARE r record; BEGIN
      FOR r IN SELECT c.table_name AS tbl, c.column_name AS col, pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) AS seq
        FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.column_default LIKE 'nextval%' LOOP
        EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 0) + 1, false)', r.seq, r.col, r.tbl);
      END LOOP; END $$`);
  }, { timeout: 120000 });
  return backup.counts;
}
