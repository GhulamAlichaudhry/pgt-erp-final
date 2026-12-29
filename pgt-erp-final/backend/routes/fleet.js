// routes/fleet.js — vehicle numbers used on trips
// PGT hires every vehicle from its vendors, so there is nothing to manage here. The table stays because
// each trip points to a vehicle, and the trip form suggests the numbers used before. Saving a trip adds new ones.
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// GET /v1/fleet
router.get('/', async (req, res, next) => {
  try {
    return res.json({ data: await prisma.fleet.findMany({ select: { id: true, reg: true, type: true }, orderBy: { reg: 'asc' } }) });
  } catch (e) { next(e); }
});

export default router;
