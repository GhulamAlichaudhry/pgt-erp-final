/**
 * Canonical PGT business formulas — exact TypeScript port of
 * frontend/src/lib/{balances,tax,statement,insights}.js and backend/lib/{balances,tax}.js.
 * Single source of truth for the v2 UI. Keep in lockstep with the backend.
 */
export type Row = Record<string, any>;

export const BILLED_STATUSES = ['Delivered', 'Invoiced', 'Paid'];
export const ACTIVE_MARGIN_STATUSES = ['Booked', 'In Transit', 'Delivered'];
export const MARGIN_WARN_PCT = 8;
export const PROVINCES = ['Punjab', 'Karachi', 'Sindh', 'KPK', 'Balochistan', 'AJK', 'Other'];
export const TRIP_STATUSES = ['Booked', 'In Transit', 'Delivered', 'Invoiced', 'Paid', 'Cancelled'];
export const FLEET_STATUSES = ['Available', 'On Trip', 'Maintenance', 'Inactive'];
export const ROLES = ['Super Admin', 'Manager Finance', 'Accounts Manager', 'Operations', 'Data Entry', 'Report Viewer'];
export const DEPTS = ['Operations', 'Accounts', 'Administration', 'Logistics', 'HR'];
export const POSITIONS = ['Port Supervisor', 'Operations Manager', 'Accounts Manager', 'Driver', 'Data Entry Operator', 'Office Boy', 'Dispatcher', 'Mechanic', 'Security Guard', 'HR Manager'];
export const BASE_VTYPES = ['Flat Bed', '20 Ft Container', '40 Ft Container', '40 Ft Half Body', 'Double 20 Ft', 'Other'];
export const BASE_PRODUCTS = ['Cotton Bales', 'Lactose', 'Feed', 'Pumice Stone', 'Soyabean Meal', 'Natural Rubber', 'Paper Reels', 'Crockery', 'Chemicals', 'Other'];

const n = (v: unknown): number => Number(v) || 0;
const round = (v: number): number => Math.round(v);

/** Canonical trip profit (same on UI preview, trip save and backend). */
export function computeTripProfit({ cFr, wsc, ch, vFr, mu, vh, vwsc }: {
  cFr?: number; wsc?: number; ch?: number; vFr?: number; mu?: number; vh?: number; vwsc?: number;
}): number {
  return round(n(cFr) + n(wsc) + n(ch) - n(vFr) + n(mu) - n(vh) - n(vwsc));
}

/** GST invoice calculation sequence (whole rupees). */
export function computeGstInvoice({
  cFreight = 0, clientHalting = 0, gstPct = 16, gstDeduct20 = false, isGSTInvoice = false,
}: {
  cFreight?: number; clientHalting?: number; gstPct?: number | string;
  gstDeduct20?: boolean; isGSTInvoice?: boolean;
} = {}) {
  const cf = round(n(cFreight));
  const ch = round(n(clientHalting));
  if (!isGSTInvoice || cf <= 0) {
    return { gstAmount: 0, gstDeduction: 0, incomeTax: 0, invoiceTotal: cf, totalInvoice: cf };
  }
  const pct = n(gstPct) || 16;
  const subTotal = cf + ch;
  const gstAmount = round(subTotal * pct / 100);
  const totalInvoice = subTotal + gstAmount;
  const incomeTax = round(totalInvoice * 0.06);
  const gstDeduction = gstDeduct20 ? round(gstAmount * 0.20) : 0;
  return {
    gstAmount, gstDeduction, incomeTax, totalInvoice,
    invoiceTotal: totalInvoice - incomeTax - gstDeduction,
  };
}

/** Amount billed to client for one trip (GST-aware). */
export function tripClientBilled(t: Row): number {
  const base = n(t.cFreight) + n(t.clientHalting) + n(t.weightStationCharges);
  return t.isGSTInvoice && t.invoiceTotal ? n(t.invoiceTotal) : base;
}

