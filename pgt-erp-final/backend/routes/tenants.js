// Tenant administration — Super Admin only. All queries run in system context
// so an administrator can inspect and manage every tenant.
import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, superAdminOnly } from '../middleware/auth.js';
import { runAsSystem } from '../lib/tenant.js';

const router = Router();
router.use(authenticate, superAdminOnly);

const tenantSelect = {
  id: true, name: true, slug: true, plan: true, isActive: true, createdAt: true,
  _count: { select: { users: true, trips: true, clients: true, vendors: true, fleet: true } },
};

// GET /v1/admin/tenants
router.get('/', async (_req, res, next) => {
  try {
    const data = await runAsSystem(() => prisma.tenant.findMany({ orderBy: { createdAt: 'asc' }, select: tenantSelect }));
    return res.json({ data });
  } catch (e) { next(e); }
});

// GET /v1/admin/tenants/:id/usage
router.get('/:id/usage', async (req, res, next) => {
  try {
    const data = await runAsSystem(() => prisma.tenant.findUnique({
      where: { id: req.params.id }, select: tenantSelect,
    }));
    if (!data) return res.status(404).json({ error: 'Tenant not found' });
    return res.json({ data });
  } catch (e) { next(e); }
});

// POST /v1/admin/tenants
router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const slug = String(req.body?.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!name || !slug) return res.status(400).json({ error: 'name and slug are required' });
    const exists = await runAsSystem(() => prisma.tenant.findUnique({ where: { slug } }));
    if (exists) return res.status(409).json({ error: 'Slug already in use' });
    const created = await runAsSystem(() => prisma.tenant.create({
      data: { name, slug, plan: req.body?.plan || 'standard' },
    }));
    return res.status(201).json({ data: created });
  } catch (e) { next(e); }
});

// PUT /v1/admin/tenants/:id
router.put('/:id', async (req, res, next) => {
  try {
    const data = {};
    if (req.body?.name) data.name = String(req.body.name).trim();
    if (req.body?.plan) data.plan = String(req.body.plan).trim();
    if (typeof req.body?.isActive === 'boolean') data.isActive = req.body.isActive;
    if (req.params.id === 'default' && data.isActive === false) {
      return res.status(400).json({ error: 'The default tenant cannot be deactivated' });
    }
    const updated = await runAsSystem(() => prisma.tenant.update({ where: { id: req.params.id }, data }));
    return res.json({ data: updated });
  } catch (e) { next(e); }
});

// POST /v1/admin/tenants/:id/users — move an existing user into a tenant
router.post('/:id/users', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'email is required' });
    const tenant = await runAsSystem(() => prisma.tenant.findUnique({ where: { id: req.params.id } }));
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    const user = await runAsSystem(() => prisma.user.findUnique({ where: { email } }));
    if (!user) return res.status(404).json({ error: 'User not found' });
    const updated = await runAsSystem(() => prisma.user.update({
      where: { id: user.id }, data: { tenantId: tenant.id },
    }));
    return res.json({ data: { id: updated.id, email: updated.email, tenantId: updated.tenantId } });
  } catch (e) { next(e); }
});

export default router;
