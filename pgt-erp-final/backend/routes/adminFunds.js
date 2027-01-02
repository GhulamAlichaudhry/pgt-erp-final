import { Router } from 'express';
import { createHash } from 'node:crypto';
import { prisma } from '../server.js';
import { authenticate } from '../middleware/auth.js';
import { todayIn } from '../lib/agent/dates.js';
import { LIMITED, limitsOf } from '../../frontend/src/lib/limits.js';
import { adminCatalog, getFund, getHead, nonnegativeTimeline } from '../../frontend/src/lib/adminFunds.js';

const router=Router();
router.use(authenticate);
const MANAGERS=['Super Admin','Manager Finance','Accounts Manager'];
const manager=req=>MANAGERS.includes(req.user.role);
const fault=(status,message)=>Object.assign(new Error(message),{status});
const check=(ok,status,message)=>{if(!ok)throw fault(status,message)};
const txt=(v,max=200)=>String(v??'').trim().slice(0,max);
const refKey=v=>v.trim().toLowerCase().replace(/\s+/g,' ');
const validDate=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||v>todayIn())return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;};
const uuid=/^[a-zA-Z0-9_-]{16,100}$/;
const bankMethods=['Cash','Bank transfer','Cheque','Online Transfer','RTGS'];
const entrySelect={id:true,custodianId:true,office:true,fundCode:true,headCode:true,type:true,status:true,date:true,amount:true,party:true,method:true,reference:true,description:true,evidence:true,creatorId:true,reviewerId:true,reviewNote:true,expenseId:true,reversesId:true,createdAt:true,updatedAt:true};
function authorized(req){check(manager(req)||req.limits?.adminFunds===true,403,'Administrative fund access required.')}
async function target(tx,req,id,active=true){
  authorized(req);
  if(!manager(req))check(!id||id===req.user.id,403,'Only your assigned funds are accessible.');
  const user=await tx.user.findUnique({where:{id:manager(req)?txt(id,100):req.user.id},select:{id:true,name:true,branch:true,isActive:true,role:true,limits:true}});
  check(user,404,'Custodian not found.');
  if(active) check(user.isActive&&limitsOf(user)?.adminFunds,403,'Custodian does not have administrative fund access.');
  else if(!limitsOf(user)?.adminFunds) check(manager(req)&&await tx.adminFundEntry.count({where:{custodianId:user.id}})>0,403,'No fund history for this custodian.');
  return user;
}
function parse(body,req,user){
  const type=txt(body.type,20), fundCode=txt(body.fundCode,30), headCode=type==='out'?txt(body.headCode,40):null;
  check(['in','out','request','return'].includes(type),400,'Invalid entry type.');
  const {funds}=adminCatalog(limitsOf(user)), f=funds.find(x=>x.id===fundCode);
  check(f,403,'This fund is not assigned.');
  if(type==='out')check(getHead(headCode)&&f.heads.includes(getHead(headCode).groupCode),403,'This expense head is not assigned to the selected fund.');
  const date=txt(body.date,10),amount=Number(body.amount);
  check(validDate(date),400,'Use a real date, not in the future.');
  check(Number.isSafeInteger(amount)&&amount>0&&amount<=100000000,400,'Enter a whole rupee amount between 1 and 100,000,000.');
  const reference=txt(body.reference,120),party=txt(body.party,160),description=txt(body.description,500),method=txt(body.method,50),requestId=txt(body.requestId,100);
  check(reference&&party&&description,400,'Source/payee, unique reference and description are required.');
  check(bankMethods.includes(method),400,'Choose a valid payment method.');
  check(uuid.test(requestId),400,'Missing request identifier.');
  const status=type==='in'&&manager(req)?'Approved':type==='out'&&body.requireApproval!==true?'Approved':'Pending';
  return {custodianId:user.id,office:user.branch||'SWL',fundCode,headCode,type,status,date,amount,party,method,reference,referenceKey:refKey(reference),description,evidence:txt(body.evidence,200)||null,creatorId:req.user.id,reviewerId:status==='Approved'&&manager(req)?req.user.id:null,requestId};
}
const idOf=(actor,id)=>'af_'+createHash('sha256').update(actor+'\0'+id).digest('hex');
async function serial(fn){
  for(let i=0;i<5;i++){
    try{return await prisma.$transaction(fn,{isolationLevel:'Serializable',timeout:15000});}
    catch(e){if(e.code==='P2034'&&i<4)continue;if(e.code==='P2002'){if(i<4)continue;throw fault(409,'Reference already recorded. Use a unique voucher reference.');}throw e;}
  }
}
async function audit(tx,req,entry,action,old=null){
  await tx.auditLog.create({data:{table:'admin_fund_entries',recordId:entry.id,action,userId:req.user.id,oldValues:old?JSON.stringify(old):null,newValues:JSON.stringify(entry)}});
}
async function checkTimeline(tx,entry,existingId=null){
  const rows=await tx.adminFundEntry.findMany({where:{custodianId:entry.custodianId,fundCode:entry.fundCode},select:{id:true,type:true,status:true,date:true,amount:true}});
  const next=[...rows.filter(r=>r.id!==existingId),entry];
  check(nonnegativeTimeline(next),409,'Not enough confirmed funds for this date. Request funds or correct earlier entries first.');
}
async function postExpense(tx,e){
  if(e.type!=='out'&&e.type!=='refund')return null;
  const head=getHead(e.headCode);check(head,409,'Expense head mapping missing.');
  const kind=e.type==='refund'?'in':'out';
  // Existing financial reports use these ordinary Expense records, not fund transfers.
  const entries=await tx.expense.groupBy({by:['type'],where:{office:e.office,date:{lte:e.date}},_sum:{amt:true}});
  const balance=entries.reduce((s,row)=>s+(row.type==='in'?1:-1)*(row._sum.amt||0),0)+(kind==='in'?e.amount:-e.amount);
  return tx.expense.create({data:{date:e.date,cat:head.parent,desc:'['+e.headCode+' · '+e.fundCode+' · '+e.reference+'] '+e.description,amt:e.amount,type:kind,office:e.office,bank:e.method,balance,createdById:e.creatorId}});
}
const sameEntry=(a,b)=>['custodianId','office','fundCode','headCode','type','date','amount','party','method','reference','description','evidence','creatorId','requestId'].every(k=>(a[k]??null)===(b[k]??null));
router.get('/',async(req,res,next)=>{
  try{
    authorized(req);
    let users=[];
    if(manager(req)){
      const all=await prisma.user.findMany({where:{role:LIMITED},select:{id:true,name:true,branch:true,isActive:true,role:true,limits:true,_count:{select:{adminFundEntries:true}}},orderBy:{name:'asc'}});
      users=all.filter(u=>limitsOf(u)?.adminFunds||u._count.adminFundEntries>0).map(u=>({id:u.id,name:u.name,branch:u.branch,isActive:u.isActive,enabled:!!limitsOf(u)?.adminFunds}));
    }
    const id=manager(req)?(txt(req.query.custodianId,100)||users[0]?.id):req.user.id;
    if(!id)return res.json({data:{custodians:users,custodian:null,funds:[],heads:[],entries:[],manager:true,today:todayIn()}});
    const u=await target(prisma,req,id,false);
    const entries=await prisma.adminFundEntry.findMany({where:{custodianId:u.id},select:entrySelect,orderBy:[{date:'asc'},{createdAt:'asc'},{id:'asc'}]});
    const limits=limitsOf(u)||{}, catalog=adminCatalog(limits);
    // Admin retains read-only access to historical closed/revoked funds for reconciliation.
    if(manager(req)){
      const {HEADS}=await import('../../frontend/src/lib/adminFunds.js');
      for(const e of entries){
        const f=getFund(e.fundCode);
        if(f&&!catalog.funds.some(x=>x.id===f.id))catalog.funds.push({...f,closed:true,heads:[]});
        const h=getHead(e.headCode);
        if(h&&!catalog.heads.some(x=>x.code===h.groupCode)){const parent=HEADS.find(x=>x.code===h.groupCode);if(parent)catalog.heads.push(parent);}
      }
    } else {
      // Do not expose categories or fund history that have since been removed.
      const allowed=new Set(catalog.funds.map(f=>f.id));
      const allowedHeads=new Set(catalog.heads.flatMap(h=>h.sub.map(s=>s.code)));
      const denied=entries.filter(e=>!allowed.has(e.fundCode)||e.office!==(u.branch||'SWL')||(e.headCode&&!allowedHeads.has(e.headCode)));
      // An active fund with revoked history must first be reconciled by Accounts, never expose balances partially.
      const blocked=new Set(denied.map(e=>e.fundCode));
      catalog.funds=catalog.funds.filter(f=>!blocked.has(f.id));
      const visible=new Set(catalog.funds.map(f=>f.id));
      return res.json({data:{custodians:[],custodian:{id:u.id,name:u.name,branch:u.branch,enabled:true},...catalog,entries:entries.filter(e=>visible.has(e.fundCode)),manager:false,today:todayIn()}});
    }
    res.json({data:{custodians:users,custodian:{id:u.id,name:u.name,branch:u.branch,enabled:!!limitsOf(u)?.adminFunds&&u.isActive},...catalog,entries,manager:true,historyPending:(await historyRequests(prisma,u)).filter(r=>r.status==='Pending').length,today:todayIn()}});
  }catch(e){next(e)}
});
// Original register entries are queried in place, never copied into the new fund ledger.
// A correction is a request plus an immutable decision in the existing backed-up audit log.
const HISTORY_AUDIT='admin_history_correction';
const historicalWhere=u=>({office:u.branch||'SWL',cat:{in:adminCatalog(limitsOf(u)).heads.map(h=>h.parent)},adminFundEntry:null,installment:null,type:{in:['in','out']}});
const historicalSelect={id:true,date:true,cat:true,desc:true,amt:true,type:true,office:true,bank:true,createdById:true};
const historicalSnapshot=e=>({id:e.id,date:e.date,cat:e.cat,desc:e.desc,amt:e.amt,type:e.type,office:e.office,bank:e.bank,createdById:e.createdById});
const safeHistorical=e=>{const {createdById,...row}=e;return row};
const canCorrect=(e,u)=>!e.createdById||e.createdById===u.id;
const parseAudit=s=>{try{return JSON.parse(s)}catch{return null}};
async function historyRequests(tx,u){
  const reqs=await tx.auditLog.findMany({where:{table:HISTORY_AUDIT,action:'request',userId:u.id},orderBy:{id:'desc'}});
  const decisions=reqs.length?await tx.auditLog.findMany({where:{table:HISTORY_AUDIT,action:{in:['Approved','Rejected']},recordId:{in:reqs.map(r=>String(r.id))}},orderBy:{id:'desc'}}):[];
  const byId=new Map(decisions.map(d=>[d.recordId,d]));
  return reqs.flatMap(r=>{
    const before=parseAudit(r.oldValues),info=parseAudit(r.newValues),d=byId.get(String(r.id));
    if(!before||!info)return [];
    return [{id:r.id,expenseId:before.id,before:safeHistorical(before),changes:info.changes,reason:info.reason,status:d?.action||'Pending',note:parseAudit(d?.newValues)?.note||'',date:r.createdAt,raw:r}];
  });
}
router.get('/history',async(req,res,next)=>{
  try{
    authorized(req);
    const u=await target(prisma,req,txt(req.query.custodianId,100)||req.user.id,!manager(req));
    const rows=await prisma.expense.findMany({where:historicalWhere(u),select:historicalSelect,orderBy:[{date:'desc'},{id:'desc'}]});
    const visible=new Set(rows.map(e=>e.id));
    const permitted=historicalWhere(u).cat.in;
    const requests=(await historyRequests(prisma,u)).filter(r=>manager(req)||(visible.has(r.expenseId)&&r.before.office===(u.branch||'SWL')&&permitted.includes(r.before.cat)&&permitted.includes(r.changes.cat))).map(({raw,...r})=>r);
    res.json({data:{rows:rows.map(e=>({...safeHistorical(e),canCorrect:!manager(req)&&canCorrect(e,u)})),requests}});
  }catch(e){next(e)}
});
router.post('/history/corrections',async(req,res,next)=>{
  try{
    authorized(req);check(!manager(req),403,'Custodians submit corrections; Accounts reviews them.');
    const b=req.body||{},id=Number(b.expenseId);
    check(Number.isSafeInteger(id)&&id>0,400,'Invalid expense ID.');
    const reason=txt(b.reason,500);check(reason,400,'Explain why this entry must be corrected.');
    const result=await serial(async tx=>{
      const u=await target(tx,req,req.user.id,true);
      const e=await tx.expense.findFirst({where:{...historicalWhere(u),id},select:historicalSelect});
      check(e&&canCorrect(e,u),403,'You may correct only your own or unassigned legacy entries in your authorized heads.');
      const changes={date:txt(b.date,10),cat:txt(b.cat,120),desc:txt(b.desc,500),amt:Number(b.amt)};
      check(validDate(changes.date),400,'Choose a valid date.');
      check(historicalWhere(u).cat.in.includes(changes.cat),403,'That expense head is not assigned.');
      check(changes.desc&&Number.isSafeInteger(changes.amt)&&changes.amt>0&&changes.amt<=100000000,400,'Enter a description and whole rupee amount.');
      check(Object.entries(changes).some(([k,v])=>e[k]!==v),400,'No change was entered.');
      const requests=await historyRequests(tx,u);
      check(!requests.some(r=>r.expenseId===id&&r.status==='Pending'),409,'This entry already has a pending correction.');
      const r=await tx.auditLog.create({data:{table:HISTORY_AUDIT,recordId:String(id),action:'request',userId:u.id,oldValues:JSON.stringify(historicalSnapshot(e)),newValues:JSON.stringify({changes,reason})}});
      return {id:r.id,expenseId:id,status:'Pending'};
    });
    res.status(201).json({data:result});
  }catch(e){next(e)}
});
router.post('/history/corrections/:id/decision',async(req,res,next)=>{
  try{
    check(manager(req),403,'Only Accounts may review historical corrections.');
    const id=Number(req.params.id),decision=txt(req.body?.decision,20),note=txt(req.body?.note,500);
    check(Number.isSafeInteger(id)&&id>0&&['Approved','Rejected'].includes(decision)&&note,400,'Choose a decision and enter a review note.');
    const result=await serial(async tx=>{
      const r=await tx.auditLog.findUnique({where:{id}});
      check(r?.table===HISTORY_AUDIT&&r.action==='request'&&r.userId,404,'Correction request not found.');
      const prior=await tx.auditLog.findFirst({where:{table:HISTORY_AUDIT,recordId:String(id),action:{in:['Approved','Rejected']}}});
      if(prior){check(prior.action===decision,409,'This correction was already decided.');return {id,status:prior.action}}
      const before=parseAudit(r.oldValues),info=parseAudit(r.newValues);
      check(before&&info,409,'Invalid correction snapshot.');
      if(decision==='Approved'){
        const u=await target(tx,req,r.userId,true);
        const current=await tx.expense.findFirst({where:{...historicalWhere(u),id:before.id},select:historicalSelect});
        check(current&&canCorrect(current,u),409,'The expense is no longer in the custodian’s scope.');
        check(JSON.stringify(historicalSnapshot(current))===JSON.stringify(before),409,'The original entry changed. Reject and request a fresh correction.');
        check(historicalWhere(u).cat.in.includes(info.changes.cat),403,'The corrected head is no longer authorized.');
        // Only approved edits to the one original row. The legacy cached balance is not
        // a fund balance; all cash reports derive amounts from their source entries.
        await tx.expense.update({where:{id:before.id},data:info.changes});
      }
      await tx.auditLog.create({data:{table:HISTORY_AUDIT,recordId:String(id),action:decision,userId:req.user.id,oldValues:r.oldValues,newValues:JSON.stringify({...info,note,expenseId:before.id})}});
      return {id,status:decision};
    });
    res.json({data:result});
  }catch(e){next(e)}
});
router.post('/entries',async(req,res,next)=>{
  try{
    const b=req.body||{};
    const result=await serial(async tx=>{
      const u=await target(tx,req,b.custodianId);
      const e=parse(b,req,u),id=idOf(req.user.id,e.requestId);
      const prior=await tx.adminFundEntry.findUnique({where:{id}});
      if(prior){check(sameEntry(prior,e),409,'Request identifier was already used for a different entry.');return {row:prior,retry:true};}
      const dup=await tx.adminFundEntry.findUnique({where:{type_referenceKey:{type:e.type,referenceKey:e.referenceKey}}});
      check(!dup,409,'Reference already recorded. Use a unique voucher reference.');
      // Do not allow writing into a fund whose earlier history has been moved to another branch
      // or whose assigned categories were narrowed; Accounts must reconcile it first.
      const historic=await tx.adminFundEntry.findMany({where:{custodianId:u.id,fundCode:e.fundCode},select:{office:true,headCode:true}});
      check(historic.every(h=>h.office===e.office&&(!h.headCode||adminCatalog(limitsOf(u)).heads.some(a=>a.sub.some(s=>s.code===h.headCode)))),409,'This fund has earlier office or category history. Accounts must reconcile it.');
      await checkTimeline(tx,e);
      const expense=e.status==='Approved'?await postExpense(tx,e):null;
      const row=await tx.adminFundEntry.create({data:{id,...e,expenseId:expense?.id||null}});
      await audit(tx,req,row,'create');
      return {row,retry:false};
    });
    res.status(result.retry?200:201).json({data:result.row});
  }catch(e){next(e)}
});
router.post('/entries/:id/decision',async(req,res,next)=>{
  try{
    check(manager(req),403,'Only Accounts may confirm or reject funds.');
    const decision=req.body?.decision;check(['Approved','Rejected'].includes(decision),400,'Invalid decision.');
    const note=txt(req.body?.note,500);
    check(note,400,'Enter the confirmation or rejection reference/note.');
    const row=await serial(async tx=>{
      const old=await tx.adminFundEntry.findUnique({where:{id:txt(req.params.id,100)}});check(old,404,'Entry not found.');
      if(old.status===decision)return old;
      check(old.status==='Pending',409,'This entry was already reviewed.');
      // Rejection is always possible. Confirming expenses or received funds requires current scope.
      if(decision==='Approved'){
        const u=await target(tx,req,old.custodianId);
        const c=adminCatalog(limitsOf(u));
        check((u.branch||'SWL')===old.office&&c.funds.some(f=>f.id===old.fundCode&&(!old.headCode||f.heads.includes(getHead(old.headCode)?.groupCode))),403,'Scope changed; reconcile this entry instead.');
      }
      const e={...old,status:decision,reviewerId:req.user.id,reviewNote:note};
      await checkTimeline(tx,e,old.id);
      const expense=decision==='Approved'?await postExpense(tx,e):null;
      const updated=await tx.adminFundEntry.update({where:{id:old.id},data:{status:decision,reviewerId:req.user.id,reviewNote:note,expenseId:expense?.id||null}});
      await audit(tx,req,updated,'decision',old);
      return updated;
    });
    res.json({data:row});
  }catch(e){next(e)}
});
router.post('/entries/:id/reverse',async(req,res,next)=>{
  try{
    check(manager(req),403,'Only Accounts may reverse a posted expense.');
    const {date,reference,description}=req.body||{};
    const ref=txt(reference,120),desc=txt(description,500),day=txt(date,10);
    check(ref&&desc&&validDate(day),400,'A valid date, unique reference and correction reason are required.');
    const row=await serial(async tx=>{
      const old=await tx.adminFundEntry.findUnique({where:{id:txt(req.params.id,100)}});check(old?.type==='out'&&old.status==='Approved'&&old.expenseId,409,'Only posted expenses can be reversed.');
      const prior=await tx.adminFundEntry.findUnique({where:{reversesId:old.id}});
      if(prior){check(prior.reference===ref&&prior.description===desc&&prior.date===day,409,'This expense is already reversed.');return prior;}
      check(day>=old.date,400,'Reversal date must not precede the original expense.');
      const entry={id:idOf(req.user.id,'reverse-'+old.id),custodianId:old.custodianId,office:old.office,fundCode:old.fundCode,headCode:old.headCode,type:'refund',status:'Approved',date:day,amount:old.amount,party:old.party,method:old.method,reference:ref,referenceKey:refKey(ref),description:desc,creatorId:req.user.id,reviewerId:req.user.id,reviewNote:'Approved accounting reversal',requestId:'reverse-'+old.id,reversesId:old.id};
      const exp=await postExpense(tx,entry);
      const result=await tx.adminFundEntry.create({data:{...entry,expenseId:exp.id}});
      await audit(tx,req,result,'reverse',old);
      return result;
    });
    res.status(201).json({data:row});
  }catch(e){next(e)}
});
export default router;