/** Amount owed to vendor for one trip. */
export function tripVendorOwed(t: Row): number {
  return n(t.vFreight) + n(t.vendorHalting) + n(t.vendorWeightStation) - n(t.munshiyana);
}

/** Client balance = OB + Σ billed trip amounts − Σ client payments. */
export function computeClientBalance(client: Row, trips: Row[] = [], manualPayments: Row[] = []): number {
  const billed = trips
    .filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status))
    .reduce((s, t) => s + tripClientBilled(t), 0);
  const paid = manualPayments
    .filter(p => p.clientId === client.id)
    .reduce((s, p) => s + n(p.amount), 0);
  return n(client.ob) + billed - paid;
}

/** Vendor balance = OB + Σ(vFreight + vendorHalting + vendorWSC − munshiyana) − Σ vendor payments. */
export function computeVendorBalance(vendor: Row, trips: Row[] = [], manualPayments: Row[] = []): number {
  const owed = trips
    .filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status))
    .reduce((s, t) => s + tripVendorOwed(t), 0);
  const paid = manualPayments
    .filter(p => p.vendorId === vendor.id)
    .reduce((s, p) => s + n(p.amount), 0);
  return n(vendor.ob) + owed - paid;
}

export type LedgerEntry = {
  id: string; date: string; vno: string; desc: string; debit: number; credit: number; balance: number;
  [k: string]: any;
};

