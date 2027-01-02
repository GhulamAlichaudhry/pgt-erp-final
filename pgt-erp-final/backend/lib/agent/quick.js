import { INSTALLMENT_HEAD } from '../../../frontend/src/lib/installments.js';
import { companyProfit, DIRECTOR_PAY, OFFICE_EXPENSES } from '../../../frontend/src/lib/companyProfit.js';
import { EN, UR } from '../../../frontend/src/lib/askLabels.js';
import { payrollNote, salariesDue } from '../../../frontend/src/lib/payrollMonth.js';
import { previousWindow } from './dates.js';
import { loadAssets } from '../assetRows.js';
import { loadBilledTrips, loadClients, loadPayments, loadStaff, loadTrips, loadVendors } from './data.js';
import { roleSatisfies } from './permissions.js';
import { readOnlyPrisma } from './readOnly.js';
import { ageClients, ageVendors, assetReport, bucketTotals, cashPosition, staffSummary, summarizeTrips } from './shape.js';
import { pkr, untrustedText } from './text.js';

/** One-tap reports for the owner. Straight from the database: no AI model, no cost. */
export const TOPICS = {
  overview: { gate: 'authenticated', page: 'dashboard' },
  trips: { gate: 'authenticated', page: 'trips' },
  expenses: { gate: 'financial', page: 'expenses' },
  received: { gate: 'financial', page: 'clients' },
  paid: { gate: 'financial', page: 'vendors' },
  profit: { gate: 'accounts', page: 'reports' },
  receivables: { gate: 'financial', page: 'clients' },
  payables: { gate: 'financial', page: 'vendors' },
  cash: { gate: 'financial', page: 'expenses' },
  staff: { gate: 'accounts', page: 'staff' },
  assets: { gate: 'authenticated', page: 'assets' },
};

export const allowedTopics = role => Object.keys(TOPICS).filter(t => roleSatisfies(role, TOPICS[t].gate));

const inRange = (from, to) => ({ gte: from, lte: to });
const sum = (rows, pick) => rows.reduce((s, r) => s + (Number(pick(r)) || 0), 0);

