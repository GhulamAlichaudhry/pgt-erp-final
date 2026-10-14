// routes/reports.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate } from '../middleware/auth.js';
import { computeClientBalance, computeVendorBalance } from '../lib/balances.js';
import { withLiveClientBalances, withLiveVendorBalances } from '../lib/syncBalances.js';

const router = Router();
router.use(authenticate);

function flattenTripForExcel(t) {
  return {
    id: t.id, date: t.date,
    client:       t.client?.name  || '',
    broker:       t.vendor?.name  || '',
    vehicle:      t.vehicle?.reg  || '',
    vtype:        t.vtype, builty: t.builty, bl: t.bl,
    product:      t.product, route: t.route, weight: t.weight,
    freightMode:  t.freightMode  || 'lumpSum',
    cRate:        t.cRate        || 0,
    cFreight:     t.cFreight,
    vFreightMode: t.vFreightMode || 'lumpSum',
    vRate:        t.vRate        || 0,
    vFreight:     t.vFreight,
    munshiyana:   t.munshiyana,
    localShift:   t.localShift,
    haltingCharges: t.haltingCharges || 0,
    clientHalting: t.clientHalting || 0,
    vendorHalting: t.vendorHalting || 0,
    weightStationCharges: t.weightStationCharges || 0,
    vendorWeightStation: t.vendorWeightStation || 0,
    province:     t.province || 'Punjab',
    isGSTInvoice: t.isGSTInvoice || false,
    gstPct:       t.gstPct || '16',
    gstDeduct20:  t.gstDeduct20 || false,
    gstAmount:    t.gstAmount || 0,
    gstDeduction: t.gstDeduction || 0,
    totalInvoice: t.totalInvoice || t.cFreight || 0,
    incomeTax:    t.incomeTax || 0,
    invoiceTotal: t.invoiceTotal || t.cFreight || 0,
    profit:       t.profit, status: t.status,
    driverId:     t.driverId || null,
    driverName:   t.driverName || null,
    driverPhone:  t.driverPhone || null,
  };
}

// GET /v1/reports/pnl?month=2026-01
router.get('/pnl', async (req, res, next) => {
  try {
    const month = req.query.month || new Date().toISOString().slice(0,7);
    const trips = await prisma.trip.findMany({
      where: { date: { gte: month + '-01', lte: month + '-31' } }
    });
    const revenue      = trips.reduce((s,t) => s + t.cFreight, 0);
    const vendorCost   = trips.reduce((s,t) => s + t.vFreight, 0);
    const munshiyana   = trips.reduce((s,t) => s + t.munshiyana, 0);
    const localShift   = trips.reduce((s,t) => s + t.localShift, 0);
    const netProfit    = trips.reduce((s,t) => s + t.profit, 0);
    return res.json({ data: { month, revenue, vendorCost, munshiyana, localShift, netProfit, tripCount: trips.length } });
  } catch (e) { next(e); }
});

// GET /v1/reports/receivables — live balances
router.get('/receivables', async (req, res, next) => {
  try {
    const clients = await prisma.client.findMany({ where:{isActive:true}, orderBy:{name:'asc'} });
    const data = await withLiveClientBalances(prisma, clients);
    data.sort((a, b) => (b.balance || 0) - (a.balance || 0));
    const total = data.reduce((s, c) => s + (c.balance || 0), 0);
    return res.json({ data, total });
  } catch (e) { next(e); }
});

// GET /v1/reports/payables — live balances
router.get('/payables', async (req, res, next) => {
  try {
    const vendors = await prisma.vendor.findMany({ where:{isActive:true}, orderBy:{name:'asc'} });
    const data = await withLiveVendorBalances(prisma, vendors);
    data.sort((a, b) => (b.balance || 0) - (a.balance || 0));
    const total = data.reduce((s, v) => s + (v.balance || 0), 0);
    return res.json({ data, total });
  } catch (e) { next(e); }
});

