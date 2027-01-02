// routes/trips.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { computeTripProfit, BILLED_STATUSES, tripVendorOwed } from '../lib/balances.js';
import { findTripAnomalies } from '../lib/insights.js';
import { syncClientBalance, syncVendorBalance } from '../lib/syncBalances.js';
import { parsePayment, recordPayment } from '../lib/recordPayment.js';
import { roleSatisfies } from '../lib/agent/permissions.js';
import { builtyKey, builtyMessage, tripsWithBuilty } from '../../frontend/src/lib/tripShortcuts.js';
import { mayUseProvince } from '../../frontend/src/lib/limits.js';
import { writeAudit } from '../lib/audit.js';
import { pageParams } from '../lib/page.js';
import { paidSuggestions } from '../lib/dataChecks.js';
import { computeGstInvoice, tripWhtRate, WHT_RATES, whtRateOn } from '../lib/tax.js';

const router = Router();
router.use(authenticate);

const INCLUDE = { client: true, vendor: true, vehicle: true };
const ON_TRIP_STATUSES = ['Booked', 'In Transit'];

const TRIP_STATUSES = ['Booked', 'In Transit', 'Delivered', 'Invoiced', 'Paid'];

/**
 * A vehicle is On Trip while any of its trips is open. When none is, only an
 * On Trip vehicle is released: Maintenance and Inactive stay as they were set.
 */
async function syncFleet(db, vehicleId) {
  if (!vehicleId) return;
  const vehicle = await db.fleet.findUnique({ where: { id: vehicleId } });
  if (!vehicle) return;
  const open = await db.trip.count({ where: { vehicleId, status: { in: ON_TRIP_STATUSES } } });
  const next = open > 0 ? 'On Trip' : (vehicle.status === 'On Trip' ? 'Available' : vehicle.status);
  if (next !== vehicle.status) await db.fleet.update({ where: { id: vehicleId }, data: { status: next } });
}

