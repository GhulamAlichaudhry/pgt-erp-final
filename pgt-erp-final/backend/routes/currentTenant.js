// GET /v1/tenant — the tenant the current request is operating in.
import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.tenantId } });
    return res.json({ data: tenant ? {
      id: tenant.id, name: tenant.name, slug: tenant.slug,
      plan: tenant.plan, isActive: tenant.isActive,
    } : { id: req.tenantId, name: 'Unknown tenant', slug: '', plan: 'standard', isActive: false } });
  } catch (e) { next(e); }
});

export default router;