/** Client account statement with running balance and full GST breakdown. */
export function buildClientLedger(client: Row, trips: Row[] = [], manualPayments: Row[] = []): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  let bal = n(client.ob);
  if (n(client.ob) > 0) {
    entries.push({ id: 'ob-' + client.id, date: '', vno: 'OB', desc: 'Opening Balance', debit: n(client.ob), credit: 0, balance: bal });
  }
  trips
    .filter(t => t.client === client.name && BILLED_STATUSES.includes(t.status))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(t => {
      const halt = n(t.clientHalting);
      const wsc = n(t.weightStationCharges);
      const baseAmt = n(t.cFreight) + halt + wsc;
      const isGST = !!t.isGSTInvoice;
      const totalDebit = isGST && t.invoiceTotal ? n(t.invoiceTotal) : baseAmt;
      bal += totalDebit;
      entries.push({
        id: 't-' + t.id, date: t.date, vno: `INV-${t.builty || t.id}`,
        desc: `${t.vehicle || ''} · ${t.product || ''} · ${t.route || ''}`,
        debit: totalDebit, credit: 0, balance: bal, statusBadge: t.status,
        halting: halt, freightOnly: n(t.cFreight), wsc, isGST,
        gstPct: t.gstPct || '16', gstDeduct20: !!t.gstDeduct20,
        gstAmount: n(t.gstAmount), gstDeduction: n(t.gstDeduction),
        totalInvoice: n(t.totalInvoice) || (baseAmt + n(t.gstAmount)),
        incomeTax: n(t.incomeTax), invoiceTotal: n(t.invoiceTotal), baseAmt,
      });
    });
  manualPayments
    .filter(p => p.clientId === client.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= n(p.amount);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `REC-${p.id}`,
        desc: `Payment received · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: n(p.amount), balance: bal,
      });
    });
  return entries;
}

/** Vendor account statement with running balance and munshiyana/halting detail. */
export function buildVendorLedger(vendor: Row, trips: Row[] = [], manualPayments: Row[] = []): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  let bal = n(vendor.ob);
  if (n(vendor.ob) > 0) {
    entries.push({
      id: 'ob-' + vendor.id, date: '', vno: 'OB', desc: 'Opening Balance',
      debit: n(vendor.ob), credit: 0, balance: bal,
      vFreightOnly: 0, vendorHalting: 0, munshiyana: 0,
    });
  }
  trips
    .filter(t => t.broker === vendor.name && BILLED_STATUSES.includes(t.status))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(t => {
      const mu = n(t.munshiyana);
      const vh = n(t.vendorHalting);
      const ch = n(t.clientHalting);
      const vwsc = n(t.vendorWeightStation);
      const netPayable = n(t.vFreight) + vh + vwsc - mu;
      bal += netPayable;
      entries.push({
        id: 't-' + t.id, date: t.date, vno: `FR-${t.builty || t.id}`,
        desc: `${t.vehicle || ''} · ${t.product || ''} · ${t.route || ''} · [${t.status}]`,
        debit: netPayable, credit: 0, balance: bal,
        munshiyana: mu, vendorHalting: vh, clientHalting: ch, vFreightOnly: n(t.vFreight),
      });
    });
  manualPayments
    .filter(p => p.vendorId === vendor.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(p => {
      bal -= n(p.amount);
      entries.push({
        id: 'p-' + p.id, date: p.date, vno: `PAY-${p.id}`,
        desc: `Payment made · ${p.method || 'Bank Transfer'} · ${p.ref || ''}`,
        debit: 0, credit: n(p.amount), balance: bal,
      });
    });
  return entries;
}

/** Margin % = profit / client freight. */
export function tripMarginPct(t: Row): number {
  const rev = n(t.cFreight);
  return rev > 0 ? (n(t.profit) / rev) * 100 : 0;
}

export function isLowMarginTrip(t: Row, pct = MARGIN_WARN_PCT): boolean {
  const rev = n(t.cFreight);
  const profit = n(t.profit);
  if (rev <= 0) return profit < 0;
  return profit < 0 || (profit / rev) * 100 < pct;
}

export function lowMarginActiveTrips(trips: Row[] = [], pct = MARGIN_WARN_PCT): Row[] {
  return trips.filter(t => ACTIVE_MARGIN_STATUSES.includes(t.status) && isLowMarginTrip(t, pct));
}

/** Soft anomaly / duplicate guard used on trip save. */
export function findTripAnomalies(draft: Row, trips: Row[] = [], excludeId: number | string | null = null) {
  const warnings: string[] = [];
  const blockers: string[] = [];
  if (!draft) return { warnings, blockers };
  const cFr = n(draft.cFreight);
  const vFr = n(draft.vFreight);
  const profit = draft.profit !== undefined && draft.profit !== '' && Number.isFinite(Number(draft.profit))
    ? n(draft.profit)
    : computeTripProfit({
      cFr,
      wsc: n(draft.weightStationCharges),
      ch: n(draft.clientHalting),
      vFr,
      mu: n(draft.munshiyana),
      vh: n(draft.vendorHalting),
      vwsc: n(draft.vendorWeightStation),
    });
  if (cFr > 0 && vFr > cFr) warnings.push(`Vendor freight (${vFr.toLocaleString()}) exceeds client freight (${cFr.toLocaleString()})`);
  if (cFr > 0 && (profit / cFr) * 100 < MARGIN_WARN_PCT) warnings.push(`Low projected margin ${((profit / cFr) * 100).toFixed(1)}% (below ${MARGIN_WARN_PCT}%)`);
  if (profit < 0) warnings.push(`Projected profit is negative (${profit.toLocaleString()})`);

  const date = String(draft.date || '').slice(0, 10);
  const client = String(draft.client || '').trim().toLowerCase();
  const vehicle = String(draft.vehicle || '').trim().toLowerCase();
  if (date && client && vehicle) {
    const dupes = trips.filter(t => {
      if (excludeId != null && String(t.id) === String(excludeId)) return false;
      if (String(t.date || '').slice(0, 10) !== date) return false;
      if (String(t.client || '').trim().toLowerCase() !== client) return false;
      if (String(t.vehicle || '').trim().toLowerCase() !== vehicle) return false;
      const otherFr = n(t.cFreight);
      if (cFr > 0 && otherFr > 0) return Math.abs(otherFr - cFr) / Math.max(cFr, otherFr) <= 0.05;
      return true;
    });
    if (dupes.length) blockers.push(
      `Possible duplicate: ${dupes.length} trip(s) already exist for ${draft.vehicle} + ${String(draft.client).split(',')[0]} on ${date}`
      + (dupes[0]?.builty ? ` (builty ${dupes[0].builty})` : '')
    );
  }
  return { warnings, blockers };
}

/** Client credit heat = balance × aging band against creditDays. */
export function buildClientCreditHeat(clients: Row[] = [], trips: Row[] = []) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return clients.map(c => {
    const bal = n(c.balance);
    const creditDays = n(c.creditDays) || 30;
    const clientTrips = trips
      .filter(t => t.client === c.name && BILLED_STATUSES.includes(t.status))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const oldest = clientTrips[0]?.date;
    let daysOut = 0;
    if (oldest && bal > 0) {
      const d = new Date(oldest);
      if (!Number.isNaN(d.getTime())) daysOut = Math.max(0, Math.floor((today.getTime() - d.getTime()) / 86400000));
    }
    const overdueBy = Math.max(0, daysOut - creditDays);
    let band = 'ok';
    if (bal <= 0) band = 'clear';
    else if (overdueBy <= 0 && daysOut <= creditDays) band = 'ok';
    else if (overdueBy <= 15) band = 'watch';
    else if (overdueBy <= 45) band = 'late';
    else band = 'critical';
    const heatScore = bal <= 0 ? 0 : Math.min(100, Math.round((Math.log10(bal + 1) / 7) * 50 + (overdueBy / 90) * 50));
    return { id: c.id, name: c.name, phone: c.phone || '', contact: c.contact || '', balance: bal, creditDays, daysOut, overdueBy, tripVol: clientTrips.length, band, heatScore, oldest };
  }).sort((a, b) => b.heatScore - a.heatScore || b.balance - a.balance);
}

export function buildProvinceRouteMatrix(trips: Row[] = []) {
  const map: Record<string, any> = {};
  for (const t of trips) {
    const province = t.province || 'Punjab';
    const route = t.route || '—';
    const key = province + '||' + route;
    if (!map[key]) map[key] = { province, route, trips: 0, rev: 0, cost: 0, prof: 0 };
    map[key].trips += 1;
    map[key].rev += n(t.cFreight);
    map[key].cost += n(t.vFreight) + n(t.vendorHalting) + n(t.vendorWeightStation);
    map[key].prof += n(t.profit);
  }
  return Object.values(map).map((r: any) => ({ ...r, margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0 }))
    .sort((a: any, b: any) => b.prof - a.prof);
}

export function buildProvinceSummary(trips: Row[] = []) {
  const map: Record<string, any> = {};
  for (const t of trips) {
    const p = t.province || 'Punjab';
    if (!map[p]) map[p] = { province: p, trips: 0, rev: 0, prof: 0 };
    map[p].trips += 1;
    map[p].rev += n(t.cFreight);
    map[p].prof += n(t.profit);
  }
  return Object.values(map).map((r: any) => ({ ...r, margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0 }))
    .sort((a: any, b: any) => b.prof - a.prof);
}

export function buildVehicleScorecard(fleet: Row[] = [], trips: Row[] = []) {
  return fleet.map(v => {
    const vt = trips.filter(t => t.vehicle === v.reg);
    const tripsN = vt.length;
    const rev = vt.reduce((s, t) => s + n(t.cFreight), 0);
    const prof = vt.reduce((s, t) => s + n(t.profit), 0);
    const deliveredLike = vt.filter(t => BILLED_STATUSES.includes(t.status)).length;
    let insDays: number | null = null;
    if (v.insuranceExpiry || v.ins) {
      insDays = Math.floor((new Date(v.insuranceExpiry || v.ins).getTime() - Date.now()) / 86400000);
    }
    return {
      id: v.id, reg: v.reg, type: v.type || '', status: v.status || '',
      trips: tripsN, rev, prof, avgProfit: tripsN ? Math.round(prof / tripsN) : 0,
      margin: rev > 0 ? (prof / rev) * 100 : 0,
      onTimePct: tripsN ? (deliveredLike / tripsN) * 100 : 0, insDays,
    };
  }).sort((a, b) => b.prof - a.prof);
}

export function buildDriverScorecard(staff: Row[] = [], trips: Row[] = []) {
  const drivers = staff.filter(s => /driver/i.test(s.pos || s.position || '') || trips.some(t => t.driverId === s.id || t.driverName === s.name));
  const byId: Record<string, any> = {};
  for (const d of drivers) byId[String(d.id)] = { id: d.id, name: d.name, pos: d.pos || d.position || '', trips: 0, rev: 0, prof: 0 };
  for (const t of trips) {
    let row = t.driverId ? byId[String(t.driverId)] : null;
    if (!row && t.driverName) {
      const key = 'name:' + t.driverName;
      if (!byId[key]) byId[key] = { id: key, name: t.driverName, pos: 'Driver', trips: 0, rev: 0, prof: 0 };
      row = byId[key];
    }
    if (!row) continue;
    row.trips += 1;
    row.rev += n(t.cFreight);
    row.prof += n(t.profit);
  }
  return Object.values(byId)
    .filter((r: any) => r.trips > 0 || /driver/i.test(r.pos || ''))
    .map((r: any) => ({ ...r, avgProfit: r.trips ? Math.round(r.prof / r.trips) : 0, margin: r.rev > 0 ? (r.prof / r.rev) * 100 : 0 }))
    .sort((a: any, b: any) => b.prof - a.prof);
}

export function toWhatsAppNumber(phone?: string): string {
  if (!phone) return '';
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = '92' + d.slice(1);
  if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  return d;
}

export function buildWhatsAppReminder(client: Row, opts: { companyName?: string; companyPhone?: string; balance?: number; unpaidTrips?: Row[] } = {}) {
  const company = opts.companyName || 'PGT International';
  const phoneCompany = opts.companyPhone || '';
  const bal = opts.balance != null ? n(opts.balance) : n(client?.balance);
  const unpaid = opts.unpaidTrips || [];
  const lines = unpaid.slice(0, 5).map(t => `• ${t.date || ''} ${t.vehicle || ''} ${t.builty ? 'Builty ' + t.builty : ''} — Rs ${n(t.cFreight).toLocaleString('en-PK')}`);
  const msg =
    `Assalam o Alaikum${client?.contact ? ' ' + client.contact : ''},\n\n`
    + `Reminder from *${company}* regarding outstanding balance for *${client?.name || 'your account'}*.\n\n`
    + `Outstanding: *Rs ${bal.toLocaleString('en-PK')}*\n`
    + (lines.length ? `\nOpen trips / invoices:\n${lines.join('\n')}\n` : '')
    + (unpaid.length > 5 ? `\n…and ${unpaid.length - 5} more\n` : '')
    + `\nPlease arrange payment at your earliest convenience.`
    + (phoneCompany ? `\nQueries: ${phoneCompany}` : '')
    + `\n\nThank you.`;
  const wa = toWhatsAppNumber(client?.phone);
  return { message: msg, url: wa ? `https://wa.me/${wa}?text=${encodeURIComponent(msg)}` : '', waNumber: wa };
}