function badRequest(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/** Tax fields are worked out here, not taken from the browser. */
function taxFields(b, cFr, ch, before = null) {
  const isGSTInvoice = b.isGSTInvoice === true;
  const gstPct = String(b.gstPct || '16');
  const gstDeduct20 = b.gstDeduct20 === true;
  const whtPct = WHT_RATES.includes(Number(b.whtPct)) ? Number(b.whtPct) : before ? tripWhtRate(before) : whtRateOn(b.date);
  return { isGSTInvoice, gstPct, gstDeduct20, ...computeGstInvoice({ cFreight: cFr, clientHalting: ch, gstPct, gstDeduct20, isGSTInvoice, whtPct }) };
}

/** An invoice FBR has registered must keep matching its trip. */
async function assertNotRegistered(tripId, what) {
  const row = await prisma.taxInvoice.findFirst({ where: { tripId, fbrInvoiceNo: { not: null } } });
  if (row) throw badRequest(`FBR invoice ${row.fbrInvoiceNo} is registered for this trip, so ${what}.`, 409);
}

async function syncPartiesForTrip(db, trip) {
  if (trip?.clientId) await syncClientBalance(db, trip.clientId);
  if (trip?.vendorId) await syncVendorBalance(db, trip.vendorId);
}

async function syncReplacedParties(db, before, after) {
  if (before?.clientId && before.clientId !== after?.clientId) {
    await syncClientBalance(db, before.clientId);
  }
  if (before?.vendorId && before.vendorId !== after?.vendorId) {
    await syncVendorBalance(db, before.vendorId);
  }
}

/** Parse a non-negative integer field; 400 if negative or non-numeric when provided. */
function nonNegInt(raw, name) {
  if (raw === undefined || raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    const err = new Error(`${name} must be a non-negative number`);
    err.status = 400;
    throw err;
  }
  return Math.round(n);
}

function parseHaltingFields(b) {
  // No fallback between client and vendor sides — each field stands alone.
  return {
    ch:   nonNegInt(b.clientHalting, 'clientHalting'),
    vh:   nonNegInt(b.vendorHalting, 'vendorHalting'),
    wsc:  nonNegInt(b.weightStationCharges, 'weightStationCharges'),
    vwsc: nonNegInt(b.vendorWeightStation, 'vendorWeightStation'),
    halt: nonNegInt(b.haltingCharges, 'haltingCharges'),
  };
}

/** Adds "this builty is already used" to the checks that need a second confirmation. */
async function checkBuilty(anomalies, b, before = null) {
  if (b.confirmDuplicate) return;
  const key = builtyKey(b.builty);
  if (b.confirmBuilty || !key || (before && builtyKey(before.builty) === key)) return;
  const near = await prisma.trip.findMany({ where: { builty: { contains: key, mode: 'insensitive' } }, include: INCLUDE, orderBy: { date: 'desc' }, take: 200 });
  const message = builtyMessage(b.builty, tripsWithBuilty(near, b.builty, before?.id ?? null));
  if (message) anomalies.blockers.push(message);
}

// GET /v1/trips
router.get('/', async (req, res, next) => {
  try {
    const { q, status, clientId, from, to, province, client } = req.query;
    const where = {};
    if (status)   where.status   = status;
    if (clientId) where.clientId = parseInt(clientId);
    if (province) where.province = province;
    // A limited user sees only the trips of their provinces.
    if (req.limits) where.province = { in: req.limits.trips.provinces.filter(p => !province || p === province) };
    if (client)   where.client   = { name: client };
    if (from || to) where.date   = { gte: from || '2000-01-01', lte: to || '2099-12-31' };
    if (q) {
      where.OR = [
        { builty: { contains: q, mode: 'insensitive' } },
        { product: { contains: q, mode: 'insensitive' } },
        { route: { contains: q, mode: 'insensitive' } },
        { client: { name: { contains: q, mode: 'insensitive' } } },
        { vendor: { name: { contains: q, mode: 'insensitive' } } },
        { vehicle: { reg: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const page = pageParams(req.query);
    const [total, trips] = await Promise.all([
      prisma.trip.count({ where }),
      prisma.trip.findMany({
        where,
        include: INCLUDE,
        // The id breaks ties, so trips on the same date keep one order and no page skips or repeats them.
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
        ...(page.all ? {} : { skip: page.offset, take: page.limit }),
      }),
    ]);
    return res.json({
      data: trips.map(flattenTrip),
      total,
      limit: page.all ? total : page.limit,
      offset: page.offset,
    });
  } catch (e) { next(e); }
});

// GET /v1/trips/paid-suggestions — trips the money received already covers, oldest first, per client.
router.get('/paid-suggestions', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const clientId = req.query.clientId ? parseInt(req.query.clientId) : null;
    return res.json({ data: await paidSuggestions(prisma, clientId) });
  } catch (e) { next(e); }
});

// POST /v1/trips/mark-paid { tripIds } — marks only trips the money received still covers in full.
// Balances and profit stay the same: Paid trips are billed the same as Delivered and Invoiced ones.
router.post('/mark-paid', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const asked = [...new Set((req.body.tripIds || []).map(n => parseInt(n)).filter(Number.isInteger))];
    if (!asked.length) return res.status(400).json({ error: 'Choose the trips to mark Paid' });
    if (asked.length > 2000) return res.status(400).json({ error: 'Too many trips at once' });
    const covered = new Set((await paidSuggestions(prisma)).flatMap(r => r.trips.map(t => t.id)));
    const ids = asked.filter(id => covered.has(id));
    const skipped = asked.length - ids.length;
    if (!ids.length) return res.status(409).json({ error: 'None of these trips is fully paid any more. Refresh and look again.' });
    const before = await prisma.trip.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } });
    await prisma.$transaction(async tx => {
      await tx.trip.updateMany({ where: { id: { in: ids }, status: { in: ['Delivered', 'Invoiced'] } }, data: { status: 'Paid' } });
    });
    for (const t of before) {
      await writeAudit(prisma, { table: 'trips', recordId: t.id, action: 'status', oldValues: { status: t.status }, newValues: { status: 'Paid', how: 'matched to payments received' }, userId: req.user?.id });
    }
    return res.json({ marked: ids.length, skipped });
  } catch (e) { next(e); }
});

// GET /v1/trips/recycle
router.get('/recycle', async (req, res, next) => {
  try {
    const deleted = await prisma.deletedTrip.findMany({ where: { isRestored: false }, orderBy: { deletedAt: 'desc' } });
    return res.json({ data: deleted });
  } catch (e) { next(e); }
});

