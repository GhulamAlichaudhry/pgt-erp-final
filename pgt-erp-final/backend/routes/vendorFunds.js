import {Router} from 'express';
import {createHash} from 'node:crypto';
import {prisma} from '../server.js';
import {authenticate} from '../middleware/auth.js';
import {cleanDate,todayIn} from '../lib/agent/dates.js';
import {LIMITED,limitsOf,mayUseProvince} from '../../frontend/src/lib/limits.js';
import {nonnegativeTimeline,fundSummary} from '../../frontend/src/lib/adminFunds.js';
import {tripVendorOwed} from '../lib/balances.js';
import {recordPayment} from '../lib/recordPayment.js';
const router=Router();
router.use(authenticate);
const manager=req=>['Super Admin','Manager Finance','Accounts Manager'].includes(req.user.role);
const fail=(msg,status=400)=>Object.assign(new Error(msg),{status});
const check=(ok,msg,status=400)=>{if(!ok)throw fail(msg,status)};
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
const refKey=s=>s.trim().toLowerCase().replace(/\s+/g,' ');
const methods=['Cash','Online Transfer','Bank transfer','Cheque','RTGS'];
const active=['Pending','Approved'];
const allowed=req=>check(manager(req)||req.limits?.vendorFunds===true,'Vendor funds access required.',403);
async function userFor(db,req,id,enabled=true){
  allowed(req);
  if(!manager(req))check(!id||id===req.user.id,'Only your own vendor funds are available.',403);
  const u=await db.user.findUnique({where:{id:manager(req)?text(id,100):req.user.id},select:{id:true,name:true,role:true,isActive:true,branch:true,limits:true}});
  check(u,'Custodian not found.',404);
  if(enabled)check(u.isActive&&limitsOf(u)?.vendorFunds,'Custodian permission is disabled.',403);
  else check(limitsOf(u)?.vendorFunds||await db.vendorFundEntry.count({where:{custodianId:u.id}}),'Custodian not found.',404);
  return u;
}
async function serial(fn){
  for(let i=0;i<4;i++){
    try{return await prisma.$transaction(fn,{isolationLevel:'Serializable',timeout:20000})}
    catch(e){if(e.code==='P2034'&&i<3)continue;if(e.code==='P2002')throw fail('Reference already recorded; use one unique voucher per payment.',409);throw e}
  }
}
async function tripFor(db,u,id){
  const t=await db.trip.findUnique({where:{id},include:{vendor:{select:{name:true,isActive:true}},vehicle:{select:{reg:true}}}});
  check(t&&mayUseProvince(limitsOf(u),t.province),'Trip outside assigned provinces or not found.',403);
  return t;
}
const present=t=>({id:t.id,vendorId:t.vendorId,vendor:t.vendor.name,vehicle:t.vehicle.reg,province:t.province,owed:Math.max(0,tripVendorOwed(t)),status:t.status});
const sum=r=>r.reduce((n,e)=>n+e.amount,0);
async function checkFunds(db,u,e,previousId=null){
  const rows=await db.vendorFundEntry.findMany({where:{custodianId:u.id}});
  check(rows.every(r=>r.office===(u.branch||'SWL')&&(!r.province||mayUseProvince(limitsOf(u),r.province))),'Earlier office or province funds must be reconciled by Accounts.',409);
  check(nonnegativeTimeline([...rows.filter(r=>r.id!==previousId),e]),'Not enough confirmed vendor funds for this date.',409);
}
async function checkTrip(db,u,e,previousId=null){
  const t=await tripFor(db,u,e.tripId);
  check(t.vendorId===e.vendorId&&t.vendor.isActive&&t.province===e.province,'Trip vendor or province changed. Ask Accounts to review.',409);
  const rows=await db.vendorFundEntry.findMany({where:{tripId:t.id,type:'out',status:{in:active}}});
  check(sum(rows.filter(r=>r.id!==previousId))+e.amount<=Math.max(0,tripVendorOwed(t)),'Amount exceeds the unallocated trip freight.',409);
  const payments=await db.payment.findMany({where:{partyType:'vendor',vendorId:t.vendorId},select:{ref:true}});
  check(!payments.some(p=>p.ref&&refKey(p.ref)===e.referenceKey),'This reference already exists in the vendor ledger.',409);
  return t;
}
const audit=(tx,req,e,action,old=null)=>tx.auditLog.create({data:{table:'vendor_fund_entries',recordId:e.id,action,userId:req.user.id,oldValues:old?JSON.stringify(old):null,newValues:JSON.stringify(e)}});
router.get('/',async(req,res,next)=>{
  try{
    allowed(req);let users=[];
    if(manager(req)){
      const list=await prisma.user.findMany({where:{role:LIMITED},select:{id:true,name:true,role:true,branch:true,isActive:true,limits:true,_count:{select:{vendorFundEntries:true}}},orderBy:{name:'asc'}});
      users=list.filter(u=>limitsOf(u)?.vendorFunds||u._count.vendorFundEntries).map(u=>({id:u.id,name:u.name,branch:u.branch,enabled:!!limitsOf(u)?.vendorFunds&&u.isActive}));
    }
    const id=manager(req)?(text(req.query.custodianId,100)||users[0]?.id):req.user.id;
    if(!id)return res.json({data:{custodians:users,custodian:null,entries:[],today:todayIn(),manager:true}});
    const u=await userFor(prisma,req,id,false);
    const entries=await prisma.vendorFundEntry.findMany({where:{custodianId:u.id},orderBy:[{date:'desc'},{createdAt:'desc'}]});
    if(!manager(req))check(entries.every(r=>r.office===(u.branch||'SWL')&&(!r.province||mayUseProvince(limitsOf(u),r.province))),'Previous funds are outside your current scope. Ask Accounts to reconcile.',409);
    return res.json({data:{custodians:users,custodian:{id:u.id,name:u.name,branch:u.branch,enabled:!!limitsOf(u)?.vendorFunds&&u.isActive},entries,today:todayIn(),manager:manager(req)}});
  }catch(e){next(e)}
});
router.get('/trips/:id',async(req,res,next)=>{
  try{
    allowed(req);const u=await userFor(prisma,req,text(req.query.custodianId,100)||req.user.id);
    const id=Number(req.params.id);check(Number.isSafeInteger(id)&&id>0,'Invalid trip ID.');
    const t=await tripFor(prisma,u,id),rows=await prisma.vendorFundEntry.findMany({where:{tripId:id,type:'out',status:{in:active}}});
    const linked=sum(rows.filter(e=>e.status==='Approved')),pending=sum(rows.filter(e=>e.status==='Pending'));
    const entries=rows.filter(e=>manager(req)||e.custodianId===u.id);
    const own=await prisma.vendorFundEntry.findMany({where:{custodianId:u.id}});
    if(!manager(req))check(own.every(r=>r.office===(u.branch||'SWL')&&(!r.province||mayUseProvince(limitsOf(u),r.province))),'Previous funds require reconciliation.',409);
    // Unlinked historical payments cannot be attributed to an individual trip.
    const payments=await prisma.payment.findMany({where:{partyType:'vendor',vendorId:t.vendorId},select:{amount:true,vendorFundEntry:{select:{id:true}}}});
    const historic=payments.filter(p=>!p.vendorFundEntry).reduce((n,p)=>n+p.amount,0);
    return res.json({data:{trip:present(t),entries,linked,pending,remaining:Math.max(0,tripVendorOwed(t)-linked-pending),historicalUnallocated:historic,available:fundSummary(own).available,today:todayIn()}});
  }catch(e){next(e)}
});
router.post('/entries',async(req,res,next)=>{
  try{
    allowed(req);const b=req.body||{},type=text(b.type,20);
    check(['in','out','request','return'].includes(type),'Unknown vendor funds entry.');
    const date=cleanDate(b.date),amount=Number(b.amount),source=text(b.source,160),method=text(b.method,40),reference=text(b.reference,120),note=text(b.note,500),key=text(b.requestId,100);
    check(date&&date<=todayIn(),'Choose a real date, not in the future.');
    check(Number.isSafeInteger(amount)&&amount>0&&amount<=100000000,'Enter a positive whole rupee amount.');
    check(source&&reference&&note&&methods.includes(method),'Source/payee, method, unique reference and note are required.');
    check(/^[a-zA-Z0-9_-]{16,100}$/.test(key),'Missing request identifier.');
    const id='vf_'+createHash('sha256').update(req.user.id+'\0'+key).digest('hex');
    const row=await serial(async tx=>{
      const u=await userFor(tx,req,b.custodianId);
      const e={id,custodianId:u.id,office:u.branch||'SWL',type,status:type==='in'&&manager(req)?'Approved':'Pending',date,amount,source,method,reference,referenceKey:refKey(reference),note,creatorId:req.user.id,reviewerId:type==='in'&&manager(req)?req.user.id:null};
      if(type==='out'){
        const tripId=Number(b.tripId);check(Number.isSafeInteger(tripId)&&tripId>0,'Save the trip before recording a payment.');
        const t=await tripFor(tx,u,tripId);
        Object.assign(e,{tripId,vendorId:t.vendorId,province:t.province,vendorName:t.vendor.name,vehicle:t.vehicle.reg});
      }
      const prior=await tx.vendorFundEntry.findUnique({where:{id}});
      if(prior){check(['custodianId','type','date','amount','source','method','reference','note','tripId','vendorId'].every(k=>(prior[k]??null)===(e[k]??null)),'This request already saved different details.',409);return prior}
      if(type==='out')await checkTrip(tx,u,e);
      await checkFunds(tx,u,e);
      const result=await tx.vendorFundEntry.create({data:e});await audit(tx,req,result,'create');return result;
    });
    res.status(201).json({data:row});
  }catch(e){next(e)}
});
router.post('/entries/:id/decision',async(req,res,next)=>{
  try{
    check(manager(req),'Only Accounts may approve or reject vendor funds.',403);
    const decision=text(req.body?.decision,20),note=text(req.body?.note,500);check(['Approved','Rejected'].includes(decision)&&note,'Review decision and note required.');
    const result=await serial(async tx=>{
      const old=await tx.vendorFundEntry.findUnique({where:{id:text(req.params.id,100)}});
      check(old,'Entry not found.',404);
      if(old.status!=='Pending'){check(old.status===decision,'This entry was already decided.',409);return old}
      let payment=null;
      if(decision==='Approved'){
        const u=await userFor(tx,req,old.custodianId);
        await checkFunds(tx,u,{...old,status:'Approved'},old.id);
        if(old.type==='out'){
          await checkTrip(tx,u,old,old.id);
          payment=await recordPayment(tx,{id:'vfp_'+old.id,partyType:'vendor',clientId:null,vendorId:old.vendorId,date:old.date,amount:old.amount,bank:old.source,method:old.method,ref:old.reference},old.creatorId,{vendorFundEntryId:old.id,tripId:old.tripId});
          await tx.auditLog.create({data:{table:'payments',recordId:payment.id,action:'create',newValues:JSON.stringify(payment),userId:req.user.id}});
        }
      }
      const row=await tx.vendorFundEntry.update({where:{id:old.id},data:{status:decision,reviewerId:req.user.id,reviewNote:note,paymentId:payment?.id||null}});
      await audit(tx,req,row,'decision',old);return row;
    });
    res.json({data:result});
  }catch(e){next(e)}
});
export default router;
