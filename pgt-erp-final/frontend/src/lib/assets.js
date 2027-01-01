// PGT's own things. The lists, rules and sums here are shared by the Assets page, the dashboard,
// the printed register, the Excel file, the server and Ask PGT, so they can never disagree.
import { installmentDue, isPerson, loanProgress } from './installments.js';

export const ASSET_CATEGORIES = [
  'Computers & printers', 'Mobile phones & SIMs', 'Furniture', 'AC, generator & electrical', 'Office equipment',
  'Tools & machinery', 'Car & motorcycle', 'Building & land', 'Other',
];
/** PGT still has it. */
export const HERE = ['In use', 'In store', 'Under repair'];
/** PGT does not have it any more. The record stays, but it is not counted. */
export const GONE = ['Sold', 'Lost', 'Scrapped'];
export const ASSET_STATUSES = [...HERE, ...GONE];
export const CONDITIONS = ['New', 'Good', 'Fair', 'Poor'];
export const REMINDERS = ['Insurance', 'Token tax', 'Warranty', 'Service', 'Other'];

export const assetNo = id => `PGT-${String(id).padStart(3, '0')}`;
export const isHere = a => !GONE.includes(a.status);

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = d => (d ? `${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '');
export const rupees = n => `Rs ${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const daysUntil = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000);

const DUE_WORDS = { Insurance: ['ends', 'ended'], Warranty: ['ends', 'ended'] }; // the rest: is due, was due
const dueText = (kind, left) => {
  const [next, past] = DUE_WORDS[kind] || ['is due', 'was due'];
  const what = !kind || kind === 'Other' ? 'Reminder' : kind, n = Math.abs(left), days = `${n} day${n === 1 ? '' : 's'}`;
  return left < 0 ? `${what} ${past} ${days} ago` : left ? `${what} ${next} in ${days}` : `${what} ${next} today`;
};

/**
 * Why an asset needs someone's attention: it is under repair, its reminder date is near or past,
 * it is still with a person who has left, or this month's bank installment is not written yet.
 * A finished warranty needs nothing.
 */
export function assetNeeds(a, { today, within = 60 }) {
  if (!isHere(a)) return [];
  const why = [];
  if (a.status === 'Under repair') why.push({ k: 'repair', t: 'Under repair' });
  if (a.dueDate) {
    const left = daysUntil(a.dueDate, today);
    if (left <= within && (left >= 0 || a.dueKind !== 'Warranty')) why.push({ k: left < 0 ? 'late' : 'due', t: dueText(a.dueKind, left) });
  }
  if (a.holderLeft) why.push({ k: 'left', t: `${a.holder} has left` });
  const due = installmentDue(a.loan, a.installments, today); // a bank installment not written yet this month
  if (due) why.push({ k: 'loan', cls: due.k, t: due.t });
  return why;
}

/** Purchase payments for any asset. No payment history is not evidence of a debt. */
export function assetPaymentSummary(a) {
  const list = a.installments || [];
  if (!a.loan) {
    if (list.length) return { key: 'review', label: 'Payments without plan: review', paid: list.reduce((n, i) => n + (Number(i.amount) || 0), 0), left: null, seller: a.supplier || '' };
    return { key: 'unrecorded', label: 'Not recorded', paid: null, left: null, seller: a.supplier || '' };
  }
  const { paid, left, planned, finished } = loanProgress(a.loan, list);
  const seller = a.loan.bank || a.supplier || '';
  if (isPerson(a.loan) && planned > 0 && paid > planned) return { key: 'review', label: 'Overpayment: review', paid, left, seller };
  if (finished && left > 0) return { key: 'review', label: 'Closed: check balance', paid, left, seller };
  if (finished) return { key: 'complete', label: left === 0 ? 'Fully paid' : 'Plan closed', paid, left, seller };
  if (!list.length) return { key: 'pending', label: 'No payments recorded', paid, left, seller };
  return { key: 'pending', label: left == null ? 'Payments recorded' : 'Part paid', paid, left, seller };
}

/** Exclude missing balances rather than treating them as debt or as zero. */
export function assetPaymentTotals(list) {
  const summaries = list.map(assetPaymentSummary);
  return { records: summaries.length, recorded: summaries.filter(s => s.key !== 'unrecorded').length,
    unrecorded: summaries.filter(s => s.key === 'unrecorded').length,
    paid: summaries.reduce((n, s) => n + (s.paid ?? 0), 0),
    knownLeft: summaries.reduce((n, s) => n + (s.left ?? 0), 0),
    knownCount: summaries.filter(s => s.left != null).length };
}

/** Counts and sums of the things PGT still has. */
export function assetTotals(list) {
  const here = list.filter(isHere);
  const add = (rows, k) => rows.reduce((s, a) => s + (Number(a[k]) || 0), 0);
  const group = (key, names) => names.map(name => {
    const rows = here.filter(a => a[key] === name);
    return { name, records: rows.length, items: add(rows, 'qty'), cost: add(rows, 'cost') };
  });
  return {
    records: here.length, items: add(here, 'qty'), cost: add(here, 'cost'), repairs: add(here, 'repairs'),
    byStatus: group('status', HERE),
    byCategory: group('category', [...new Set([...ASSET_CATEGORIES, ...here.map(a => a.category)])]).filter(c => c.records),
  };
}

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = v => (v === '' || v == null ? 0 : Number(String(v).replace(/[,\s]/g, '')));
const NOTHING = /^(n\/?a|nil|none|no|not available|-+|\.+|0)$/i; // what people type when there is no serial number
export const serialKey = v => text(v, 80).replace(/[^a-z0-9]/gi, '').toUpperCase();

/** The one set of rules for a record, used by the form and by the server. Returns { error } or { data }. */
export function cleanAsset(b, { today }) {
  const name = text(b.name, 120);
  if (!name) return { error: 'Write what it is, for example Dell laptop' };
  const qty = whole(b.qty === '' || b.qty == null ? 1 : b.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return { error: 'Quantity must be a whole number from 1' };
  const cost = Math.round(whole(b.cost));
  if (!Number.isFinite(cost) || cost < 0 || cost > 2000000000) return { error: 'Cost must be a number from 0 to 2,000,000,000' };
  const status = ASSET_STATUSES.includes(b.status) ? b.status : 'In use';
  const gone = GONE.includes(status);
  const goneAmount = gone && status !== 'Lost' ? Math.round(whole(b.goneAmount)) : 0;
  if (!Number.isFinite(goneAmount) || goneAmount < 0 || goneAmount > 2000000000) return { error: 'The amount received must be a number from 0' };
  const buyDate = text(b.buyDate, 10), dueDate = text(b.dueDate, 10), goneDate = gone ? text(b.goneDate, 10) || today : '';
  for (const [label, d] of [['purchase', buyDate], ['reminder', dueDate], [`${status.toLowerCase()}`, goneDate]]) if (d && !isDay(d)) return { error: `The ${label} date is not a real date` };
  if (buyDate > today) return { error: 'The purchase date cannot be in the future' };
  if (goneDate > today) return { error: `The ${status.toLowerCase()} date cannot be in the future` };
  if (goneDate && buyDate && goneDate < buyDate) return { error: `It cannot be ${status.toLowerCase()} before it was bought` };
  const serial = text(b.serial, 80);
  return {
    data: {
      name, category: text(b.category, 60) || 'Other', details: text(b.details, 120) || null,
      serial: serial && !NOTHING.test(serial) ? serial : null, qty, buyDate: buyDate || null, cost,
      supplier: text(b.supplier, 120) || null, location: text(b.location, 80) || null, holder: text(b.holder, 80) || null,
      condition: CONDITIONS.includes(b.condition) ? b.condition : 'Good', status,
      dueKind: dueDate ? (REMINDERS.includes(b.dueKind) ? b.dueKind : 'Other') : null, dueDate: dueDate || null,
      goneDate: goneDate || null, goneAmount, notes: text(b.notes, 600) || null,
    },
  };
}

/** A repair or service. Its cost is a record only: payments are still written in Cash Flow. */
export function cleanRepair(b, { today }) {
  const detail = text(b.detail, 200);
  if (!detail) return { error: 'Write what was done, for example new battery' };
  const amount = Math.round(whole(b.amount));
  if (!Number.isFinite(amount) || amount < 0 || amount > 2000000000) return { error: 'Cost must be a number from 0' };
  const date = text(b.date, 10) || today;
  if (!isDay(date)) return { error: 'The repair date is not a real date' };
  if (date > today) return { error: 'The repair date cannot be in the future' };
  return { data: { detail, amount, date } };
}

/** What changed between two versions of a record, one line each, for its history. */
export function assetChanges(was, now) {
  const lines = [];
  const same = k => (was[k] ?? '') === (now[k] ?? '');
  const before = v => (v ? ` (before: ${v})` : '');
  if (!same('holder')) lines.push(now.holder ? `Given to ${now.holder}${before(was.holder)}` : `Returned by ${was.holder}`);
  if (!same('location')) lines.push(now.location ? `Moved to ${now.location}${before(was.location)}` : `Place removed${before(was.location)}`);
  if (!same('status')) {
    lines.push(GONE.includes(now.status)
      ? `${now.status} on ${dayText(now.goneDate)}${now.goneAmount ? ` for ${rupees(now.goneAmount)}` : ''}`
      : `${now.status}${before(was.status)}`);
  } else if (!same('goneDate') || !same('goneAmount')) lines.push(`${now.status} on ${dayText(now.goneDate)}${now.goneAmount ? ` for ${rupees(now.goneAmount)}` : ''}`);
  if (!same('condition')) lines.push(`Condition: ${now.condition}${before(was.condition)}`);
  if (!same('dueDate') || !same('dueKind')) lines.push(now.dueDate ? `Reminder: ${now.dueKind}, ${dayText(now.dueDate)}` : 'Reminder removed');
  const fixed = [
    ['name', 'name', v => v], ['category', 'category', v => v], ['details', 'brand or model', v => v], ['serial', 'number', v => v],
    ['qty', 'quantity', v => v], ['buyDate', 'purchase date', dayText], ['cost', 'cost', rupees], ['supplier', 'bought from', v => v],
  ].filter(([k]) => !same(k)).map(([k, label, show]) => `${label} ${was[k] || was[k] === 0 ? `${show(was[k])} → ` : ''}${now[k] || now[k] === 0 ? show(now[k]) : 'empty'}`);
  if (!same('notes')) fixed.push('notes');
  if (fixed.length) lines.push(`Corrected: ${fixed.join('; ')}`);
  return lines;
}

/** The register as one table, for the printed copy and the Excel file. Column kinds are those of sheetTable. */
export function assetTable(list) {
  const here = list.filter(isHere), kept = here.length ? here : list; // a list of sold things adds up what it shows
  const sum = k => kept.reduce((s, a) => s + (Number(a[k]) || 0), 0);
  const payments = assetPaymentTotals(kept);
  return {
    cols: [['No.', 't'], ['Asset', 'b'], ['Brand / Model', 's'], ['Number', 's'], ['Category', 't'], ['Qty', 'n'], ['Bought', 't'], ['Cost', 'm'], ['Repairs', 'm'], ['Payments recorded', 'm'], ['Recorded balance', 'm'], ['Payment status', 's'], ['Seller / bank', 's'],
      ['Place', 't'], ['Given To', 't'], ['Status', 't'], ['Condition', 't'], ['Reminder', 's']],
    rows: list.map(a => { const pay = assetPaymentSummary(a); return [assetNo(a.id), a.name, a.details || '', a.serial || '', a.category, a.qty, dayText(a.buyDate), a.cost || null, a.repairs || null, pay.paid, pay.left, pay.label, pay.seller,
      a.location || '', a.holder || '', isHere(a) ? a.status : `${a.status} ${dayText(a.goneDate)}${a.goneAmount ? `, ${rupees(a.goneAmount)}` : ''}`, a.condition, a.dueDate ? `${a.dueKind}: ${dayText(a.dueDate)}` : '']; }),
    total: ['', kept.length < list.length ? 'TOTAL, without sold, lost and scrapped' : 'TOTAL', '', '', '', sum('qty'), '', sum('cost'), sum('repairs'), payments.recorded ? payments.paid : null, payments.knownCount ? payments.knownLeft : null, `${payments.unrecorded} not recorded`, '', '', '', '', '', ''],
  };
}
