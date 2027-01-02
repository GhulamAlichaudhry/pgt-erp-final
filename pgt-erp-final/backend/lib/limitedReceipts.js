// Dedicated least-privilege receipt recording. Reuses the existing Payment + LedgerEntry
// transaction and balance sync; there is no Expense entry and no new financial formula.
import { createHash } from 'node:crypto';
import { cleanDate, todayIn } from './agent/dates.js';
import { recordPayment } from './recordPayment.js';
import { checkSmallAmount } from './dataChecks.js';

const fail = (message,status=400,code) => Object.assign(new Error(message), {status,...(code?{code}:{})});
const methods = ['Online Transfer','Cash','Cheque','RTGS'];
const integer = (v,max) => {
  if (!/^\d+$/.test(String(v??''))) return null;
  const n=Number(v);return Number.isSafeInteger(n)&&n>0&&n<=max?n:null;
};
const field = (v,max) => {
  if(typeof v!=='string' || v.trim().length>max) throw fail('Invalid receipt text');
  return v.trim();
};
export function parseReceipt(body={},today=todayIn()) {
  if(body.partyType !== undefined && body.partyType !== 'client' || body.vendorId != null) throw fail('Only client receipts are allowed',403);
  const clientId=integer(body.clientId,2147483647),amount=integer(body.amount,2000000000);
  if(!clientId)throw fail('Choose an active client');
  if(!amount)throw fail('Enter a positive whole-number amount in rupees');
  const date=cleanDate(body.date);
  if(!date||date>today)throw fail('Choose a valid date, not in the future');
  const method=String(body.method||'');
  if(!methods.includes(method))throw fail('Choose a valid payment method');
  const bank=field(body.bank??'',120)||(method==='Cash'?'Cash':'');
  if(!bank)throw fail('Enter the account money was received into');
  const ref=field(body.ref??'',120);
  if(!ref)throw fail('Enter a receipt number or transaction reference');
  const key=String(body.requestId||'');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key))throw fail('Invalid request reference. Refresh and try again.');
  return { key, data:{partyType:'client',clientId,vendorId:null,amount,date,method,bank,ref} };
}
const select={id:true,clientId:true,amount:true,date:true,bank:true,method:true,ref:true,createdAt:true,client:{select:{name:true}}};
const present=p=>({id:p.id,clientId:p.clientId,client:p.client?.name||'',amount:p.amount,date:p.date,bank:p.bank,method:p.method,ref:p.ref,createdAt:p.createdAt});
const same=(p,d,uid)=>p.createdById===uid&&p.partyType==='client'&&p.clientId===d.clientId&&p.amount===d.amount&&p.date===d.date&&p.method===d.method&&p.bank===d.bank&&p.ref===d.ref;
export async function listReceiptClients(db) {
  return db.client.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}});
}
export async function listOwnReceipts(db,userId,month) {
  if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw fail('Choose a valid month');
  const rows=await db.payment.findMany({where:{partyType:'client',createdById:userId,date:{startsWith:month}},select,orderBy:[{date:'desc'},{createdAt:'desc'}],take:1001});
  return {data:rows.slice(0,1000).map(present),truncated:rows.length>1000};
}
export async function createOwnReceipt(db,body,userId,ip,today=todayIn()) {
  if(!userId)throw fail('Sign in first',401);
  const {key,data}=parseReceipt(body,today);
  const id='rcpt_'+createHash('sha256').update(userId+':'+key.toLowerCase()).digest('hex');
  const existing=async db=>{
    const row=await db.payment.findUnique({where:{id},include:{client:{select:{name:true}}}});
    if(!row)return null;
    if(!same(row,data,userId))throw fail('This request has already saved a different receipt. Refresh before trying again.',409);
    return {data:present(row),created:false};
  };
  // Serializability also prevents two simultaneous exact duplicates with different request IDs.
  for(let attempt=0;attempt<3;attempt++){
    try{
      return await db.$transaction(async tx=>{
        const prev=await existing(tx);if(prev)return prev;
        checkSmallAmount(data.amount,body.confirmSmall===true);
        const client=await tx.client.findFirst({where:{id:data.clientId,isActive:true},select:{id:true,name:true}});
        if(!client)throw fail('Active client not found',404);
        const duplicate=await tx.payment.findFirst({where:{partyType:'client',clientId:data.clientId,ref:{equals:data.ref,mode:'insensitive'}},select:{id:true}});
        if(duplicate)throw fail('A receipt with this reference is already recorded for this client. Ask Accounts to check; do not enter it again.',409,'DUPLICATE_RECEIPT');
        const p=await recordPayment(tx,{...data,id},userId);
        // Audit and payment commit together; any failure rolls everything back.
        await tx.auditLog.create({data:{table:'payments',recordId:p.id,action:'create',newValues:JSON.stringify(p),userId,ip:ip||null}});
        return {data:present({...p,client}),created:true};
      },{isolationLevel:'Serializable'});
    }catch(e){
      if(e.code==='P2002'){const prev=await existing(db);if(prev)return prev;throw e;}
      if(e.code==='P2034'&&attempt<2)continue;
      if(e.code==='P2034')throw fail('Another payment was saved at the same time. Please try again.',409);
      throw e;
    }
  }
  throw fail('Receipt not saved. Please try again.',409);
}