export type CashEvent = {
  id: string; date: string; category: string; description: string; type: 'in' | 'out';
  amount: number; source: string; runBal: number;
};

/** Daily cash flow = manual expenses + client receipts + vendor payments + payroll, with running balance. */
export function buildCashFlowEvents({
  expenses = [], payments = [], clients = [], vendors = [], payroll = [], staffCount = 0,
  from, to, month,
}: {
  expenses?: Row[]; payments?: Row[]; clients?: Row[]; vendors?: Row[]; payroll?: Row[]; staffCount?: number;
  from?: string; to?: string; month?: string;
} = {}): { events: CashEvent[]; totIn: number; totOut: number; netFlow: number; catBreakdown: Record<string, number> } {
  const inPeriod = (d?: string) => {
    const s = String(d || '');
    if (month) return s.slice(0, 7) === month;
    if (from && s < from) return false;
    if (to && s > to) return false;
    return true;
  };
  const events: Omit<CashEvent, 'runBal'>[] = [];
  expenses.filter(e => inPeriod(e.date)).forEach(e => events.push({
    date: e.date, id: 'exp-' + e.id, category: e.cat || e.category || 'Office Expense',
    description: e.desc || e.note || '', type: e.type === 'in' ? 'in' : 'out', amount: n(e.amt ?? e.amount),
    source: 'Expenses Register',
  }));
  payments.filter(p => inPeriod(p.date)).forEach(p => {
    const cname = clients.find(c => c.id === p.clientId)?.name;
    const vname = vendors.find(v => v.id === p.vendorId)?.name;
    if (p.clientId && cname) events.push({
      date: p.date, id: 'cp-' + p.id, category: 'Client Receipt',
      description: `Received from ${cname}${p.bank ? ' via ' + p.bank : ''}${p.ref ? ' (' + p.ref + ')' : ''}`,
      type: 'in', amount: n(p.amount), source: 'Client Payments',
    });
    if (p.vendorId && vname) events.push({
      date: p.date, id: 'vp-' + p.id, category: 'Vendor Payment',
      description: `Paid to ${vname}${p.bank ? ' via ' + p.bank : ''}${p.ref ? ' (' + p.ref + ')' : ''}`,
      type: 'out', amount: n(p.amount), source: 'Vendor Payments',
    });
  });
  payroll.filter(r => inPeriod(r.date)).forEach(r => events.push({
    date: r.date, id: 'pr-' + r.id, category: 'Salaries',
    description: `Payroll — ${r.month} · ${staffCount} staff · Net Rs ${n(r.net).toLocaleString()}`,
    type: 'out', amount: n(r.paid ?? r.net), source: 'Payroll',
  }));
  events.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
  let run = 0;
  const withBal: CashEvent[] = events.map(e => { run += e.type === 'in' ? e.amount : -e.amount; return { ...e, runBal: run }; });
  const totIn = events.filter(e => e.type === 'in').reduce((s, e) => s + e.amount, 0);
  const totOut = events.filter(e => e.type === 'out').reduce((s, e) => s + e.amount, 0);
  const catBreakdown: Record<string, number> = {};
  events.filter(e => e.type === 'out').forEach(e => { catBreakdown[e.category] = (catBreakdown[e.category] || 0) + e.amount; });
  return { events: withBal.reverse(), totIn, totOut, netFlow: totIn - totOut, catBreakdown };
}

/** Payroll preview: advance deduction capped at gross − other deductions. */
export type PayrollPreviewRow = Row & { gross: number; other: number; advanceDeducted: number; netPay: number };
export function computePayrollPreview(staff: Row[] = []): {
  rows: PayrollPreviewRow[]; gross: number; advances: number; other: number; net: number;
} {
  const rows = staff.map(e => {
    const gross = n(e.salary);
    const other = n(e.deduction);
    const advBal = n(e.advance);
    const maxAdv = Math.max(0, gross - other);
    const advanceDeducted = Math.min(advBal, maxAdv);
    const netPay = Math.max(0, gross - other - advanceDeducted);
    return { ...e, gross, other, advanceDeducted, netPay };
  });
  return {
    rows,
    gross: rows.reduce((s, e) => s + e.gross, 0),
    advances: rows.reduce((s, e) => s + e.advanceDeducted, 0),
    other: rows.reduce((s, e) => s + e.other, 0),
    net: rows.reduce((s, e) => s + e.netPay, 0),
  };
}
