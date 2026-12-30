// Plain rules on the app's own data. No figures are changed here; these only
// pick out what is worth showing someone today and what looks unusual.
import { buildClientCreditHeat } from './insights.js';
import { missingBuilty } from './dataChecks.js';

const BILLED = ['Delivered', 'Invoiced', 'Paid'];
const num = v => Number(v) || 0;
const daysAgo = (date, today) => Math.floor((today - new Date(date)) / 86400000);

/**
 * Compares a rate with the client's last trips on the same route.
 * side 'c' = what the client pays, 'v' = what the vendor gets.
 * Returns null when there is too little history or the rate is close to usual.
 */
export function rateHint(trips, { client, route, mode, rate, side = 'c', excludeId, limit = 5, within = 0.15 }) {
  const r = num(rate);
  if (!client || !route || !r) return null;
  const key = s => String(s || '').trim().toLowerCase();
  const modeKey = side === 'c' ? 'freightMode' : 'vFreightMode';
  const rateKey = mode === 'perTon' ? (side === 'c' ? 'cRate' : 'vRate') : (side === 'c' ? 'cFreight' : 'vFreight');
  const past = (trips || [])
    .filter(t => t.id !== excludeId && t.client === client && key(t.route) === key(route)
      && (t[modeKey] || 'lumpSum') === mode && num(t[rateKey]) > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id)
    .slice(0, limit);
  if (past.length < 2) return null;
  const avg = past.reduce((s, t) => s + num(t[rateKey]), 0) / past.length;
  const pct = (r - avg) / avg;
  if (Math.abs(pct) < within) return null;
  return { avg: Math.round(avg), n: past.length, pct: Math.round(pct * 100) };
}

/** What needs someone today, built only from figures the app already has. */
export function todayItems({ clients = [], trips = [], today = new Date() } = {}) {
  const items = [];
  const heat = buildClientCreditHeat(clients, trips).filter(r => r.band === 'late' || r.band === 'critical');
  if (heat.length) {
    const top = [...heat].sort((a, b) => b.overdueBy - a.overdueBy || b.balance - a.balance)[0];
    items.push({
      id: 'late', tone: 'bad', page: 'clients', jump: { page: 'clients', q: heat.length === 1 ? top.name : '' },
      title: heat.length === 1 ? `${top.name} is ${top.daysOut} days into a ${top.creditDays}-day credit` : `${heat.length} clients are past their credit days`,
      sub: heat.length === 1 ? `Rs ${top.balance.toLocaleString('en-PK')} to collect` : `Most overdue: ${top.name}, ${top.daysOut} days on a ${top.creditDays}-day credit`,
      act: heat.length === 1 ? 'Open client' : 'Open clients',
    });
  }
  const t0 = new Date(today); t0.setHours(0, 0, 0, 0);
  const noBuilty = trips.filter(t => missingBuilty(t) && daysAgo(t.date, t0) <= 30);
  if (noBuilty.length) {
    items.push({
      id: 'builty', tone: 'warn', page: 'trips', jump: { page: 'trips', status: 'Delivered' },
      title: `${noBuilty.length} delivered trip${noBuilty.length === 1 ? ' has' : 's have'} no builty number`,
      sub: 'From the last 30 days', act: 'Show trips',
    });
  }
  const slow = trips.filter(t => t.status === 'In Transit' && daysAgo(t.date, t0) > 7);
  if (slow.length) {
    items.push({
      id: 'slow', tone: 'warn', page: 'trips', jump: { page: 'trips', status: 'In Transit' },
      title: `${slow.length} trip${slow.length === 1 ? ' has' : 's have'} been in transit for over a week`,
      sub: 'Mark them Delivered once they arrive', act: 'Show trips',
    });
  }
  const booked = trips.filter(t => t.status === 'Booked' && daysAgo(t.date, t0) > 3);
  if (booked.length) {
    items.push({
      id: 'booked', tone: 'info', page: 'trips', jump: { page: 'trips', status: 'Booked' },
      title: `${booked.length} booked trip${booked.length === 1 ? ' has' : 's have'} not left yet`,
      sub: 'Booked more than 3 days ago', act: 'Show trips',
    });
  }
  return items;
}

/** Counts per status, for the chips on the Trips page. */
export function statusCounts(trips = [], statuses = []) {
  const c = Object.fromEntries(statuses.map(s => [s, 0]));
  for (const t of trips) if (t.status in c) c[t.status]++;
  return c;
}

/** One period picker in place of month, year and two date boxes. */
export function periodOptions(trips = [], now = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const months = [...new Set(trips.map(t => String(t.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const years = [...new Set(months.map(m => m.slice(0, 4)))];
  return [
    { v: '', l: 'All time' },
    { v: `m:${ym(now)}`, l: 'This month' },
    { v: `m:${ym(last)}`, l: 'Last month' },
    { v: `y:${now.getFullYear()}`, l: 'This year' },
    ...months.filter(m => m !== ym(now) && m !== ym(last)).map(m => ({ v: `m:${m}`, l: `${MN[+m.slice(5) - 1]} ${m.slice(0, 4)}` })),
    ...years.filter(y => +y !== now.getFullYear()).map(y => ({ v: `y:${y}`, l: `Year ${y}` })),
    { v: 'range', l: 'Choose dates…' },
  ];
}
export { BILLED };
