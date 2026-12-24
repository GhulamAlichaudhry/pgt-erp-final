import { BILLED_STATUSES, tripClientBilled } from './balances.js';
import { monthDays, monthLabel } from './payrollMonth.js';
import { tripWhtRate } from './tax.js';

/** Order ledger rows by date (opening balance first) and work out the running balance again. */
export function chronological(rows) {
  let run = 0;
  const key = r => (/^\d{4}-/.test(r.date || '') ? r.date : '');
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => key(a.r).localeCompare(key(b.r)) || a.i - b.i)
    .map(({ r }) => { run += (r.debit ?? r.totalDebit ?? 0) - (r.credit || 0); return { ...r, balance: run }; });
}

/** A short voucher number for a payment. New payments have a long code, and its last letters are enough to find it. */
const voucher = id => (String(id).length > 8 ? String(id).slice(-6).toUpperCase() : id);

/** The rest of what was entered for a trip: vehicle type, weight, rate per ton and bill of lading. */
const tripDetail = (t, mode, rate) => [
  t.vtype, Number(t.weight) > 0 && `${t.weight} T`,
  mode === 'perTon' && Number(rate) > 0 && `Rs ${Number(rate).toLocaleString('en-PK')} per ton`, t.bl && `BL ${t.bl}`,
].filter(Boolean).join(' · ');

export function buildClientLedger(client, trips, manualPayments) {
  const entries = [];
  let bal = client.ob || 0;
  if (client.ob) {
    entries.push({ id: 'ob-' + client.id, date: '', vno: 'OB', desc: 'Opening Balance', debit: Math.max(client.ob, 0), credit: Math.max(-client.ob, 0), balance: bal });
  }
  const billedTrips = (trips || [])
    .filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  billedTrips.forEach(t => {
    const halt = (t.clientHalting || 0);
    const wsc = t.weightStationCharges || 0;
    const baseAmt = (t.cFreight || 0) + halt + wsc;
    const isGST = t.isGSTInvoice || false;
    const totalDebit = tripClientBilled(t);
    bal += totalDebit;
    entries.push({
      id: 't-' + t.id, date: t.date, vno: `INV-${t.builty || t.id}`,
      desc: `${t.vehicle} · ${t.product} · ${t.route}`,
      debit: totalDebit, credit: 0, balance: bal,
      statusBadge: t.status, detail: tripDetail(t, t.freightMode, t.cRate), weight: Number(t.weight) || 0,
      halting: halt, freightOnly: t.cFreight || 0, wsc,
      isGST, gstPct: t.gstPct || '16', gstDeduct20: t.gstDeduct20 || false,
      gstAmount: t.gstAmount || 0, gstDeduction: t.gstDeduction || 0,
      totalInvoice: (t.totalInvoice || (baseAmt + (t.gstAmount || 0))),
      incomeTax: t.incomeTax || 0, whtPct: tripWhtRate(t),
      invoiceTotal: t.invoiceTotal || 0, baseAmt,
    });
  });
  (manualPayments || [])
    .filter(p => p.clientId === client.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= (p.amount || 0);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `REC-${voucher(p.id)}`,
        desc: `Payment received · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: p.amount, balance: bal, bank: p.bank || '',
      });
    });
  return chronological(entries);
}

export function buildVendorLedger(vendor, trips, manualPayments) {
  const entries = [];
  const ob = vendor.ob || 0;
  let bal = ob;
  if (ob) {
    entries.push({
      id: 'ob-' + vendor.id, date: '', vno: 'OB',
      desc: 'Opening Balance', debit: Math.max(ob, 0), credit: Math.max(-ob, 0), balance: bal,
      vFreightOnly: 0, vendorHalting: 0, munshiyana: 0,
    });
  }
  const billedTrips = (trips || [])
    .filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  billedTrips.forEach(t => {
    const mu = t.munshiyana || 0;
    const vh = (t.vendorHalting || 0);
    const ch = (t.clientHalting || 0);
    const vwsc = t.vendorWeightStation || 0;
    const netPayable = (t.vFreight || 0) + vh + vwsc - mu;
    bal += netPayable;
    entries.push({
      id: 't-' + t.id, date: t.date, vno: `FR-${t.builty || t.id}`,
      desc: `${t.vehicle} · ${t.product} · ${t.route} · [${t.status}]`,
      debit: netPayable, credit: 0, balance: bal,
      munshiyana: mu, vendorHalting: vh, clientHalting: ch, vwsc, vFreightOnly: t.vFreight || 0,
      detail: tripDetail(t, t.vFreightMode, t.vRate), weight: Number(t.weight) || 0,
    });
  });
  (manualPayments || [])
    .filter(p => p.vendorId === vendor.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= (p.amount || 0);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `PAY-${voucher(p.id)}`,
        desc: `Payment made · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: p.amount, balance: bal, bank: p.bank || '',
      });
    });
  return chronological(entries);
}

