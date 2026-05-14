// routes/fleet.js
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

const INCLUDE = { broker: true };

// GET /v1/fleet
router.get('/', async (req, res, next) => {
  try {
    const fleet = await prisma.fleet.findMany({
      include: INCLUDE, orderBy: { reg: 'asc' }
    });
    return res.json({ data: fleet.map(flattenVehicle) });
  } catch (e) { next(e); }
});

// GET /v1/fleet/alerts/insurance
router.get('/alerts/insurance', async (req, res, next) => {
  try {
    const today = new Date();
    const in60  = new Date(today); in60.setDate(today.getDate() + 60);
    const fleet = await prisma.fleet.findMany({
      where: { ins: { lte: in60.toISOString().slice(0,10) } },
      include: INCLUDE
    });
    return res.json({ data: fleet.map(flattenVehicle) });
  } catch (e) { next(e); }
});

// GET /v1/fleet/:id
router.get('/:id', async (req, res, next) => {
  try {
    const v = await prisma.fleet.findUnique({
      where: { id: parseInt(req.params.id) }, include: INCLUDE
    });
    if (!v) return res.status(404).json({ error: 'Vehicle not found' });
    return res.json({ data: flattenVehicle(v) });
  } catch (e) { next(e); }
});

// POST /v1/fleet
router.post('/', requireRole('Operations'), async (req, res, next) => {
  try {
    const b = req.body;
    let brokerId = null;
    if (b.broker) {
      const vendor = await prisma.vendor.findFirst({ where: { name: b.broker } });
      brokerId = vendor?.id || null;
    }
    const v = await prisma.fleet.create({
      data: {
        reg:      b.reg,
        type:     b.type   || '40 Ft Container',
        owner:    b.owner  || 'Owner Driver',
        brokerId,
        status:   b.status || 'Available',
        ins:      b.ins    || null,
        yr:       b.yr     ? parseInt(b.yr) : null,
        notes:    b.notes  || null,
      },
      include: INCLUDE
    });
    return res.status(201).json({ data: flattenVehicle(v) });
  } catch (e) { next(e); }
});

// PUT /v1/fleet/:id
router.put('/:id', requireRole('Operations'), async (req, res, next) => {
  try {
    const b = req.body;
    let brokerId = null;
    if (b.broker) {
      const vendor = await prisma.vendor.findFirst({ where: { name: b.broker } });
      brokerId = vendor?.id || null;
    }
    const v = await prisma.fleet.update({
      where: { id: parseInt(req.params.id) },
      data: {
        reg:      b.reg,
        type:     b.type   || '40 Ft Container',
        owner:    b.owner  || 'Owner Driver',
        brokerId,
        status:   b.status || 'Available',
        ins:      b.ins    || null,
        yr:       b.yr     ? parseInt(b.yr) : null,
        notes:    b.notes  || null,
      },
      include: INCLUDE
    });
    return res.json({ data: flattenVehicle(v) });
  } catch (e) { next(e); }
});

// PATCH /v1/fleet/:id/status
router.patch('/:id/status', requireRole('Operations'), async (req, res, next) => {
  try {
    const v = await prisma.fleet.update({
      where: { id: parseInt(req.params.id) },
      data: { status: req.body.status },
      include: INCLUDE
    });
    return res.json({ data: flattenVehicle(v) });
  } catch (e) { next(e); }
});

// DELETE /v1/fleet/:id
router.delete('/:id', requireRole('Super Admin'), async (req, res, next) => {
  try {
    await prisma.fleet.update({
      where: { id: parseInt(req.params.id) }, data: { status: 'Inactive' }
    });
    return res.json({ message: 'Vehicle set inactive' });
  } catch (e) { next(e); }
});

function flattenVehicle(v) {
  return {
    id:     v.id,
    reg:    v.reg,
    type:   v.type,
    owner:  v.owner,
    broker: v.broker?.name || '',
    status: v.status,
    ins:    v.ins,
    yr:     v.yr,
    notes:  v.notes,
  };
}

export default router;
