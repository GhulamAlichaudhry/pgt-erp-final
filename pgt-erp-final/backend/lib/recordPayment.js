/** Payment + ledger entry + balance, inside the caller's transaction. Used by Payments and by "mark trip Paid". */
import { syncClientBalance, syncVendorBalance } from './syncBalances.js';

const bad = message => Object.assign(new Error(message), { status: 400 });

export function parsePayment(b = {}) {
  const amount = parseInt(b.amount);
  if (!amount || amount <= 0) throw bad('amount must be a positive number');
  if (!['client', 'vendor'].includes(b.partyType)) throw bad('partyType must be client or vendor');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) throw bad('date is required');
  // Only the party named by partyType, so one payment can never count for both sides.
  const clientId = b.partyType === 'client' && b.clientId ? parseInt(b.clientId) : null;
  const vendorId = b.partyType === 'vendor' && b.vendorId ? parseInt(b.vendorId) : null;
  if (b.partyType === 'client' && !clientId) throw bad('clientId required');
  if (b.partyType === 'vendor' && !vendorId) throw bad('vendorId required');
  return { partyType: b.partyType, clientId, vendorId, date: b.date, amount, bank: b.bank || '', method: b.method || 'Online Transfer', ref: b.ref || null };
}

export async function recordPayment(tx, data, userId, options={}) {
  if(data.partyType==='vendor'&&data.ref){
    const referenceKey=String(data.ref).trim().toLowerCase().replace(/\s+/g,' ');
    const clash=await tx.vendorFundEntry.findFirst({where:{vendorId:data.vendorId,referenceKey,type:'out',status:{in:['Pending','Approved']},...(options.vendorFundEntryId?{id:{not:options.vendorFundEntryId}}:{})},select:{id:true}});
    if(clash)throw Object.assign(new Error('This vendor payment reference is already in the trip funds workflow.'),{status:409});
  }
  const p = await tx.payment.create({ data: { ...data, createdById: userId || null } });
  await tx.ledgerEntry.create({
    data: {
      partyType: data.partyType, clientId: data.clientId, vendorId: data.vendorId, entryDate: data.date,
      voucherNo: data.ref || `PAY-${p.id.slice(-6)}`,
      description: `Payment ${data.method}${data.bank ? ' · ' + data.bank : ''}`,
      debit: 0, credit: data.amount, runningBalance: 0, ...(options.tripId?{tripId:options.tripId}:{}),
    },
  });
  if (data.clientId) await syncClientBalance(tx, data.clientId);
  if (data.vendorId) await syncVendorBalance(tx, data.vendorId);
  return p;
}