// GET /v1/reports/dashboard — live AR/AP
router.get('/dashboard', async (req, res, next) => {
  try {
    const [tripCount, liveTrips, clientsRaw, vendorsRaw, fleet, trips] = await Promise.all([
      prisma.trip.count(),
      prisma.trip.count({ where: { status: 'In Transit' } }),
      prisma.client.findMany({ where: { isActive: true } }),
      prisma.vendor.findMany({ where: { isActive: true } }),
      prisma.fleet.count(),
      prisma.trip.findMany({ orderBy: { date: 'desc' }, take: 100 }),
    ]);
    const clients = await withLiveClientBalances(prisma, clientsRaw);
    const vendors = await withLiveVendorBalances(prisma, vendorsRaw);
    const revenue   = trips.reduce((s, t) => s + (t.cFreight || 0), 0);
    const netProfit = trips.reduce((s, t) => s + (t.profit || 0), 0);
    return res.json({ data: {
      tripCount, liveTrips, revenue, netProfit,
      totalReceivables: clients.reduce((s, c) => s + (c.balance || 0), 0),
      totalPayables:    vendors.reduce((s, v) => s + (v.balance || 0), 0),
      fleetCount: fleet,
    }});
  } catch (e) { next(e); }
});


// GET /v1/reports/excel  — Full Python xlsxwriter workbook
router.get('/excel', async (req, res, next) => {
  try {
    const { spawn } = await import('child_process');
    const path  = await import('path');
    const { fileURLToPath } = await import('url');
    const __dirname = path.dirname(fileURLToPath(import.meta.url));

    const [trips, clients, vendors, fleet, staff, payrollRuns, expenses, payments] = await Promise.all([
      prisma.trip.findMany({ include: { client: true, vendor: true, vehicle: true }, orderBy: { date: 'desc' } }),
      prisma.client.findMany({ where: { isActive: true } }),
      prisma.vendor.findMany({ where: { isActive: true } }),
      prisma.fleet.findMany(),
      prisma.staff.findMany(),
      prisma.payrollRun.findMany({ orderBy: { month: 'desc' } }),
      prisma.expense.findMany({ orderBy: { date: 'desc' } }),
      prisma.payment.findMany(),
    ]);

    const flatTrips = trips.map(flattenTripForExcel);

    // Live balances (same formulas as UI) — do not send the raw stored balance column
    const clientsOut = clients.map(c => {
      const { balance: _stored, ...rest } = c;
      return { ...rest, balance: computeClientBalance(c, flatTrips, payments) };
    });
    const vendorsOut = vendors.map(v => {
      const { balance: _stored, ...rest } = v;
      return { ...rest, balance: computeVendorBalance(v, flatTrips, payments) };
    });

    const payload = JSON.stringify({
      trips: flatTrips,
      clients: clientsOut,
      vendors: vendorsOut,
      fleet:   fleet.map(f => ({ ...f, broker: f.broker?.name || '' })),
      staff:   staff.map(e => ({ ...e })),
      payroll: payrollRuns.map(p => ({ ...p })),
      expenses: expenses.map(e => ({ ...e })),
    });

    const pyPath = path.resolve(__dirname, '..', 'generate_excel.py');
    const py = spawn('python3', [pyPath]);

    let chunks = [], errOut = '';
    py.stdout.on('data', d => chunks.push(d));
    py.stderr.on('data', d => errOut += d.toString());

    py.on('close', code => {
      if (code !== 0) {
        console.error('Excel generator error:', errOut);
        return res.status(500).json({ error: 'Excel generation failed', detail: errOut });
      }
      const buf = Buffer.concat(chunks);
      const dt  = new Date().toISOString().slice(0,10);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="PGT_ERP_${dt}.xlsx"`);
      res.send(buf);
    });

    py.stdin.write(payload);
    py.stdin.end();
  } catch (e) { next(e); }
});

export default router;