// GET /v1/trips/:id
router.get('/:id', async (req, res, next) => {
  try {
    const trip = await prisma.trip.findUnique({ where: { id: parseInt(req.params.id) }, include: INCLUDE });
    if (!trip || !tripOpenTo(req, trip)) return res.status(404).json({ error: 'Trip not found' });
    return res.json({ data: flattenTrip(trip) });
  } catch (e) { next(e); }
});

// POST /v1/trips
router.post('/', requireRole('Data Entry'), async (req, res, next) => {
  try {
    const b = req.body;
    if (b.status && !TRIP_STATUSES.includes(b.status)) return res.status(400).json({ error: 'Unknown trip status' });
    if (req.limits && !mayUseProvince(req.limits, b.province)) {
      return res.status(403).json({ error: `Your account can add trips for ${req.limits.trips.provinces.join(', ')} only` });
    }
    if (!b.client || !b.broker || !b.vehicle) {
      return res.status(400).json({ error: 'client, broker, and vehicle are required' });
    }
    const client  = await prisma.client.findFirst({ where: { name: b.client } });
    const vendor  = await prisma.vendor.findFirst({ where: { name: b.broker } });
    const existingVehicle = await prisma.fleet.findFirst({ where: { reg: b.vehicle } });
    if (!client) return res.status(400).json({ error: `Client not found: ${b.client}` });
    if (!vendor) return res.status(400).json({ error: `Vendor not found: ${b.broker}` });
    const cFr  = nonNegInt(b.cFreight, 'cFreight');
    const vFr  = nonNegInt(b.vFreight, 'vFreight');
    const mu   = nonNegInt(b.munshiyana, 'munshiyana');
    const ls   = nonNegInt(b.localShift, 'localShift');
    const { ch, vh, wsc, vwsc, halt } = parseHaltingFields(b);
    const province = b.province || 'Punjab';
    const profit = computeTripProfit({ cFr, wsc, ch, vFr, mu, vh, vwsc });

    // Soft anomaly / duplicate guard (override with confirmDuplicate: true)
    const sameDay = existingVehicle
      ? await prisma.trip.findMany({
          where: { date: b.date, clientId: client.id, vehicleId: existingVehicle.id },
          include: INCLUDE,
          take: 20,
        })
      : [];
    const anomalies = findTripAnomalies(
      { date: b.date, clientName: client.name, vehicleReg: b.vehicle, cFreight: cFr, vFreight: vFr, profit },
      sameDay
    );
    await checkBuilty(anomalies, b);
    if (anomalies.blockers.length && !b.confirmDuplicate) {
      return res.status(409).json({
        error: anomalies.blockers[0],
        code: 'POSSIBLE_DUPLICATE',
        warnings: anomalies.warnings,
        blockers: anomalies.blockers,
      });
    }

    const trip = await prisma.$transaction(async (tx) => {
      const vehicle = existingVehicle || await tx.fleet.create({
        data: { reg: b.vehicle, type: b.vtype || '40 Ft Container', owner: 'Owner Driver', status: 'Available' },
      });
      const created = await tx.trip.create({
        data: { date:b.date, clientId:client.id, vendorId:vendor.id, vehicleId:vehicle.id,
          builty:b.builty||null, bl:b.bl||null, vtype:b.vtype||'40 Ft Container',
          product:b.product, route:b.route, weight:b.weight?parseFloat(b.weight):null,
          freightMode:b.freightMode||'lumpSum', cRate:parseFloat(b.cRate)||0, cFreight:cFr,
          vFreightMode:b.vFreightMode||'lumpSum', vRate:parseFloat(b.vRate)||0, vFreight:vFr,
          munshiyana:mu, localShift:ls, haltingCharges:halt,
          clientHalting:ch, vendorHalting:vh, weightStationCharges:wsc, vendorWeightStation:vwsc,
          province:province,
          ...taxFields(b, cFr, ch),
          profit, status:b.status||'Booked',
          driverId: b.driverId || null,
          driverName: b.driverName || null,
          driverPhone: b.driverPhone || null,
          createdById:req.user.id },
        include: INCLUDE
      });
      await syncFleet(tx, vehicle.id);
      if (BILLED_STATUSES.includes(created.status)) await syncPartiesForTrip(tx, created);
      return created;
    });
    await writeAudit(prisma, {
      table: 'trips', recordId: trip.id, action: 'create',
      newValues: flattenTrip(trip), userId: req.user?.id,
    });
    return res.status(201).json({
      data: flattenTrip(trip),
      warnings: anomalies.warnings,
    });
  } catch (e) { next(e); }
});

