import { BILLED_STATUSES, tripClientBilled } from './balances.js';

/** Order ledger rows by date (opening balance first) and work out the running balance again. */
export function chronological(rows) {
  let run = 0;
  const key = r => (/^\d{4}-/.test(r.date || '') ? r.date : '');
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => key(a.r).localeCompare(key(b.r)) || a.i - b.i)
    .map(({ r }) => { run += (r.debit ?? r.totalDebit ?? 0) - (r.credit || 0); return { ...r, balance: run }; });
}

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
      statusBadge: t.status,
      halting: halt, freightOnly: t.cFreight || 0, wsc,
      isGST, gstPct: t.gstPct || '16', gstDeduct20: t.gstDeduct20 || false,
      gstAmount: t.gstAmount || 0, gstDeduction: t.gstDeduction || 0,
      totalInvoice: (t.totalInvoice || (baseAmt + (t.gstAmount || 0))),
      incomeTax: t.incomeTax || 0,
      invoiceTotal: t.invoiceTotal || 0, baseAmt,
    });
  });
  (manualPayments || [])
    .filter(p => p.clientId === client.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= (p.amount || 0);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `REC-${p.id}`,
        desc: `Payment received · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: p.amount, balance: bal,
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
      munshiyana: mu, vendorHalting: vh, clientHalting: ch, vFreightOnly: t.vFreight || 0,
    });
  });
  (manualPayments || [])
    .filter(p => p.vendorId === vendor.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= (p.amount || 0);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `PAY-${p.id}`,
        desc: `Payment made · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: p.amount, balance: bal,
      });
    });
  return chronological(entries);
}
