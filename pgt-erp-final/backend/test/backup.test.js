import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import '../server.js';
import { BACKUP_FORMAT, TABLES, emailBackup, expiredDays, packBackup, unpackBackup } from '../lib/backup.js';
import { parsePayment } from '../lib/recordPayment.js';

test('every table is backed up, except the ones left out on purpose', () => {
  let schema;
  try { schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8'); } catch { return; }
  const models = [...schema.matchAll(/^model (\w+)/gm)].map(m => m[1][0].toLowerCase() + m[1].slice(1));
  const leftOut = ['backup', 'agentApiKey', 'tripDocument'];
  assert.deepEqual(models.filter(m => !TABLES.includes(m)).sort(), leftOut.sort());
});

test('a backup file survives a round trip and a damaged one is refused', () => {
  const tables = Object.fromEntries(TABLES.map(t => [t, []]));
  tables.trip = [{ id: 1 }];
  const counts = Object.fromEntries(TABLES.map(t => [t, tables[t].length]));
  const good = { format: BACKUP_FORMAT, counts, tables };
  assert.deepEqual(unpackBackup(packBackup(good)), good);
  assert.throws(() => unpackBackup(packBackup({ ...good, counts: { ...counts, trip: 2 } })), /damaged/);
  assert.throws(() => unpackBackup(Buffer.from('{"trips":[]}')), /not a PGT/);
});

test('14 days and the last copy of 6 months are kept', () => {
  const days = Array.from({ length: 300 }, (_, i) => new Date(Date.UTC(2026, 11, 23 - i)).toISOString().slice(0, 10));
  const gone = new Set(expiredDays(days));
  const kept = days.filter(d => !gone.has(d));
  assert.equal(kept.length, 19);
  assert.ok(['2026-12-23', '2026-12-10', '2026-11-30', '2026-07-31'].every(d => kept.includes(d)));
  assert.ok(gone.has('2026-12-09') && gone.has('2026-06-30'));
});

test('the backup is emailed only when mail and an address are set', async () => {
  const backup = { day: '2026-12-23', kind: 'daily', data: Buffer.from('x'), counts: { trip: 1, client: 1, payment: 1, expense: 1 } };
  assert.equal((await emailBackup(backup, { env: {} })).reason, 'no_recipients');
  const mails = [];
  const env = { SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_FROM: 'a@example.com', BACKUP_RECIPIENTS: 'b@example.com' };
  assert.equal((await emailBackup(backup, { env, transport: { sendMail: async m => mails.push(m) } })).sent, true);
  assert.equal(mails[0].attachments[0].filename, 'PGT_ERP_Backup_2026-12-23.json.gz');
});

test('a payment needs an amount, a date and one party', () => {
  const ok = { partyType: 'client', clientId: 3, vendorId: 9, amount: '500', date: '2026-12-23' };
  assert.equal(parsePayment(ok).vendorId, null);
  for (const bad of [{ amount: 0 }, { amount: -5 }, { date: '' }, { clientId: null }, { partyType: 'x' }]) assert.throws(() => parsePayment({ ...ok, ...bad }));
});