// PUT /v1/trips/:id
router.put('/:id', requireRole('Operations'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id); const b = req.body;
    if (!b.client || !b.broker || !b.vehicle) {
      return res.status(400).json({ error: 'client, broker, and vehicle are required' });
    }
    const before = await prisma.trip.findUnique({ where: { id } });
    if (!before || !tripOpenTo(req, before)) return res.status(404).json({ error: 'Trip not found' });
    if (req.limits && !mayUseProvince(req.limits, b.province)) {
      return res.status(403).json({ error: `Your account can edit trips for ${req.limits.trips.provinces.join(', ')} only` });
    }
    if (b.status && !TRIP_STATUSES.includes(b.status)) return res.status(400).json({ error: 'Unknown trip status' });
    const client  = await prisma.client.findFirst({ where: { name: b.client } });
    const vendor  = await prisma.vendor.findFirst({ where: { name: b.broker } });
    const existingVehicle = await prisma.fleet.findFirst({ where: { reg: b.vehicle } });
    const cFr  = nonNegInt(b.cFreight, 'cFreight');
    const vFr  = nonNegInt(b.vFreight, 'vFreight');
    const mu   = nonNegInt(b.munshiyana, 'munshiyana');
    const ls   = nonNegInt(b.localShift, 'localShift');
    if (!client) return res.status(400).json({ error: `Client not found: ${b.client}` });
    if (!vendor) return res.status(400).json({ error: `Vendor not found: ${b.broker}` });
    const { ch, vh, wsc, vwsc, halt } = parseHaltingFields(b);
    const tax = taxFields(b, cFr, ch, before);
    const billChanged = client.id !== before.clientId || cFr !== before.cFreight || ch !== before.clientHalting
      || tax.isGSTInvoice !== before.isGSTInvoice || tax.gstPct !== before.gstPct || tax.gstDeduct20 !== before.gstDeduct20 || b.date !== before.date;
    if (billChanged) await assertNotRegistered(id, 'its client, date, freight, halting and GST cannot change');
    const province = b.province || 'Punjab';
    const profit = computeTripProfit({ cFr, wsc, ch, vFr, mu, vh, vwsc });

    const sameDay = existingVehicle
      ? await prisma.trip.findMany({
          where: {
            date: b.date,
            clientId: client?.id || undefined,
            vehicleId: existingVehicle.id,
            NOT: { id },
          },
          include: INCLUDE,
          take: 20,
        })
      : [];
    const anomalies = findTripAnomalies(
      {
        date: b.date,
        clientName: client?.name || b.client,
        vehicleReg: b.vehicle,
        cFreight: cFr,
        vFreight: vFr,
        profit,
      },
      sameDay,
      id
    );
    await checkBuilty(anomalies, b, before);
    if (anomalies.blockers.length && !b.confirmDuplicate) {
      return res.status(409).json({
        error: anomalies.blockers[0],
        code: 'POSSIBLE_DUPLICATE',
        warnings: anomalies.warnings,
        blockers: anomalies.blockers,
      });
    }

    const trip = await prisma.$transaction(async (tx) => {
      const funds=await tx.vendorFundEntry.findMany({where:{tripId:id,type:'out',status:{in:['Pending','Approved']}},select:{amount:true,vendorId:true,province:true}});
      if(funds.length&&(funds.some(e=>e.vendorId!==vendor.id||e.province!==province)||funds.reduce((n,e)=>n+e.amount,0)>tripVendorOwed({vFreight:vFr,vendorHalting:vh,vendorWeightStation:vwsc,munshiyana:mu})))throw badRequest('Trip has vendor funds reserved or posted. Resolve the payment before changing vendor, province or reducing freight.',409);
      const vehicle = existingVehicle || await tx.fleet.create({
        data: { reg: b.vehicle, type: b.vtype || '40 Ft Container', owner: 'Owner Driver', status: 'Available' },
      });
      const updated = await tx.trip.update({ where:{id}, data:{
        date:b.date, clientId:client?.id, vendorId:vendor?.id, vehicleId:vehicle.id,
        builty:b.builty||null, bl:b.bl||null, vtype:b.vtype, product:b.product, route:b.route,
        weight:b.weight?parseFloat(b.weight):null, freightMode:b.freightMode||'lumpSum',
        cRate:parseFloat(b.cRate)||0, cFreight:cFr, vFreightMode:b.vFreightMode||'lumpSum',
        vRate:parseFloat(b.vRate)||0, vFreight:vFr, munshiyana:mu, localShift:ls,
        haltingCharges:halt, clientHalting:ch, vendorHalting:vh, weightStationCharges:wsc, vendorWeightStation:vwsc,
        province:province,
        ...tax,
        profit, status:b.status,
        driverId: b.driverId || null,
        driverName: b.driverName || null,
        driverPhone: b.driverPhone || null,
      }, include:INCLUDE });
      await syncFleet(tx, vehicle.id);
      if (before.vehicleId !== vehicle.id) await syncFleet(tx, before.vehicleId);
      await syncPartiesForTrip(tx, updated);
      await syncReplacedParties(tx, before, updated);
      return updated;
    },{isolationLevel:"Serializable"});
    await writeAudit(prisma, {
      table: 'trips', recordId: trip.id, action: 'update',
      newValues: flattenTrip(trip), userId: req.user?.id,
    });
    return res.json({
      data: flattenTrip(trip),
      warnings: anomalies.warnings,
    });
  } catch (e) { next(e); }
});