/** The first and last day of a filter. '' means no limit on that side. */
export function periodRange({ mo = '', yr = '', from = '', to = '' } = {}) {
  return mo ? monthDays(mo) : yr ? { from: `${yr}-01-01`, to: `${yr}-12-31` } : { from, to };
}

const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The same filter in words, for headings and file names. */
export function periodName({ mo = '', yr = '', from = '', to = '' } = {}) {
  if (mo) return monthLabel(mo);
  if (yr) return `Year ${yr}`;
  if (from && to) return from === to ? day(from) : `${day(from)} to ${day(to)}`;
  return from ? `From ${day(from)}` : to ? `Up to ${day(to)}` : 'All time';
}

/**
 * One party's ledger inside a period. Only the period's own trips and payments are listed.
 * Everything before it becomes a single opening balance, so the closing balance stays right.
 */
export function ledgerForPeriod(entries = [], { from = '', to = '' } = {}) {
  const on = e => (/^\d{4}-/.test(e.date || '') ? e.date : '');
  const net = e => (e.debit || 0) - (e.credit || 0);
  const opening = entries.filter(e => (from ? on(e) < from : !on(e))).reduce((s, e) => s + net(e), 0);
  let run = opening;
  const rows = entries.filter(e => on(e) && on(e) >= from && (!to || on(e) <= to)).map(e => { run += net(e); return { ...e, balance: run }; });
  const sum = k => rows.reduce((s, e) => s + (e[k] || 0), 0);
  return {
    from, to, opening, rows, debit: sum('debit'), credit: sum('credit'), closing: run,
    trips: rows.filter(e => String(e.id).startsWith('t-')).length, payments: rows.filter(e => String(e.id).startsWith('p-')).length,
  };
}

/** How one trip's ledger amount is made up. The parts always add up to the amount. */
export function amountParts(e) {
  if (!String(e.id).startsWith('t-')) return [];
  const parts = 'vFreightOnly' in e
    ? [['Freight', e.vFreightOnly], ['Halting', e.vendorHalting], ['Weigh station', e.vwsc], ['Munshiyana', -e.munshiyana]]
    : [['Freight', e.freightOnly], ['Halting', e.halting],
      ...(e.isGST && e.invoiceTotal ? [[`GST ${e.gstPct}%`, e.gstAmount], [`Withholding tax ${e.whtPct}%`, -e.incomeTax], ['20% of GST', -e.gstDeduction]] : []),
      ['Weigh station', e.wsc]];
  const other = (e.debit || 0) - parts.reduce((s, [, v]) => s + (v || 0), 0);
  return [...parts, ['Other', other]].filter(([, v]) => v);
}

/** The same parts added up over the rows of a ledger. */
export function partsTotal(rows = []) {
  const by = new Map();
  for (const e of rows) for (const [label, v] of amountParts(e)) by.set(label, (by.get(label) || 0) + v);
  return [...by];
}

/** The ledger of every client or vendor for one period: opening, billed, paid and closing amounts with their rows. */
export function partyLedgers(type, parties = [], trips = [], range = {}) {
  const [key, build] = type === 'client' ? ['client', buildClientLedger] : ['broker', buildVendorLedger];
  const own = new Map();
  for (const t of trips) own.has(t[key]) ? own.get(t[key]).push(t) : own.set(t[key], [t]);
  return parties.map(party => ({ party, ...ledgerForPeriod(build(party, own.get(party.name), party._payments), range) }));
}

/**
 * What each client owed on a date and how late it was.
 * Payments settle the oldest bills first, so what is still owed belongs to the newest bills.
 */
export function receivablesAging(clients = [], trips = [], asOf) {
  return partyLedgers('client', clients, trips, { to: asOf }).filter(l => l.closing > 0).map(l => {
    const credit = Number(l.party.creditDays) || 30;
    const out = { party: l.party, creditDays: credit, total: l.closing, due: 0, d30: 0, d60: 0, over: 0, oldest: '', late: 0 };
    let left = l.closing;
    for (const e of l.rows.filter(r => r.debit > 0).reverse()) {
      if (left <= 0) break;
      const part = Math.min(left, e.debit);
      const late = Math.round((Date.parse(asOf) - Date.parse(e.date)) / 86400000) - credit;
      out[late <= 0 ? 'due' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : 'over'] += part;
      out.oldest = e.date;
      out.late = Math.max(late, 0);
      left -= part;
    }
    if (left > 0) { out.over += left; out.oldest = ''; } // older than the first trip: the opening balance
    return out;
  }).sort((a, b) => (b.total - b.due) - (a.total - a.due) || b.total - a.total);
}
