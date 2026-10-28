import { Router } from 'express';
import { prisma } from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { fetchFbrReference, publicFbrStatus } from '../lib/fbr.js';
import { loadSeller } from '../lib/fbrInvoice.js';
import {
  PROVINCES,
  SALE_TYPES,
  TAX_CLASSIFICATION_NOTES,
  UOM_SUGGESTIONS,
  DEFAULT_SALE_TYPE,
  DEFAULT_SCENARIO_ID,
  DEFAULT_UOM,
} from '../lib/fbrCatalog.js';

const router = Router();
router.use(authenticate);

const SELLER_FIELDS = [
  'businessName', 'ntnCnic', 'province', 'address', 'phone', 'email',
  'bankName', 'bankAccount', 'bankNumber', 'scenarioId', 'defaultSaleType',
];

function cleanSeller(body) {
  const data = {};
  for (const key of SELLER_FIELDS) {
    if (body[key] == null) continue;
    data[key] = String(body[key]).trim();
  }
  if (data.scenarioId && !/^SN\d{3}$/.test(data.scenarioId)) {
    const error = new Error('Scenario id must look like SN019.');
    error.status = 400;
    throw error;
  }
  return data;
}

router.get('/status', async (req, res, next) => {
  try {
    const seller = await loadSeller(prisma);
    return res.json({
      data: {
        ...publicFbrStatus(),
        seller,
        provinces: PROVINCES,
        saleTypes: SALE_TYPES,
        uomSuggestions: UOM_SUGGESTIONS,
        defaults: {
          saleType: DEFAULT_SALE_TYPE,
          scenarioId: DEFAULT_SCENARIO_ID,
          uom: DEFAULT_UOM,
        },
        notes: TAX_CLASSIFICATION_NOTES,
      },
    });
  } catch (e) { next(e); }
});

router.get('/seller', async (req, res, next) => {
  try {
    return res.json({ data: await loadSeller(prisma) });
  } catch (e) { next(e); }
});

router.put('/seller', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const data = cleanSeller(req.body || {});
    const row = await prisma.sellerProfile.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });
    return res.json({ data: await loadSeller(prisma, process.env) || row });
  } catch (e) { next(e); }
});

router.get('/services', async (req, res, next) => {
  try {
    const rows = await prisma.serviceCode.findMany({ orderBy: [{ isDefault: 'desc' }, { name: 'asc' }] });
    return res.json({ data: rows });
  } catch (e) { next(e); }
});

function cleanService(body) {
  const name = String(body.name || '').trim();
  const hsCode = String(body.hsCode || '').trim();
  if (!name) {
    const error = new Error('Service name is required.');
    error.status = 400;
    throw error;
  }
  if (!hsCode) {
    const error = new Error('HS code is required.');
    error.status = 400;
    throw error;
  }
  return {
    name,
    hsCode,
    uom: String(body.uom || DEFAULT_UOM).trim(),
    saleType: String(body.saleType || DEFAULT_SALE_TYPE).trim(),
    rate: String(body.rate || '16%').trim(),
    sroScheduleNo: String(body.sroScheduleNo || '').trim() || null,
    sroItemSerialNo: String(body.sroItemSerialNo || '').trim() || null,
    isDefault: Boolean(body.isDefault),
  };
}

router.post('/services', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const data = cleanService(req.body || {});
    const row = await prisma.$transaction(async (tx) => {
      if (data.isDefault) await tx.serviceCode.updateMany({ data: { isDefault: false } });
      return tx.serviceCode.create({ data });
    });
    return res.status(201).json({ data: row });
  } catch (e) { next(e); }
});

router.put('/services/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const data = cleanService(req.body || {});
    const row = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.serviceCode.updateMany({ where: { id: { not: id } }, data: { isDefault: false } });
      }
      return tx.serviceCode.update({ where: { id }, data });
    });
    return res.json({ data: row });
  } catch (e) { next(e); }
});

router.delete('/services/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const used = await prisma.client.count({ where: { serviceCodeId: id } });
    if (used) {
      return res.status(409).json({ error: 'This service is still mapped to a client. Clear it there first.' });
    }
    await prisma.serviceCode.delete({ where: { id } });
    return res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/buyer-lookup', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const registrationNo = String(req.body?.registrationNo || '').replace(/[\s-]/g, '');
    if (!registrationNo) return res.status(400).json({ error: 'Registration number is required.' });
    const result = await fetchFbrReference('regType', { body: { Registration_No: registrationNo } });
    if (!result.ok && result.status === 0) return res.status(409).json({ error: result.error });
    if (!result.ok) return res.status(502).json({ error: result.error, data: result.data });
    return res.json({ data: result.data });
  } catch (e) { next(e); }
});

router.get('/reference/:kind', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const result = await fetchFbrReference(req.params.kind);
    if (!result.ok && result.status === 0) return res.status(409).json({ error: result.error });
    if (!result.ok) return res.status(502).json({ error: result.error });
    return res.json({ data: result.data });
  } catch (e) { next(e); }
});

export default router;