// PATCH /v1/trips/:id/status
router.patch('/:id/status', requireRole('Operations'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id); const status = req.body.status;
    if (!TRIP_STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown trip status' });
    const before = await prisma.trip.findUnique({ where: { id } });
    if (!before || !tripOpenTo(req, before)) return res.status(404).json({ error: 'Trip not found' });
    // Marking a trip Paid can record the money received in the same step: both are saved, or neither.
    let payment = null;
    if (req.body.payment) {
      if (status !== 'Paid') return res.status(400).json({ error: 'A payment can be recorded only when the trip is marked Paid' });
      if (!roleSatisfies(req.user?.role, 'accounts')) return res.status(403).json({ error: 'Only the Accounts Manager or a higher role can record payments' });
      payment = parsePayment({ ...req.body.payment, partyType: 'client', clientId: before.clientId });
    }
    let saved = null;
    const trip = await prisma.$transaction(async (tx) => {
      if (payment) {
        // Only the first of two clicks finds the trip still unpaid.
        const { count } = await tx.trip.updateMany({ where: { id, status: { not: 'Paid' } }, data: { status } });
        if (!count) throw badRequest('This trip is already marked Paid. The payment was not recorded again.', 409);
      }
      const updated = await tx.trip.update({ where:{id}, data:{status}, include:INCLUDE });
      await syncFleet(tx, updated.vehicleId);
      if (BILLED_STATUSES.includes(status) || BILLED_STATUSES.includes(before.status)) {
        await syncPartiesForTrip(tx, updated);
      }
      if (payment) saved = await recordPayment(tx, payment, req.user?.id);
      return updated;
    });
    await writeAudit(prisma, {
      table: 'trips', recordId: id, action: 'status',
      oldValues: { status: before?.status }, newValues: { status },
      userId: req.user?.id,
    });
    if (saved) await writeAudit(prisma, { table: 'payments', recordId: saved.id, action: 'create', newValues: saved, userId: req.user?.id });
    return res.json({ data: flattenTrip(trip), payment: saved });
  } catch (e) { next(e); }
});

