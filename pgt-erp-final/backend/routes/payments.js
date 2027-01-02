// routes/payments.js — Client & Vendor payment CRUD with ledger + balance sync
import { Router } from 'express';
import { prisma }  from '../server.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { checkSmallAmount } from '../lib/dataChecks.js';
import { syncClientBalance, syncVendorBalance } from '../lib/syncBalances.js';
import { parsePayment, recordPayment } from '../lib/recordPayment.js';
import { listReceiptClients, listOwnReceipts, createOwnReceipt } from '../lib/limitedReceipts.js';
import { writeAudit } from '../lib/audit.js';

const router = Router();
router.use(authenticate);

// Only the separately enabled Limited Entry permission can reach these endpoints.
const receiptOnly=(req,res,next)=>req.limits?.receipts===true?next():res.status(403).json({error:'Receive Payments is not enabled for this account'});
router.get('/receipt-clients', receiptOnly, async(req,res,next)=>{
  try{return res.json({data:await listReceiptClients(prisma)});}catch(e){next(e);}
});
router.get('/receipts', receiptOnly, async(req,res,next)=>{
  try{return res.json(await listOwnReceipts(prisma,req.user.id,req.query.month));}catch(e){next(e);}
});
router.post('/receipts', receiptOnly, async(req,res,next)=>{
  try{const result=await createOwnReceipt(prisma,req.body,req.user.id,req.ip);return res.status(result.created?201:200).json({data:result.data});}catch(e){next(e);}
});

// GET /v1/payments?partyType=client&clientId=1
router.get('/', async (req, res, next) => {
  try {
    const { partyType, clientId, vendorId } = req.query;
    const where = {};
    if (partyType)  where.partyType = partyType;
    if (clientId)   where.clientId  = parseInt(clientId);
    if (vendorId)   where.vendorId  = parseInt(vendorId);
    // A limited user with the Vendors page sees payments to vendors only, never money from clients.
    if (req.limits) where.partyType = 'vendor';
    const payments = await prisma.payment.findMany({ where, orderBy:{ date:'desc' } });
    return res.json({ data: payments });
  } catch(e) { next(e); }
});

// GET /v1/payments/banks — get all saved custom banks (must be before /:id)
router.get('/banks', async (req, res, next) => {
  try {
    const options = await prisma.customOption.findMany({
      where: { category: 'bank' },
      orderBy: { value: 'asc' }
    });
    return res.json({ data: options.map(o => o.value) });
  } catch(e) { next(e); }
});

// POST /v1/payments — record a new payment + ledger entry + sync stored balance
router.post('/', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const data = parsePayment(req.body);
    checkSmallAmount(data.amount, req.body.confirmSmall);
    const payment = await prisma.$transaction(tx => recordPayment(tx, data, req.user?.id),{isolationLevel:'Serializable'});

    await writeAudit(prisma, {
      table: 'payments', recordId: payment.id, action: 'create',
      newValues: payment, userId: req.user?.id,
    });

    return res.status(201).json({ data: payment });
  } catch(e) { next(e); }
});

// PUT /v1/payments/:id — edit a payment (audit trail) + re-sync balance
router.put('/:id', requireRole('Accounts Manager'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const b = req.body;
    const existing = await prisma.payment.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Payment not found' });
    if(await prisma.vendorFundEntry.findUnique({where:{paymentId:id}}))return res.status(409).json({error:'This payment belongs to an approved trip-funds voucher. Ask Accounts to reconcile; do not edit the ledger payment separately.'});

    const newAmount = b.amount !== undefined ? parseInt(b.amount) : existing.amount;
    if (!newAmount || newAmount <= 0) return res.status(400).json({ error: 'amount must be a positive number' });
    if (newAmount !== existing.amount) checkSmallAmount(newAmount, b.confirmSmall);

    const payment = await prisma.$transaction(async (tx) => {
      if(existing.partyType==='vendor'&&(b.ref??existing.ref)){const referenceKey=String(b.ref??existing.ref).trim().toLowerCase().replace(/\s+/g,' ');if(await tx.vendorFundEntry.findFirst({where:{vendorId:existing.vendorId,referenceKey,type:'out',status:{in:['Pending','Approved']}}}))throw Object.assign(new Error('This reference is already in the trip funds workflow.'),{status:409});}
      const updated = await tx.payment.update({
        where: { id },
        data: {
          date:      b.date    || existing.date,
          amount:    newAmount,
          bank:      b.bank    ?? existing.bank,
          method:    b.method  ?? existing.method,
          ref:       b.ref     ?? existing.ref,
          isEdited:  true,
          oldAmount: existing.amount,
          editedAt:  new Date().toLocaleString('en-PK'),
          editedBy:  req.user?.name || req.user?.email || 'user',
        }
      });
      if (updated.clientId) await syncClientBalance(tx, updated.clientId);
      if (updated.vendorId) await syncVendorBalance(tx, updated.vendorId);
      return updated;
    },{isolationLevel:'Serializable'});

    await writeAudit(prisma, {
      table: 'payments', recordId: id, action: 'update',
      oldValues: existing, newValues: payment, userId: req.user?.id,
    });

    return res.json({ data: payment });
  } catch(e) { next(e); }
});


export default router;
