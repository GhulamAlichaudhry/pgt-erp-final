// Data checks shared by the browser and the server: near-duplicate names,
// very small amounts, and which client trips are fully paid (oldest first).
import { BILLED_STATUSES, tripClientBilled } from './balances.js';

/** Payments and Cash Flow entries below this need a second "yes, this is right". */
export const SMALL_AMOUNT = 100;
export const isSmallAmount = n => Number(n) > 0 && Number(n) < SMALL_AMOUNT;

// Words that do not tell two parties apart: titles and company endings.
const FILLER = new Set(['mr', 'mrs', 'ms', 'miss', 'm', 's', 'messrs', 'pvt', 'private', 'ltd', 'limited', 'co', 'company', 'and', 'the']);

/** "M/S. Faiz Traders (Pvt) Ltd" and "faiz  traders" both give "faiztraders". */
export function nameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .split(' ')
    .filter(w => w && !FILLER.has(w))
    .join('');
}

/** Edit distance, stopping early once it is over max. */
function within(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** True when two different names most likely mean the same party. */
export function looksAlike(a, b) {
  if (String(a).trim() === String(b).trim()) return false;
  const ka = nameKey(a), kb = nameKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  // One letter off (Trader / Traders, Aslam / Aslum) on names long enough to be safe.
  return Math.min(ka.length, kb.length) >= 6 && within(ka, kb, 1);
}

/** The existing names that look like `name` (never the exact same name). */
export function similarNames(name, existing = []) {
  return (existing || []).filter(n => looksAlike(name, n));
}

/** Groups of active parties whose names look alike: [{ names, ids }]. */
export function similarGroups(parties = []) {
  const groups = [];
  const used = new Set();
  parties.forEach((p, i) => {
    if (used.has(p.id)) return;
    const group = [p];
    for (const q of parties.slice(i + 1)) if (!used.has(q.id) && group.some(g => looksAlike(g.name, q.name))) group.push(q);
    if (group.length > 1) {
      group.forEach(g => used.add(g.id));
      groups.push({ names: group.map(g => g.name), ids: group.map(g => g.id) });
    }
  });
  return groups;
}

const byAge = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.id) || 0) - (Number(b.id) || 0);

/**
 * Client trips the money received already covers in full, oldest first.
 * The opening balance is paid off first, then each billed trip by date; the
 * first trip that is only part paid stops the count. Only trips not yet
 * marked Paid are returned. Balances do not change when they are marked Paid,
 * because Paid trips are billed the same as Delivered and Invoiced ones.
 */
export function fullyPaidTrips(client, trips = [], payments = []) {
  const paid = (payments || []).filter(p => p.clientId === client.id).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  let left = paid - (Number(client.ob) || 0);
  const out = [];
  const billed = (trips || [])
    .filter(t => (t.client === client.name || t.clientId === client.id) && BILLED_STATUSES.includes(t.status))
    .sort(byAge);
  for (const t of billed) {
    const amount = tripClientBilled(t);
    if (amount <= 0) continue;
    if (left < amount) break;
    left -= amount;
    if (t.status !== 'Paid') out.push({ id: t.id, date: t.date, builty: t.builty || '', vehicle: t.vehicle || '', status: t.status, amount });
  }
  return out;
}

/** True when a trip that is delivered or later still has no builty number. */
export const missingBuilty = t => BILLED_STATUSES.includes(t?.status) && !String(t?.builty || '').trim();