// DELETE /v1/trips/:id  — soft delete: snapshot to recycle bin
router.delete('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const trip = await prisma.trip.findUnique({ where:{id}, include:INCLUDE });
    if (!trip) return res.status(404).json({ error:'Trip not found' });
    await assertNotRegistered(id, 'it cannot be deleted');
    await prisma.$transaction(async (tx) => {
      if(await tx.vendorFundEntry.count({where:{tripId:id}}))throw badRequest('Trip has vendor fund history. Keep the record for reconciliation.',409);
      await tx.deletedTrip.create({ data: { tripId:id, snapshot:JSON.stringify(flattenTrip(trip)), deletedBy:req.user?.id||null } });
      await tx.trip.delete({ where:{id} });
      await syncFleet(tx, trip.vehicleId);
      await syncPartiesForTrip(tx, trip);
    },{isolationLevel:"Serializable"});
    await writeAudit(prisma, {
      table: 'trips', recordId: id, action: 'delete',
      oldValues: flattenTrip(trip), userId: req.user?.id,
    });
    return res.json({ message:'Trip moved to recycle bin' });
  } catch (e) { next(e); }
});

// POST /v1/trips/recycle/:id/restore
router.post('/recycle/:id/restore', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const recycleId = parseInt(req.params.id);
    const rec = await prisma.deletedTrip.findUnique({ where:{id:recycleId} });
    if (!rec || rec.isRestored) return res.status(404).json({ error:'Not found or already restored' });
    const snap = JSON.parse(rec.snapshot);
    const client  = await prisma.client.findFirst({ where:{name:snap.client} });
    const vendor  = await prisma.vendor.findFirst({ where:{name:snap.broker} });
    let   vehicle = await prisma.fleet.findFirst({ where:{reg:snap.vehicle} });
    if (!client || !vendor) return res.status(400).json({ error:'Cannot restore: client or vendor no longer exists.' });
    const restored = await prisma.$transaction(async (tx) => {
      const vehicleRow = vehicle || await tx.fleet.create({
        data:{reg:snap.vehicle, type:snap.vtype||'40 Ft Container', owner:'Owner Driver', status:'Available'},
      });
      const created = await tx.trip.create({ data:{
        date:snap.date, clientId:client.id, vendorId:vendor.id, vehicleId:vehicleRow.id,
        builty:snap.builty||null, bl:snap.bl||null, vtype:snap.vtype, product:snap.product, route:snap.route,
        weight:snap.weight||null, freightMode:snap.freightMode||'lumpSum', cRate:snap.cRate||0, cFreight:snap.cFreight||0,
        vFreightMode:snap.vFreightMode||'lumpSum', vRate:snap.vRate||0, vFreight:snap.vFreight||0,
        munshiyana:snap.munshiyana||0, localShift:snap.localShift||0, haltingCharges:snap.haltingCharges||0,
        clientHalting:snap.clientHalting||0, vendorHalting:snap.vendorHalting||0,
        weightStationCharges:snap.weightStationCharges||0, vendorWeightStation:snap.vendorWeightStation||0,
        province:snap.province||'Punjab',
        isGSTInvoice:snap.isGSTInvoice||false, gstPct:snap.gstPct||'16',
        gstDeduct20:snap.gstDeduct20||false, gstAmount:snap.gstAmount||0,
        gstDeduction:snap.gstDeduction||0, totalInvoice:snap.totalInvoice||snap.cFreight||0,
        incomeTax:snap.incomeTax||0, invoiceTotal:snap.invoiceTotal||snap.cFreight||0,
        profit:snap.profit||0, status:snap.status,
        driverId:snap.driverId||null, driverName:snap.driverName||null, driverPhone:snap.driverPhone||null,
      }, include:INCLUDE });
      await tx.deletedTrip.update({ where:{id:recycleId}, data:{isRestored:true, restoredAt:new Date()} });
      // Builty photos and draft invoices follow the trip to its new number.
      await tx.tripDocument.updateMany({ where: { tripId: rec.tripId }, data: { tripId: created.id } });
      await tx.taxInvoice.updateMany({ where: { tripId: rec.tripId }, data: { tripId: created.id } });
      await syncFleet(tx, vehicleRow.id);
      await syncPartiesForTrip(tx, created);
      return created;
    });
    return res.json({ data:flattenTrip(restored), message:'Trip restored successfully' });
  } catch (e) { next(e); }
});

// DELETE /v1/trips/recycle/:id  — permanent wipe (Super Admin only)
router.delete('/recycle/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    await prisma.deletedTrip.delete({ where:{id:parseInt(req.params.id)} });
    return res.json({ message:'Permanently deleted' });
  } catch (e) { next(e); }
});

const MAX_DOC_BYTES = 1_500_000;

