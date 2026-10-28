import { addDays } from './dates.js';

const TRIP_SELECT = {
  id: true,
  date: true,
  status: true,
  cFreight: true,
  vFreight: true,
  profit: true,
  munshiyana: true,
  localShift: true,
  clientHalting: true,
  vendorHalting: true,
  weightStationCharges: true,
  vendorWeightStation: true,
  isGSTInvoice: true,
  invoiceTotal: true,
  builty: true,
  route: true,
  client: { select: { name: true } },
  vendor: { select: { name: true } },
  vehicle: { select: { reg: true } },
};

export function flatTrip(row) {
  return {
    id: row.id,
    date: String(row.date || '').slice(0, 10),
    status: row.status,
    cFreight: row.cFreight || 0,
    vFreight: row.vFreight || 0,
    profit: row.profit || 0,
    munshiyana: row.munshiyana || 0,
    localShift: row.localShift || 0,
    clientHalting: row.clientHalting || 0,
    vendorHalting: row.vendorHalting || 0,
    weightStationCharges: row.weightStationCharges || 0,
    vendorWeightStation: row.vendorWeightStation || 0,
    isGSTInvoice: Boolean(row.isGSTInvoice),
    invoiceTotal: row.invoiceTotal || 0,
    builty: row.builty || '',
    route: row.route || '',
    client: row.client?.name || (typeof row.client === 'string' ? row.client : ''),
    broker: row.vendor?.name || row.broker || '',
    vehicle: row.vehicle?.reg || (typeof row.vehicle === 'string' ? row.vehicle : ''),
  };
}

export async function loadTrips(prisma, { from, to, status, take = 5000 } = {}) {
  const where = {};
  if (from || to) where.date = {};
  if (from) where.date.gte = from;
  if (to) where.date.lte = to;
  if (status) where.status = status;
  const rows = await prisma.trip.findMany({
    where,
    select: TRIP_SELECT,
    orderBy: { date: 'desc' },
    take,
  });
  return { trips: rows.map(flatTrip), truncated: rows.length >= take };
}

export async function loadBilledTrips(prisma) {
  const rows = await prisma.trip.findMany({
    where: { status: { in: ['Delivered', 'Invoiced', 'Paid'] } },
    select: TRIP_SELECT,
    orderBy: { date: 'asc' },
    take: 8000,
  });
  return { trips: rows.map(flatTrip), truncated: rows.length >= 8000 };
}

export async function loadClients(prisma) {
  return prisma.client.findMany({
    where: { isActive: true },
    select: { id: true, name: true, ob: true, creditDays: true, phone: true },
    orderBy: { name: 'asc' },
  });
}

export async function loadVendors(prisma) {
  return prisma.vendor.findMany({
    where: { isActive: true },
    select: { id: true, name: true, ob: true },
    orderBy: { name: 'asc' },
  });
}

export async function loadPayments(prisma) {
  return prisma.payment.findMany({
    select: { date: true, amount: true, partyType: true, clientId: true, vendorId: true },
    take: 10000,
  });
}

export async function loadExpenses(prisma) {
  return prisma.expense.findMany({
    select: { date: true, amt: true, type: true, cat: true },
    take: 10000,
  });
}

export async function loadFleet(prisma) {
  return prisma.fleet.findMany({
    select: { id: true, reg: true, type: true, status: true, ins: true, notes: true },
    orderBy: { reg: 'asc' },
  });
}

export async function loadStaff(prisma) {
  const [staff, runs] = await Promise.all([
    prisma.staff.findMany({
      where: { status: { not: 'Deleted' } },
      select: { id: true, name: true, pos: true, dept: true, salary: true, advance: true, status: true },
      orderBy: { name: 'asc' },
    }),
    prisma.payrollRun.findMany({
      orderBy: { date: 'desc' },
      take: 3,
      select: { month: true, date: true, gross: true, net: true, paid: true, status: true },
    }),
  ]);
  return { staff, runs };
}

export async function loadFbr(prisma) {
  const grouped = await prisma.taxInvoice.groupBy({
    by: ['status'],
    _count: { _all: true },
  });
  const attention = await prisma.taxInvoice.findMany({
    where: { status: { in: ['failed', 'queued', 'uncertain', 'submitting'] } },
    select: { status: true, localNumber: true, error: true },
    orderBy: { id: 'desc' },
    take: 20,
  });
  return {
    counts: grouped.map(row => ({ status: row.status, count: row._count?._all || 0 })),
    attention,
  };
}

export async function loadBriefingSnapshot(prisma, today) {
  const from = addDays(today, -14);
  const [recent, billed, clients, vendors, expenses, payments, fleet, fbr] = await Promise.all([
    loadTrips(prisma, { from, to: today, take: 5000 }),
    loadBilledTrips(prisma),
    loadClients(prisma),
    loadVendors(prisma),
    loadExpenses(prisma),
    loadPayments(prisma),
    loadFleet(prisma),
    loadFbr(prisma),
  ]);
  return {
    trips: recent.trips,
    ledgerTrips: billed.trips,
    clients,
    vendors,
    expenses,
    payments,
    fleet,
    invoices: fbr.attention,
    fbrCounts: fbr.counts,
    truncated: recent.truncated || billed.truncated,
  };
}
