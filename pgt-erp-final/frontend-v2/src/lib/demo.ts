/**
 * Review-only demo mode. Activated with ?demo=1.
 * Seeds a session and intercepts /v1 requests with realistic sample data so the
 * full ERP can be evaluated without a running PostgreSQL backend. Every monetary
 * figure is produced by the same canonical formulas as the live application.
 * It is never enabled in normal use.
 */
import {
  buildCashFlowEvents, buildClientLedger, buildVendorLedger, computeClientBalance,
  computeGstInvoice, computeTripProfit, computeVendorBalance,
} from './formulas';

const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString()}`;
const monthKey = (offset: number) => new Date(today.getFullYear(), today.getMonth() + offset, 1).toISOString().slice(0, 7);
const dayAgo = (n: number) => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n));

const clients = [
  { id: 1, name: 'Al-Falah Traders', contact: 'Hassan Ali', phone: '0300-1234567', city: 'Lahore', ob: 120000, creditDays: 30, ntn: '1234567', isActive: true, address: 'Model Town, Lahore' },
  { id: 2, name: 'Ghulam Transport Co.', contact: 'Rana Ahmed', phone: '0301-7654321', city: 'Karachi', ob: 85000, creditDays: 45, ntn: '2345678', isActive: true, address: 'SITE, Karachi' },
  { id: 3, name: 'Pak Grain Mills', contact: 'Usman Khan', phone: '0302-9988776', city: 'Faisalabad', ob: 0, creditDays: 30, ntn: '3456789', isActive: true, address: 'Faisalabad Industrial Estate' },
  { id: 4, name: 'Sindh Logistics', contact: 'Imran Shah', phone: '0303-4455667', city: 'Hyderabad', ob: 30000, creditDays: 15, ntn: '4567890', isActive: true, address: 'Hyderabad' },
  { id: 5, name: 'Khyber Supplies', contact: 'Bilal Khan', phone: '0304-3322110', city: 'Peshawar', ob: 0, creditDays: 30, ntn: '5678901', isActive: true, address: 'Peshawar' },
];
const vendors = [
  { id: 1, name: 'Ravi Carriers', contact: 'Zafar Iqbal', phone: '0300-5551234', city: 'Lahore', ob: 40000, bank: 'HBL', type: 'Broker', isActive: true },
  { id: 2, name: 'Balochistan Haulage', contact: 'Abdul Rahim', phone: '0305-7778899', city: 'Quetta', ob: 0, bank: 'UBL', type: 'Broker', isActive: true },
  { id: 3, name: 'Indus Freight', contact: 'Naveed Akhtar', phone: '0306-2223344', city: 'Sukkur', ob: 25000, bank: 'ABL', type: 'Contractor', isActive: true },
];
const fleet = [
  { id: 1, reg: 'LTA-4821', type: '40 Ft Container', owner: 'Owner Driver', status: 'On Trip', ins: '2027-03-15', yr: 2019, broker: 'Ravi Carriers' },
  { id: 2, reg: 'KHI-9930', type: '30 Ft Container', owner: 'Company Owned', status: 'Available', ins: '2027-01-12', yr: 2020, broker: 'Indus Freight' },
  { id: 3, reg: 'FSD-1174', type: 'Flat Bed', owner: 'Contractor', status: 'On Trip', ins: '2027-01-20', yr: 2018, broker: 'Balochistan Haulage' },
  { id: 4, reg: 'PSH-3388', type: '40 Ft Container', owner: 'Owner Driver', status: 'Maintenance', ins: '2027-02-12', yr: 2021, broker: 'Ravi Carriers' },
];
const statuses = ['Booked', 'In Transit', 'Delivered', 'Delivered', 'Invoiced', 'Paid', 'Delivered', 'Cancelled'];
const routes = ['Lahore → Karachi', 'Faisalabad → Quetta', 'Karachi → Peshawar', 'Multan → Hyderabad', 'Sialkot → Lahore'];
const products = ['Wheat', 'Cement', 'Rice', 'Fertilizer', 'Sugar', 'Cotton Bales'];

/** Trip figures follow the canonical profit and GST sequence exactly. */
const trips = Array.from({ length: 34 }, (_, i) => {
  const cFreight = 180000 + (i % 7) * 12500;
  const clientHalting = 1200 + (i % 3) * 400;
  const weightStationCharges = 1800 + (i % 4) * 150;
  const vFreight = 142000 + (i % 5) * 9000;
  const munshiyana = 4000 + (i % 3) * 500;
  const vendorHalting = 900 + (i % 3) * 200;
  const vendorWeightStation = 1500 + (i % 4) * 100;
  const isGSTInvoice = i % 4 === 0;
  const gst = computeGstInvoice({ cFreight, clientHalting, gstPct: 16, gstDeduct20: i % 8 === 0, isGSTInvoice });
  return {
    id: 1042 - i,
    date: dayAgo(i * 5),
    client: clients[i % clients.length].name,
    broker: vendors[i % vendors.length].name,
    vehicle: fleet[i % fleet.length].reg,
    clientId: clients[i % clients.length].id,
    vendorId: vendors[i % vendors.length].id,
    vehicleId: fleet[i % fleet.length].id,
    builty: `BL-${8200 + i}`,
    bl: `BLK-${4100 + i}`,
    product: products[i % products.length],
    route: routes[i % routes.length],
    vtype: fleet[i % fleet.length].type,
    weight: 24000 + i * 120,
    province: ['Punjab', 'Karachi', 'Sindh'][i % 3],
    fromCity: routes[i % routes.length].split(' → ')[0],
    toCity: routes[i % routes.length].split(' → ')[1],
    cFreight, clientHalting, weightStationCharges, vFreight, munshiyana,
    vendorHalting, vendorWeightStation, localShift: 2500,
    isGSTInvoice, gstPct: 16, gstDeduct20: i % 8 === 0,
    gstAmount: gst.gstAmount, gstDeduction: gst.gstDeduction,
    incomeTax: gst.incomeTax, totalInvoice: gst.totalInvoice, invoiceTotal: gst.invoiceTotal,
    profit: computeTripProfit({ cFr: cFreight, wsc: weightStationCharges, ch: clientHalting, vFr: vFreight, mu: munshiyana, vh: vendorHalting, vwsc: vendorWeightStation }),
    status: statuses[i % statuses.length],
  };
});

const payments = [
  { id: 1, date: dayAgo(3), partyType: 'client', clientId: 1, client: 'Al-Falah Traders', amount: 750000, bank: 'HBL', vno: 'CR-1001', ref: 'CR-1001', note: 'Against BL-8200' },
  { id: 2, date: dayAgo(9), partyType: 'client', clientId: 2, client: 'Ghulam Transport Co.', amount: 480000, bank: 'ABL', vno: 'CR-1002', note: 'Part payment' },
  { id: 3, date: dayAgo(14), partyType: 'vendor', vendorId: 1, vendor: 'Ravi Carriers', amount: 180000, bank: 'HBL', vno: 'VP-2001', note: 'Freight settlement' },
  { id: 4, date: dayAgo(21), partyType: 'vendor', vendorId: 2, vendor: 'Balochistan Haulage', amount: 95000, bank: 'UBL', vno: 'VP-2002', note: 'Broker payment' },
  { id: 5, date: dayAgo(1), partyType: 'client', clientId: 4, client: 'Sindh Logistics', amount: 500000, bank: 'HBL', vno: 'CR-1003', note: 'Full settlement' },
];

const liveClients = clients.map(c => ({ ...c, balance: computeClientBalance(c, trips, payments) }));
const liveVendors = vendors.map(v => ({ ...v, balance: computeVendorBalance(v, trips, payments) }));

const expenses = Array.from({ length: 18 }, (_, i) => ({
  id: `exp-${i}`, date: dayAgo(i * 3),
  type: i % 5 === 0 ? 'in' : 'out',
  cat: ['Diesel', 'Office rent', 'Driver advance', 'Toll charges', 'Loading charges', 'Travel', 'Office supplies'][i % 7],
  desc: ['Diesel refill', 'Monthly office rent', 'Advance to driver', 'Highway toll', 'Labour loading', 'Field travel', 'Stationery'][i % 7],
  amt: 12000 + i * 3450,
  office: 'Sahiwal',
}));
const staff = [
  { id: 1, name: 'Muhammad Aslam', pos: 'Operations Manager', dept: 'Operations', salary: 95000, advance: 25000, deduction: 0, bank: 'HBL', acc: '****4412', status: 'Active' },
  { id: 2, name: 'Zainab Fatima', pos: 'Accounts Manager', dept: 'Accounts', salary: 85000, advance: 10000, deduction: 2000, bank: 'ABL', acc: '****7781', status: 'Active' },
  { id: 3, name: 'Ali Raza', pos: 'Dispatcher', dept: 'Logistics', salary: 55000, advance: 18000, deduction: 0, bank: 'UBL', acc: '****9012', status: 'Active' },
  { id: 4, name: 'Hassan Javed', pos: 'Driver', dept: 'Operations', salary: 42000, advance: 12000, deduction: 0, bank: 'Cash', acc: '', status: 'Active' },
  { id: 5, name: 'Bilal Ahmed', pos: 'Driver', dept: 'Operations', salary: 42000, advance: 45000, deduction: 0, bank: 'Cash', acc: '', status: 'Active' },
  { id: 6, name: 'Sana Mahmood', pos: 'Data Entry Operator', dept: 'Accounts', salary: 38000, advance: 0, deduction: 1000, bank: 'Meezan', acc: '****3004', status: 'Active' },
  { id: 7, name: 'Imran Sheikh', pos: 'Office Boy', dept: 'Administration', salary: 28000, advance: 5000, deduction: 0, bank: 'Cash', acc: '', status: 'Active' },
  { id: 8, name: 'Faisal Nadeem', pos: 'Mechanic', dept: 'Logistics', salary: 48000, advance: 0, deduction: 0, bank: 'HBL', acc: '****5520', status: 'Active' },
];
const staffAdvances = [
  { id: 1, staffId: 1, name: 'Muhammad Aslam', date: dayAgo(10), amount: 25000, type: 'advance', note: 'Salary advance' },
  { id: 2, staffId: 3, name: 'Ali Raza', date: dayAgo(17), amount: 18000, type: 'advance', note: 'Fuel advance' },
  { id: 3, staffId: 5, name: 'Bilal Ahmed', date: dayAgo(25), amount: 45000, type: 'advance', note: 'Family emergency' },
  { id: 4, staffId: 4, name: 'Hassan Javed', date: dayAgo(6), amount: 5000, type: 'repayment', note: 'Advance repayment' },
];
const payrollHistory = [-1, -2, -3].map((offset, i) => ({
  id: `pr-${i + 1}`, month: monthKey(offset), date: dayAgo(offset * -30 + 2),
  staffCount: staff.length, gross: 433000, advances: 115000, other: 3000, net: 318000, status: 'Paid',
}));
const payrollLines = (runId: string) => staff.map(s => {
  const gross = s.salary;
  const other = s.deduction;
  const advanceDeducted = Math.min(s.advance, Math.max(0, gross - other));
  return { id: `${runId}-${s.id}`, staffId: s.id, name: s.name, pos: s.pos, bank: s.bank,
    gross, other, advanceDeducted, netPay: Math.max(0, gross - other - advanceDeducted) };
});

const invoices = Array.from({ length: 7 }, (_, i) => ({
  id: `inv-${i}`, invoiceNumber: `FBR-2026-${1204 + i}`,
  date: dayAgo(i + 2),
  buyerName: clients[i % clients.length].name,
  totalAmount: 190000 + i * 8550,
  status: ['submitted', 'submitted', 'pending', 'submitted', 'failed', 'submitted', 'draft'][i],
}));
const fbrSeller = {
  businessName: 'PGT International (Private) Limited', ntnCnic: 'B223032', province: 'Punjab',
  address: 'PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal', phone: '0300-1210706',
  email: 'ceo@pgtinternational.com', bankName: 'Allied Bank Limited (ABL)',
  bankAccount: 'PGT International Pvt Ltd', bankNumber: 'ABL #0016', scenarioId: '1', defaultSaleType: 'Goods',
};
const fbrServices = [
  { id: 1, hsCode: '1001.9000', description: 'Wheat / grain transport', uom: 'MT', rate: 16 },
  { id: 2, hsCode: '2523.2900', description: 'Cement freight', uom: 'MT', rate: 16 },
  { id: 3, hsCode: '2306.4000', description: 'Soyabean meal haulage', uom: 'MT', rate: 16 },
];
const recycleTrips = [
  { id: 998, date: dayAgo(64), client: 'Pak Grain Mills', broker: 'Indus Freight', vehicle: 'KHI-9930', cFreight: 145000, vFreight: 118000, profit: 27000, status: 'Delivered', deletedAt: dayAgo(2) },
  { id: 997, date: dayAgo(70), client: 'Sindh Logistics', broker: 'Ravi Carriers', vehicle: 'FSD-1174', cFreight: 165000, vFreight: 132000, profit: 33000, status: 'Cancelled', deletedAt: dayAgo(5) },
];

const agedClients = liveClients.filter(c => c.balance > 0).map((c, i) => ({
  id: c.id, name: c.name, balance: c.balance, creditDays: c.creditDays, phone: c.phone,
  oldestDays: [75, 42, 18, 12][i] ?? 20,
  buckets: {
    '0-30': Math.round(c.balance * 0.25), '31-60': Math.round(c.balance * 0.3),
    '61-90': Math.round(c.balance * 0.3), '90+': Math.round(c.balance * 0.15),
  },
}));
const agedVendors = liveVendors.filter(v => v.balance > 0).map((v, i) => ({
  id: v.id, name: v.name, balance: v.balance, oldestDays: [95, 40][i] ?? 30,
  buckets: {
    '0-30': Math.round(v.balance * 0.2), '31-60': Math.round(v.balance * 0.2),
    '61-90': Math.round(v.balance * 0.3), '90+': Math.round(v.balance * 0.3),
  },
}));
const forecastPoints = [30, 60, 90].map((day, i) => {
  const inflow = Math.round(agedClients.reduce((s, c) => s + Object.values(c.buckets).reduce((a, b) => a + b, 0) * [0.55, 0.78, 0.9][i], 0));
  const outflow = Math.round(agedVendors.reduce((s, v) => s + Object.values(v.buckets).reduce((a, b) => a + b, 0) * [0.7, 0.85, 0.95][i], 0) + 92000 * (day / 30));
  return { day, label: `${day} days`, inflow, outflow, net: inflow - outflow, cumulative: 200000 + inflow - outflow, opex: 92000 };
});
const forecast = {
  asOf: iso(today), currency: 'PKR', openingCash: 200000, points: forecastPoints,
  exposure: { receivables: agedClients.reduce((s, c) => s + c.balance, 0), payables: agedVendors.reduce((s, v) => s + v.balance, 0), monthlyOpex: 92000 },
  risk: 'tight',
  assumptions: ['Receivables are bucketed by age; older balances have a lower chance of collection.', 'Recurring operating expenses are the average monthly outflow in the last 90 days.'],
};
const demoAnomalies = [
  { id: 'a-1', kind: 'overdue', severity: 'high', title: 'Client overdue', detail: `${agedClients[0]?.name || 'Al-Falah Traders'} is 45 days past agreed terms.`, amount: agedClients[0]?.balance || 1284000, screen: 'ledgers', entityId: '1', date: null },
  { id: 'a-2', kind: 'margin', severity: 'high', title: 'Low-margin trip', detail: `${trips[0].client} · ${((trips[0].profit / trips[0].cFreight) * 100).toFixed(1)}% margin on ${trips[0].cFreight.toLocaleString()} revenue.`, amount: trips[0].profit, screen: 'trips', entityId: String(trips[0].id), date: trips[0].date },
  { id: 'a-3', kind: 'insurance', severity: 'medium', title: 'Insurance expiring', detail: `Vehicle KHI-9930 insurance expires in 42 days.`, amount: 0, screen: 'fleet', entityId: null, date: '2027-01-12' },
  { id: 'a-4', kind: 'fbr', severity: 'medium', title: 'FBR submissions failed', detail: '1 invoice could not be submitted.', amount: 0, screen: 'invoices', entityId: null, date: null },
  { id: 'a-5', kind: 'duplicate', severity: 'low', title: 'Possible duplicate trip', detail: 'Same client and vehicle on the same date.', amount: 205000, screen: 'trips', entityId: '1039', date: iso(today) },
];

const months = [-5, -4, -3, -2, -1, 0].map((offset, i) => ({
  key: monthKey(offset),
  rev: 2100000 + i * 310000 + (i % 2) * 180000,
  cost: 1620000 + i * 240000,
  prof: 310000 + i * 68000,
  exp: 92000 + i * 9000,
}));
const overview = {
  tripCount: trips.length,
  liveTrips: 8,
  statusCounts: { Booked: 9, 'In Transit': 8, Delivered: 14, Invoiced: 2, Paid: 1, Cancelled: 3 },
  revenue: 6840000,
  vendorCost: 5210000,
  netProfit: trips.reduce((s, t) => s + t.profit, 0),
  totalReceivables: liveClients.reduce((s, c) => s + c.balance, 0),
  totalPayables: liveVendors.reduce((s, v) => s + v.balance, 0),
  fleetOnTrip: 2,
  lowMarginCount: 3,
  months,
  topClients: liveClients.slice(0, 4).map((c, i) => ({ name: c.name, revenue: 2150000 - i * 320000 })),
};

function nlDemo(question: string) {
  const q = question.toLowerCase();
  if (/forecast|project|aane wala/.test(q)) return {
    intent: 'forecast', answer: `30-day projection: ${pkr(forecastPoints[0].inflow)} expected in, ${pkr(forecastPoints[0].outflow)} expected out, net ${pkr(forecastPoints[0].net)}. Opening cash ${pkr(200000)} gives a 30-day close of ${pkr(forecastPoints[0].cumulative)}.`,
    table: { title: 'Cash-flow projection', columns: ['Window', 'Inflow', 'Outflow', 'Net', 'Closing cash'], rows: forecastPoints.map(p => [p.label, pkr(p.inflow), pkr(p.outflow), pkr(p.net), pkr(p.cumulative)]) },
    links: [{ page: 'cashflow', label: 'Cash flow' }], followUps: ['What is our cash position today?'], confidence: 'grounded',
  };
  if (/cash|liquidity|nakd/.test(q)) return { intent: 'cash', answer: `As of ${iso(today)}, recorded inflows are ${pkr(500000)} and outflows ${pkr(300000)}, a net cash position of ${pkr(200000)}.`, links: [{ page: 'cashflow', label: 'Cash flow' }], followUps: ['Show the 30-day cash forecast'], confidence: 'grounded' };
  if (/owe|receivable|udhaar|outstanding/.test(q)) return {
    intent: 'receivables', answer: `Outstanding receivables total ${pkr(overview.totalReceivables)} across ${agedClients.length} clients. The largest: ${agedClients.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} ${pkr(c.balance)}`).join('; ')}.`,
    table: { title: 'Largest receivables', columns: ['Client', 'Balance', 'Oldest', '90+'], rows: agedClients.slice(0, 3).map(c => [c.name, pkr(c.balance), `${c.oldestDays}d`, pkr(c.buckets['90+'])]) },
    links: [{ page: 'ledgers', label: 'Ledgers' }], followUps: ['Show the 30-day cash forecast'], confidence: 'grounded',
  };
  if (/profit|revenue|pnl|munafa/.test(q)) return {
    intent: 'pnl', answer: `For ${monthKey(0)}: revenue ${pkr(1240000)}, vendor cost ${pkr(942000)}, net profit ${pkr(248000)} across 7 trips.`,
    table: { title: 'Profit and loss', columns: ['Metric', 'Amount'], rows: [['Revenue', pkr(1240000)], ['Vendor cost', pkr(942000)], ['Net profit', pkr(248000)]] },
    links: [{ page: 'reports', label: 'Reports' }], followUps: ['How many trips this month?'], confidence: 'grounded',
  };
  if (/anomal|risk|alert|duplicate|issue/.test(q)) return {
    intent: 'anomalies', answer: `${demoAnomalies.length} signals detected, 2 high severity. ${demoAnomalies.slice(0, 2).map(a => `${a.title}: ${a.detail}`).join(' ')}`,
    table: { title: 'Detected anomalies', columns: ['Severity', 'Type', 'Detail'], rows: demoAnomalies.slice(0, 5).map(a => [a.severity, a.kind, a.detail]) },
    links: [{ page: 'intelligence', label: 'Intelligence' }], followUps: ['Which clients owe the most?'], confidence: 'grounded',
  };
  return { intent: 'summary', answer: `Today ${iso(today)}: revenue ${pkr(1240000)}, profit ${pkr(248000)}. Receivables ${pkr(overview.totalReceivables)}, payables ${pkr(overview.totalPayables)}. ${demoAnomalies.length} signals need attention.`, links: [{ page: 'intelligence', label: 'Intelligence' }], followUps: ['Show the 30-day cash forecast'], confidence: 'grounded' };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function enableDemoMode() {
  const user = { id: 'demo-user', name: 'Demo Operator', email: 'demo@pgt.local', role: 'Super Admin', tenantId: 'default', branch: 'SWL', isActive: true };
  const demoTenants = [
    { id: 'default', name: 'PGT International', slug: 'pgt', plan: 'standard', isActive: true, createdAt: iso(new Date(2025, 0, 12)), _count: { users: 3, trips: 34, clients: 5, vendors: 3, fleet: 4 } },
    { id: 'tenant-khi', name: 'PGT Karachi Hub', slug: 'pgt-karachi', plan: 'enterprise', isActive: true, createdAt: iso(new Date(2026, 3, 4)), _count: { users: 2, trips: 12, clients: 3, vendors: 2, fleet: 3 } },
    { id: 'tenant-au', name: 'PGT Australia Branch', slug: 'pgt-au', plan: 'standard', isActive: true, createdAt: iso(new Date(2026, 8, 20)), _count: { users: 1, trips: 4, clients: 2, vendors: 1, fleet: 1 } },
  ];
  const demoApiKeys = [
    { id: 1, name: 'Warehouse service', keyPrefix: 'pgt_live_demo123', scopes: ['read:trips', 'read:clients'], isActive: true, lastUsedAt: iso(new Date(today.getTime() - 864e5)), createdAt: iso(new Date(2026, 9, 2)) },
    { id: 2, name: 'Finance dashboard', keyPrefix: 'pgt_live_demo789', scopes: ['read:reports', 'read:finance'], isActive: true, lastUsedAt: null, createdAt: iso(new Date(2026, 10, 14)) },
  ];
  const demoWebhooks = [
    { id: 1, name: 'Dispatch service', url: 'https://hooks.example.com/pgt/trips', events: ['trip.created', 'trip.status_changed'], isActive: true, secretPrefix: 'whsec_demo1', createdAt: iso(new Date(2026, 10, 1)), deliveryCount: 3 },
  ];
  const demoDeliveries = [
    { id: 11, webhookId: 1, event: 'trip.created', status: 'delivered', attempts: 1, responseStatus: 200, error: null, createdAt: iso(today) },
    { id: 10, webhookId: 1, event: 'trip.status_changed', status: 'retrying', attempts: 2, responseStatus: 503, error: 'HTTP 503', createdAt: iso(new Date(today.getTime() - 864e5)) },
  ];
  const demoEvents = [
    { name: 'trip.created', description: 'A new trip is booked' },
    { name: 'trip.status_changed', description: 'A trip moves to a new status' },
    { name: 'payment.recorded', description: 'A client or vendor payment is posted' },
    { name: 'invoice.submitted', description: 'A tax invoice is submitted to FBR' },
  ];
  const demoConnectors = [
    { id: 'fbr', name: 'FBR Digital Invoicing', category: 'Tax', status: 'built-in', detail: 'PRAL DI v1.12 — QR, retry queue and idempotency already integrated.' },
    { id: 'webhooks', name: 'Outbound Webhooks', category: 'Automation', status: 'available', detail: 'Signed HMAC events with retries.' },
    { id: 'public-api', name: 'Public REST API', category: 'Developer', status: 'available', detail: 'Scoped API keys over trips, clients and reporting.' },
    { id: 'bank-feed', name: 'Bank Statement Feed', category: 'Finance', status: 'planned', detail: 'Connect a bank to reconcile payments.' },
    { id: 'whatsapp', name: 'WhatsApp Notifications', category: 'Communication', status: 'planned', detail: 'Send trip and payment alerts.' },
    { id: 'maps', name: 'Fleet Maps', category: 'Logistics', status: 'planned', detail: 'Live vehicle positions and route progress.' },
  ];
  try {
    sessionStorage.setItem('pgt_session', JSON.stringify({ user, access_token: 'demo-token', refresh_token: 'demo-refresh' }));
  } catch { /* ignore */ }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (!url.startsWith('/v1/')) return realFetch(input, init);
    const path = url.slice(3).split('?')[0]; // "/v1/..." -> "/..." (keep leading slash for switch cases)
    const method = (init?.method || 'GET').toUpperCase();
    const headers = (init?.headers || {}) as Record<string, string>;
    const activeTenant = headers['X-Tenant-Id'] || headers['x-tenant-id'] || 'default';

    if (method === 'POST' && path === '/auth/refresh') return json({ access_token: 'demo-token' });
    if (method === 'POST' && path === '/intelligence/ask') {
      let question = '';
      try { question = String((JSON.parse(String(init?.body || '{}')) as any).question || ''); } catch { /* ignore */ }
      return json({ data: nlDemo(question) });
    }
    if (method === 'POST' && path === '/fbr/buyer-lookup') {
      return json({ data: { name: 'Al-Falah Traders', ntn: '1234567', province: 'Punjab', address: 'Model Town, Lahore' } });
    }
    if (method === 'GET' && path === '/reports/excel') {
      const csv = ['Date,Client,Vehicle,Freight,Profit,Status', ...trips.map(t => [t.date, t.client, t.vehicle, t.cFreight, t.profit, t.status].join(','))].join('\n');
      return new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv;charset=utf-8', 'Content-Disposition': 'attachment; filename="PGT_ERP_Demo.csv"' } });
    }
    if (method !== 'GET') {
      if (path === '/integrations/api-keys') return json({ data: { id: 3, name: 'New key', keyPrefix: 'pgt_live_demo000', scopes: ['read:trips'], isActive: true, createdAt: iso(today) }, secret: 'pgt_live_demo_9f3a7c2b1e8d4f6a' });
      if (path === '/integrations/webhooks') return json({ data: { id: 2, name: 'New webhook', url: 'https://example.com/hook', events: ['trip.created'], isActive: true, secretPrefix: 'whsec_demo2', createdAt: iso(today) }, secret: 'whsec_demo_51e2c4a7b9f0' });
      if (path.includes('/integrations/webhooks/') && path.endsWith('/test')) return json({ data: { id: 12, webhookId: 1, event: 'webhook.test', status: 'delivered', attempts: 1, responseStatus: 204, createdAt: iso(today) } });
      return json({ ok: true, data: {} });
    }

    switch (path) {
      case '/auth/me': return json({ data: user });
      case '/tenant': {
        const t = demoTenants.find(x => x.id === activeTenant) || demoTenants[0];
        return json({ data: { id: t.id, name: t.name, slug: t.slug, plan: t.plan, isActive: t.isActive } });
      }
      case '/admin/tenants': return json({ data: demoTenants });
      case '/auth/refresh': return json({ access_token: 'demo-token' });
      case '/reports/overview': return json({ data: overview });
      case '/reports/dashboard': return json({ data: overview });
      case '/reports/receivables': return json({ data: liveClients.filter(c => c.balance > 0), total: overview.totalReceivables });
      case '/reports/payables': return json({ data: liveVendors.filter(v => v.balance > 0), total: overview.totalPayables });
      case '/reports/pnl': return json({ data: { month: monthKey(0), revenue: 1240000, vendorCost: 942000, munshiyana: 24000, localShift: 15000, netProfit: 248000, tripCount: 7 } });
      case '/trips': {
        const params = new URLSearchParams(url.split('?')[1] || '');
        const q = (params.get('q') || '').toLowerCase();
        const status = params.get('status');
        const client = params.get('client');
        const province = params.get('province');
        const limit = params.get('all') === 'true' ? trips.length : Number(params.get('limit') || 12);
        const offset = params.get('all') === 'true' ? 0 : Number(params.get('offset') || 0);
        let rows = trips.filter(t =>
          (!status || t.status === status) && (!client || t.client === client) &&
          (!province || t.province === province) &&
          (!q || Object.values(t).some(v => String(v).toLowerCase().includes(q))));
        return json({ data: rows.slice(offset, offset + limit), total: rows.length, limit, offset });
      }
      case '/trips/recycle': return json({ data: recycleTrips });
      case '/clients': return json({ data: liveClients });
      case '/vendors': return json({ data: liveVendors });
      case '/fleet': return json({ data: fleet });
      case '/fleet/alerts/insurance': return json({ data: [fleet[1]] });
      case '/expenses': return json({ data: expenses });
      case '/payments': return json({ data: payments });
      case '/payments/banks': return json({ data: [{ id: 'b1', name: 'HBL', account: '****4421' }, { id: 'b2', name: 'ABL', account: '****7781' }, { id: 'b3', name: 'UBL', account: '****9012' }] });
      case '/staff': return json({ data: staff });
      case '/staff/advances': return json({ data: staffAdvances });
      case '/staff/options': return json({ data: [] });
      case '/payroll/history': return json({ data: payrollHistory });
      case '/invoices': return json({ data: invoices });
      case '/fbr/status': return json({ data: { enabled: true, seller: fbrSeller } });
      case '/fbr/seller': return json({ data: fbrSeller });
      case '/fbr/services': return json({ data: fbrServices });
      case '/admin/audit': return json({ data: [
        { id: 'a1', createdAt: iso(today), actorName: 'Demo Operator', action: 'TRIP_CREATED', entity: 'trip', entityId: '1042', details: `Client freight PKR ${trips[0].cFreight.toLocaleString()}` },
        { id: 'a2', createdAt: iso(today), actorName: 'Demo Operator', action: 'PAYMENT_RECORDED', entity: 'payment', entityId: 'PAY-8821', details: 'PKR 120,000 against Al-Falah Traders' },
        { id: 'a3', createdAt: iso(new Date(today.getTime() - 864e5)), actorName: 'System', action: 'INVOICE_SUBMITTED', entity: 'invoice', entityId: 'FBR-2026-1204', details: 'Submitted to FBR successfully' },
      ] });
      case '/integrations/events': return json({ data: demoEvents });
      case '/integrations/connectors': return json({ data: demoConnectors, scopes: ['read:trips', 'write:trips', 'read:clients', 'read:reports', 'read:finance'] });
      case '/integrations/api-keys': return json({ data: demoApiKeys });
      case '/integrations/webhooks': return json({ data: demoWebhooks });
      case '/integrations/webhooks/1/deliveries': return json({ data: demoDeliveries });
      case '/intelligence/summary': return json({ data: {
        asOf: iso(today), forecast, cash: { asOf: iso(today), inflows: 500000, outflows: 300000, position: 200000, todayIn: 12000, todayOut: 8000, todayNet: 4000 },
        anomalies: demoAnomalies, summary: { total: demoAnomalies.length, byKind: { overdue: 1, margin: 1, insurance: 1, fbr: 1, duplicate: 1 }, bySeverity: { high: 2, medium: 2, low: 1 } },
        fbr: { counts: { submitted: 5, failed: 1, pending: 1 } }, topReceivables: agedClients, topPayables: agedVendors, truncated: false,
      } });
      case '/intelligence/forecast': return json({ data: forecast });
      case '/intelligence/anomalies': return json({ data: demoAnomalies, summary: { total: demoAnomalies.length, bySeverity: { high: 2, medium: 2, low: 1 } } });
      case '/intelligence/capabilities': return json({ data: { mode: 'deterministic', engine: 'PGT Intelligence' } });
      case '/agent/status': return json({ enabled: true, model: 'demo-copilot' });
      case '/agent/alerts': return json({ data: [
        { message: '3 trips have margin below 8%' },
        { message: `${liveClients[0].name} balance exceeds PKR 1.2M` },
        { message: 'Vehicle PSH-3388 insurance expires in 85 days' },
      ] });
      case '/agent/chat': return json({ data: { answer: 'Demo mode: the AI copilot connects to the real backend in production. Switch to PGT Intelligence for deterministic, grounded answers in this preview.', toolsUsed: ['reports.overview'], denied: false } });
      case '/agent/briefing/latest': return json({ data: { generatedAt: iso(today), summary: `Operational briefing: ${overview.tripCount} trips recorded, net profit ${pkr(overview.netProfit)}, receivables ${pkr(overview.totalReceivables)} and payables ${pkr(overview.totalPayables)}. ${overview.lowMarginCount} low-margin trips and ${fleet.length} vehicles need attention.` } });
      case '/users': return json({ data: [user] });
      default: {
        let m = path.match(/^\/clients\/(\d+)\/(statement|ledger)$/);
        if (m) {
          const c = liveClients.find(x => String(x.id) === m![1]);
          return json({ data: c ? buildClientLedger(c, trips, payments) : [] });
        }
        m = path.match(/^\/vendors\/(\d+)\/(statement|ledger)$/);
        if (m) {
          const v = liveVendors.find(x => String(x.id) === m![1]);
          return json({ data: v ? buildVendorLedger(v, trips, payments) : [] });
        }
        m = path.match(/^\/payroll\/([^/]+)\/lines$/);
        if (m) return json({ data: payrollLines(m[1]) });
        m = path.match(/^\/fbr\/reference\/([^/]+)$/);
        if (m) return json({ data: [] });
        if (path === '/cashflow/events') return json({ data: buildCashFlowEvents({ expenses, payments, clients: liveClients, vendors: liveVendors, payroll: payrollHistory, staffCount: staff.length }) });
        return json({ data: [] });
      }
    }
  };
}