router.get('/:id/documents', async (req, res, next) => {
  try {
    if (req.limits && !tripOpenTo(req, await prisma.trip.findUnique({ where: { id: parseInt(req.params.id) }, select: { province: true } }))) {
      return res.status(404).json({ error: 'Trip not found' });
    }
    const rows = await prisma.tripDocument.findMany({
      where: { tripId: parseInt(req.params.id) },
      orderBy: { createdAt: 'desc' },
      select: { id: true, tripId: true, kind: true, filename: true, mime: true, createdAt: true },
    });
    return res.json({ data: rows });
  } catch (e) { next(e); }
});

router.post('/:id/documents', requireRole('Data Entry'), async (req, res, next) => {
  try {
    const tripId = parseInt(req.params.id);
    const trip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip || !tripOpenTo(req, trip)) return res.status(404).json({ error: 'Trip not found' });
    const mime = req.body.mime || 'image/jpeg';
    const filename = String(req.body.filename || 'builty.jpg').slice(0, 180);
    const raw = String(req.body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
    const data = Buffer.from(raw, 'base64');
    if (!data.length) return res.status(400).json({ error: 'Photo data is required' });
    if (data.length > MAX_DOC_BYTES) return res.status(400).json({ error: 'Photo must be under 1.5 MB' });
    const doc = await prisma.tripDocument.create({
      data: { tripId, kind: req.body.kind || 'builty', filename, mime, data, createdById: req.user?.id || null },
    });
    await writeAudit(prisma, {
      table: 'trip_documents', recordId: doc.id, action: 'create',
      newValues: { tripId, filename, mime }, userId: req.user?.id,
    });
    return res.status(201).json({ data: { id: doc.id, tripId, kind: doc.kind, filename, mime, createdAt: doc.createdAt } });
  } catch (e) { next(e); }
});

router.get('/documents/:docId', async (req, res, next) => {
  try {
    const doc = await prisma.tripDocument.findUnique({ where: { id: parseInt(req.params.docId) } });
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    if (req.limits && !tripOpenTo(req, await prisma.trip.findUnique({ where: { id: doc.tripId }, select: { province: true } }))) {
      return res.status(404).json({ error: 'Document not found' });
    }
    return res.json({
      data: {
        id: doc.id, tripId: doc.tripId, kind: doc.kind, filename: doc.filename, mime: doc.mime,
        dataBase64: doc.data.toString('base64'),
      },
    });
  } catch (e) { next(e); }
});

// A limited user may open only trips of their provinces. Everyone else may open every trip.
function tripOpenTo(req, trip) {
  if (!req.limits) return true;
  return !!trip && mayUseProvince(req.limits, trip.province);
}

function flattenTrip(t) {
  return {
    id:t.id, date:t.date, client:t.client?.name||'', broker:t.vendor?.name||'',
    vehicle:t.vehicle?.reg||'', vtype:t.vtype, builty:t.builty, bl:t.bl,
    product:t.product, route:t.route, weight:t.weight,
    freightMode:t.freightMode||'lumpSum', cRate:t.cRate||0, cFreight:t.cFreight,
    vFreightMode:t.vFreightMode||'lumpSum', vRate:t.vRate||0, vFreight:t.vFreight,
    munshiyana:t.munshiyana||0, localShift:t.localShift||0,
    haltingCharges:t.haltingCharges||0,
    clientHalting:t.clientHalting||0,
    vendorHalting:t.vendorHalting||0,
    weightStationCharges:t.weightStationCharges||0,
    vendorWeightStation:t.vendorWeightStation||0,
    province:t.province||'Punjab',
    isGSTInvoice:t.isGSTInvoice||false,
    gstPct:t.gstPct||'16',
    gstDeduct20:t.gstDeduct20||false,
    gstAmount:t.gstAmount||0,
    gstDeduction:t.gstDeduction||0,
    totalInvoice:t.totalInvoice||t.cFreight||0,
    incomeTax:t.incomeTax||0,
    invoiceTotal:t.invoiceTotal||t.cFreight||0,
    profit:t.profit, status:t.status,
    driverId:t.driverId||null, driverName:t.driverName||null, driverPhone:t.driverPhone||null,
    clientId:t.clientId, vendorId:t.vendorId, vehicleId:t.vehicleId
  };
}

export default router;