async function loadPeriod(db, { from, to }, today) {
  const [trips, expenses, payments, runs, salaryEntries, staff] = await Promise.all([
    loadTrips(db, { from, to, take: 20000 }),
    db.expense.findMany({ where: { date: inRange(from, to) }, select: { id: true, date: true, amt: true, type: true, cat: true, desc: true }, orderBy: [{ date: 'desc' }, { id: 'desc' }] }),
    db.payment.findMany({
      where: { date: inRange(from, to) },
      select: { date: true, amount: true, partyType: true, bank: true, method: true, client: { select: { name: true } }, vendor: { select: { name: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    db.payrollRun.findMany({ select: { month: true, date: true, gross: true, net: true } }),
    db.expense.findMany({ where: { cat: 'Salaries' }, select: { date: true, cat: true, desc: true, amt: true, type: true } }),
    db.staff.findMany({ where: { status: { not: 'Deleted' } }, select: { id: true, salary: true, status: true, joinDate: true } }),
  ]);
  const due = salariesDue({ staff, payroll: runs, expenses: salaryEntries, trips: trips.trips, from, to, today });
  const done = summarizeTrips(trips.trips);
  const received = payments.filter(p => p.partyType === 'client');
  const vendorPaid = payments.filter(p => p.partyType === 'vendor');
  const out = expenses.filter(e => e.type !== 'in');
  const otherIn = expenses.filter(e => e.type === 'in');
  return {
    trips: trips.trips, truncated: trips.truncated, done, expenses, out, otherIn, received, vendorPaid,
    receivedTotal: sum(received, p => p.amount), vendorTotal: sum(vendorPaid, p => p.amount),
    outTotal: sum(out, e => e.amt), otherInTotal: sum(otherIn, e => e.amt),
    // A salary belongs to the month the staff worked, not to the day it was paid.
    company: companyProfit({ tripProfit: done.netProfit, payroll: runs, expenses: [...expenses.filter(e => e.cat !== 'Salaries'), ...salaryEntries], due, inPeriod: d => d >= from && d <= to }), due,
  };
}

const money = (id, value, extra) => ({ id, kind: 'money', value: Math.round(value || 0), ...extra });
const count = (id, value, extra) => ({ id, kind: 'count', value: value || 0, ...extra });
const text = (v, n = 60) => untrustedText(v, n);
const byCategory = rows => {
  const map = new Map();
  for (const e of rows) map.set(e.cat || 'Other', (map.get(e.cat || 'Other') || 0) + (e.amt || 0));
  return [...map].sort((a, b) => b[1] - a[1]);
};
const LIMIT = 50;

const tripRows = trips => ({
  id: 'trips', columns: ['date', 'client', 'vehicle', 'status', 'freight'], total: trips.length,
  rows: trips.slice(0, LIMIT).map(t => [t.date, text(t.client.split(',')[0], 40), text(t.vehicle, 20), t.status, t.cFreight]),
});
const paymentRows = (id, rows, who) => ({
  id, columns: ['date', 'party', 'bank', 'amount'], total: rows.length,
  rows: rows.slice(0, LIMIT).map(p => [p.date, text(p[who]?.name?.split(',')[0], 40), text(p.bank || p.method, 30), p.amount]),
});
const expenseRows = rows => ({
  id: 'entries', columns: ['date', 'category', 'detail', 'amount'], total: rows.length,
  rows: rows.slice(0, LIMIT).map(e => [e.date, text(e.cat, 40), text(e.desc, 60), e.amt]),
});
const categoryRows = rows => ({ id: 'categories', columns: ['category', 'amount'], total: rows.length, rows: rows.map(([c, v]) => [text(c, 40), v]) });

export async function quickReport(prisma, { topic, from, to, heads, office, tripStatus, role, today }) {
  const spec = TOPICS[topic];
  if (!spec) return { ok: false, error: 'unknown_topic' };
  if (!roleSatisfies(role, spec.gate)) return { ok: false, error: 'forbidden', topic };
  const db = readOnlyPrisma(prisma);
  const base = { ok: true, topic, page: spec.page, from, to, cards: [], tables: [] };
  const financial = roleSatisfies(role, 'financial');
  const accounts = roleSatisfies(role, 'accounts');

  if (['receivables', 'payables', 'assets', 'staff', 'cash'].includes(topic)) {
    base.asOf = topic === 'cash' ? to : today;
    if (topic === 'assets') {
      const r = assetReport(await loadAssets(db), { today, withinDays: 60 });
      const vehicles=r.byCategory.filter(c=>/vehicle|truck|car|motorcycle|trailer|bus|tractor/i.test(c.category));
      base.cards = [count('assetItems', r.items), money('assetCost', r.cost), count('ownedVehicleItems',sum(vehicles,c=>c.items)), money('ownedVehicleCost',sum(vehicles,c=>c.cost)), count('underRepair', r.byStatus['Under repair'], { tone: 'warn' }), count('assetAttention', r.attention.length, { tone: 'warn' }), count('inStore', r.byStatus['In store'])];
      base.tables = [
        { id: 'attention', columns: ['asset', 'status', 'holder', 'due'], total: r.attention.length, rows: r.attention.slice(0, LIMIT).map(a => [a.name, a.status, a.holder, a.due || '']) },
        { id: 'assetTypes', columns: ['category', 'items', 'amount'], total: r.byCategory.length, rows: r.byCategory.map(c => [c.category, { count: c.items }, c.cost]) },
      ];
    } else if (topic === 'staff') {
      const { staff, runs } = await loadStaff(db);
      const s = staffSummary(staff, runs);
      base.cards = [count('people', s.headcount), money('salaryBill', s.monthlySalary), money('advances', s.advancesOutstanding), ...(s.latestPayroll ? [money('lastPayroll', s.latestPayroll.net, { note: s.latestPayroll.month })] : [])];
      base.tables = [{ id: 'departments', columns: ['department', 'people', 'amount'], total: s.byDept.length, rows: s.byDept.map(d => [text(d.dept, 40), { count: d.headcount }, d.salary]) }];
    } else if (topic === 'cash') {
      const [expenses, payments] = await Promise.all([db.expense.findMany({ where: { date: { lte: to } }, select: { date: true, amt: true, type: true } }), db.payment.findMany({ where: { date: { lte: to } }, select: { date: true, amount: true, partyType: true } })]);
      const c = cashPosition({ expenses, payments, asOf: to });
      base.cards = [money('cash', c.position), money('allIn', c.inflows), money('allOut', c.outflows)];
    } else {
      const own = topic === 'receivables';
      const [parties, billed, payments] = await Promise.all([own ? loadClients(db) : loadVendors(db), loadBilledTrips(db), loadPayments(db)]);
      const aged = (own ? ageClients({ clients: parties, trips: billed.trips, payments, today }) : ageVendors({ vendors: parties, trips: billed.trips, payments, today })).sort((a, b) => b.balance - a.balance);
      const total = sum(aged, r => r.balance);
      base.cards = [money(own ? 'receivable' : 'payable', total), count(own ? 'clientsOwing' : 'vendorsOwed', aged.length)];
      if (own) { const b = bucketTotals(aged); base.cards.push(money('over60', (b['61-90'] || 0) + (b['90+'] || 0), { tone: 'warn' })); }
      base.tables = [{ id: own ? 'clients' : 'vendors', columns: ['party', 'days', 'amount'], total: aged.length, rows: aged.slice(0, LIMIT).map(r => [text(r.name.split(',')[0], 40), r.oldestDays == null ? '' : { count: r.oldestDays }, r.balance]) }];
      base.truncated = billed.truncated;
    }
    return base;
  }

  const prevRange = from > '2000-01-01' ? previousWindow(from, to) : null;
  const [now, before] = await Promise.all([loadPeriod(db, { from, to }, today), prevRange ? loadPeriod(db, prevRange, today) : null]);
  if (prevRange) base.previous = prevRange;
  const was = pick => (before ? { prev: Math.round(pick(before) || 0) } : {});
  base.truncated = now.truncated;
  const T = {
    trips: () => count('trips', now.done.tripCount, was(b => b.done.tripCount)),
    completed: () => count('completed', now.done.completedCount),
    revenue: () => money('revenue', now.done.revenue, was(b => b.done.revenue)),
    tripProfit: () => money('tripProfit', now.done.netProfit, was(b => b.done.netProfit)),
    expected: () => money('expected', now.done.expectedProfit),
    received: () => money('received', now.receivedTotal, was(b => b.receivedTotal)),
    vendorPaid: () => money('vendorPaid', now.vendorTotal, was(b => b.vendorTotal)),
    expenses: () => money('expenses', now.outTotal, was(b => b.outTotal)),
    office: () => money('office', now.company.office, was(b => b.company.office)),
    company: () => money('companyProfit', now.company.net, was(b => b.company.net)),
  };
  if (topic === 'overview') {
    base.cards = [T.trips(), T.revenue(), ...(financial ? [T.received(), T.vendorPaid(), T.expenses(), T.office()] : []), T.tripProfit(), ...(accounts ? [T.company()] : [])];
    base.tables = [...(financial ? [categoryRows(byCategory(now.out))] : []), tripRows(now.trips)];
    if (financial) base.tables.push(paymentRows('receipts', now.received, 'client'), paymentRows('payments', now.vendorPaid, 'vendor'));
  } else if (topic === 'trips') {
    const rows=tripStatus?now.trips.filter(t=>t.status===tripStatus):now.trips;
    base.cards = tripStatus?[count('trips',rows.length)]:[T.trips(), T.completed(), T.revenue(), T.tripProfit(), T.expected()];
    base.tables = [{ id: 'statuses', columns: ['status', 'trips'], total: 0, rows: tripStatus?[[tripStatus,{count:rows.length}]]:Object.entries(now.done.byStatus).map(([s, n]) => [s, { count: n }]) }, tripRows(rows)];
  } else if (topic === 'expenses') {
    const wanted = heads || (office ? [...OFFICE_EXPENSES, 'Office Maintenance & Repairs'] : null);
    const rows = wanted ? now.out.filter(e => wanted.includes(e.cat)) : now.out;
    const old = before ? (wanted ? before.out.filter(e => wanted.includes(e.cat)) : before.out) : [];
    const total = money(wanted ? (heads ? 'headTotal' : 'officePaid') : 'expenses', sum(rows, e => e.amt), { ...(before ? { prev: sum(old, e => e.amt) } : {}), ...(heads ? { note: heads.join(', ') } : {}) });
    const direct = now.out.filter(e => DIRECTOR_PAY.includes(e.cat));
    const assetCash = sum(rows.filter(e => e.cat === INSTALLMENT_HEAD), e => e.amt);
    base.cards = [total, count('entries', rows.length), ...(!wanted ? [
      money('otherCash', sum(rows, e => e.amt) - assetCash), money('assetCash', assetCash),
      T.office(), money('directors', sum(direct, e => e.amt))] : [])];
    base.tables = [categoryRows(byCategory(rows)), expenseRows(rows)];
    base.page = 'expenses';
  } else if (topic === 'received') {
    base.cards = [T.received(), count('receiptCount', now.received.length), ...(now.otherInTotal ? [money('otherIn', now.otherInTotal)] : [])];
    base.tables = [paymentRows('receipts', now.received, 'client')];
  } else if (topic === 'paid') {
    base.cards = [money('paidTotal', now.vendorTotal + now.outTotal, was(b => b.vendorTotal + b.outTotal)), T.vendorPaid(), T.expenses()];
    base.tables = [paymentRows('payments', now.vendorPaid, 'vendor'), categoryRows(byCategory(now.out))];
  } else if (topic === 'profit') {
    const c = now.company;
    base.cards = [T.company(), T.tripProfit(), money('salaries', c.salaries), money('directors', c.directors), money('office', c.office), money('beforeAssets', c.net + c.loans), money('loans', c.loans), T.expected()];
    base.tables = [{ id: 'profitSteps', columns: ['line', 'amount'], total: 0, rows: [[{ key: 'tripProfit' }, c.tripProfit], [{ key: 'salaries' }, -c.salaries], [{ key: 'directors' }, -c.directors], [{ key: 'office' }, -c.office], ...(c.loans ? [[{ key: 'loans' }, -c.loans]] : []), [{ key: 'companyProfit' }, c.net]] }];
    if (now.due.length) { base.warning = 'missingPayroll'; base.missingPayroll = now.due; }
    else if (!c.runs && !c.manualSalaries) base.warning = 'noPayroll';
  }
  return base;
}

/** One client or vendor by name: balance, last payment and trips. */
export async function partyReport(prisma, { name, role, today, range }) {
  if (!roleSatisfies(role, 'financial')) return { ok: false, error: 'forbidden' };
  const db = readOnlyPrisma(prisma);
  const wanted = untrustedText(name, 80).toLowerCase();
  if (wanted.length < 3) return { ok: false, error: 'not_found' };
  const [clients, vendors] = await Promise.all([loadClients(db), loadVendors(db)]);
  const hits = [...clients.map(p => ({ ...p, kind: 'client' })), ...vendors.map(p => ({ ...p, kind: 'vendor' }))].filter(p => p.name.toLowerCase().includes(wanted));
  if (!hits.length) return { ok: false, error: 'not_found' };
  if (hits.length > 1 && !hits.some(h => h.name.toLowerCase() === wanted)) return { ok: false, error: 'several', names: hits.slice(0, 8).map(h => h.name) };
  const party = hits.find(h => h.name.toLowerCase() === wanted) || hits[0];
  const own = party.kind === 'client';
  const key = own ? 'clientId' : 'vendorId';
  if (range?.from && range?.to) {
    const date = inRange(range.from,range.to);
    const [payments,trips] = await Promise.all([
      db.payment.findMany({where:{partyType:party.kind,[key]:party.id,date},select:{date:true,amount:true,bank:true,method:true},orderBy:{date:'desc'}}),
      db.trip.count({where:{[key]:party.id,date}})
    ]);
    return {ok:true,topic:'party',page:own?'clients':'vendors',party:untrustedText(party.name,80),from:range.from,to:range.to,
      cards:[money(own?'received':'vendorPaid',sum(payments,p=>p.amount)),count('trips',trips),count('receiptCount',payments.length)],
      tables:[{id:own?'receipts':'payments',columns:['date','bank','amount'],total:payments.length,rows:payments.slice(0,LIMIT).map(p=>[p.date,text(p.bank||p.method,30),p.amount])}]};
  }
  const [billed, payments, trips] = await Promise.all([
    loadBilledTrips(db),
    db.payment.findMany({ where: { partyType: party.kind, [key]: party.id }, select: { date: true, amount: true, bank: true, method: true, clientId: true, vendorId: true, partyType: true }, orderBy: { date: 'desc' } }),
    db.trip.count({ where: { [key]: party.id } }),
  ]);
  const mine = own ? billed.trips.filter(t => t.client === party.name) : billed.trips.filter(t => t.broker === party.name);
  const aged = own ? ageClients({ clients: [party], trips: mine, payments, today }) : ageVendors({ vendors: [party], trips: mine, payments, today });
  const { computeClientBalance, computeVendorBalance } = await import('../balances.js');
  const balance = own ? computeClientBalance(party, mine, payments) : computeVendorBalance(party, mine, payments);
  return {
    ok: true, topic: 'party', page: own ? 'clients' : 'vendors', asOf: today, party: untrustedText(party.name, 80),
    cards: [money(own ? 'partyOwes' : 'partyOwed', balance), count('trips', trips), ...(payments[0] ? [money('lastPayment', payments[0].amount, { note: payments[0].date })] : []), ...(aged[0]?.oldestDays != null ? [count('oldestDays', aged[0].oldestDays)] : [])],
    tables: [{ id: own ? 'receipts' : 'payments', columns: ['date', 'bank', 'amount'], total: payments.length, rows: payments.slice(0, LIMIT).map(p => [p.date, text(p.bank || p.method, 30), p.amount]) }],
  };
}

const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ur: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
};
const PERIOD = {
  en: { today: 'Today', yesterday: 'Yesterday', month: 'This month', lastmonth: 'Last month', year: 'This year', lastyear: 'Last year', all: 'All time' },
  ur: { today: 'آج', yesterday: 'گزشتہ روز', month: 'اس مہینے', lastmonth: 'پچھلے مہینے', year: 'اس سال', lastyear: 'پچھلے سال', all: 'شروع سے اب تک' },
};

export function periodLabel({ preset, from, to }, lang) {
  const named = PERIOD[lang === 'ur' ? 'ur' : 'en'][preset];
  if (named) return named;
  const days = String(preset || '').match(/^(\d+)d$/);
  if (preset === '365d') return lang === 'ur' ? 'پچھلا ایک سال' : 'Last 1 year';
  if (days) return lang === 'ur' ? `پچھلے ${days[1]} دن` : `Last ${days[1]} days`;
  if (!from || !to) return '';
  const [y, m] = String(from).split('-').map(Number);
  // A whole calendar month reads as its name.
  if (from === `${from.slice(0, 7)}-01` && to === new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)) return `${MONTHS[lang === 'ur' ? 'ur' : 'en'][m - 1]} ${y}`;
  const day = d => `${Number(d.slice(8))} ${MONTHS[lang === 'ur' ? 'ur' : 'en'][Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
  return from === to ? day(from) : lang === 'ur' ? `${day(from)} سے ${day(to)} تک` : `${day(from)} to ${day(to)}`;
}

/** A short spoken-style answer built from the same cards the screen shows. */
export function sentence(report, { lang, preset }) {
  const ur = lang === 'ur';
  if (!report.ok) {
    if (report.error === 'forbidden') return ur ? 'آپ کے لاگ ان کو یہ معلومات دیکھنے کی اجازت نہیں ہے۔' : 'This login cannot see that report.';
    if (report.error === 'several') return ur ? `اس نام کے کئی کھاتے ہیں: ${report.names.join('، ')}۔ پورا نام لکھیں۔` : `Several accounts match: ${report.names.join('; ')}. Use the full name.`;
    return ur ? 'اس نام کا کوئی کھاتہ نہیں ملا۔' : 'No account with that name was found.';
  }
  const label = ur ? UR : EN;
  const amount = c => (c.kind === 'money' ? (ur ? `${pkr(c.value).replace('Rs ', '')} روپے` : pkr(c.value)) : String(c.value));
  const lead = report.asOf ? (ur ? `${report.party ? `${report.party}، ` : ''}${report.asOf} تک` : `${report.party ? `${report.party}, ` : ''}as of ${report.asOf}`) : periodLabel({ preset, from: report.from, to: report.to }, lang);
  const parts = report.cards.slice(0, report.topic === 'overview' ? 8 : 4).map(c => `${label[c.id] || c.id} ${amount(c)}`);
  const missing = report.warning === 'missingPayroll' ? payrollNote(report.missingPayroll, lang) : '';
  const note = missing ? ` ${missing}`
    : report.warning === 'noPayroll' ? (ur ? ' اس مدت میں کوئی پے رول درج نہیں، اس لیے تنخواہ نہیں کٹی۔' : ' No payroll is recorded in this period, so no salaries are subtracted.') : '';
  return `${lead}: ${parts.join(ur ? '، ' : ', ')}${ur ? '۔' : '.'}${note}`;
}
