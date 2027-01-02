import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {randomUUID} from 'node:crypto';
import {LIMITED,LIMITED_HEADS,cleanLimits,limitedMayCall,limitedPages,limitsSummary} from '../../frontend/src/lib/limits.js';
import {parseReceipt} from '../lib/limitedReceipts.js';
const today='2026-12-31';
const p={clientId:1,date:today,amount:70000,bank:'Cash',method:'Cash',ref:'R-1',requestId:randomUUID()};
test('receipt right is explicit and cannot open other pages or payment APIs',()=>{
  const L=cleanLimits({expenses:{heads:LIMITED_HEADS},receipts:true,junk:true});
  assert.deepEqual(L,{expenses:{heads:LIMITED_HEADS},receipts:true});
  assert.equal(cleanLimits({receipts:'true'}),null);
  assert.equal(cleanLimits({receipts:1}),null);
  assert.deepEqual(limitedPages(L),['expenses','receipts']);
  assert.match(limitsSummary(L),/Cash Flow: 14 heads · Receive Payments/);
  for(const [m,path] of [['GET','/v1/payments/receipt-clients'],['GET','/v1/payments/receipts'],['POST','/v1/payments/receipts']]){
    assert.equal(limitedMayCall(m,path,L),true);
    assert.equal(limitedMayCall(m,path,{expenses:{heads:LIMITED_HEADS}}),false);
  }
  for(const [m,path] of [['POST','/v1/payments'],['GET','/v1/payments'],['PUT','/v1/payments/abc'],['DELETE','/v1/payments/abc'],['GET','/v1/clients'],['GET','/v1/clients/1/ledger'],['GET','/v1/reports/pnl'],['POST','/v1/vendors'],['PUT','/v1/users/1'],['GET','/v1/payments/receipts/abc']]){
    assert.equal(limitedMayCall(m,path,L),false,path);
  }
});
test('receipt validator rejects wrong party, invalid amounts/dates and missing references',()=>{
  assert.equal(parseReceipt(p,today).data.partyType,'client');
  for(const invalid of [{partyType:'vendor'},{vendorId:1},{amount:'70x'},{amount:1.2},{amount:0},{date:'2026-02-30'},{date:'2027-01-01'},{method:'Unknown'},{ref:''},{requestId:'bad'},{clientId:'2x'}])
    assert.throws(()=>parseReceipt({...p,...invalid},today));
  assert.throws(()=>parseReceipt({...p,method:'Online Transfer',bank:''},today));
});
const url=process.env.TEST_DATABASE_URL;
const safe=!!url&&['localhost','127.0.0.1'].includes(new URL(url).hostname);
if(!safe) test('client receipts integration (no disposable database)',t=>t.skip('Set TEST_DATABASE_URL to localhost'));
else{
  process.env.DATABASE_URL=url;process.env.NODE_ENV='test';
  const {prisma,app}=await import('../server.js');
  test('real API: grant receipt permission, protect history, post once and update ledger/balance',async t=>{
    const server=app.listen(0);await new Promise(r=>server.once('listening',r));
    const base='http://127.0.0.1:'+server.address().port;
    const suffix=Date.now(),prefix='TESTRECEIPT-'+suffix;
    const users=[],clients=[];
    t.after(async()=>{
      await prisma.ledgerEntry.deleteMany({where:{clientId:{in:clients}}});
      await prisma.payment.deleteMany({where:{clientId:{in:clients}}});
      await prisma.client.deleteMany({where:{id:{in:clients}}});
      await prisma.user.deleteMany({where:{id:{in:users}}}).catch(()=>{});
      server.close();await prisma.$disconnect();
    });
    const call=async(token,method,path,body)=>{
      const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:'http://127.0.0.1:5173',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      return {status:r.status,body:await r.json().catch(()=>null)};
    };
    const password='Fixture-only-123';
    const admin=await prisma.user.create({data:{name:'Receipt Test Admin',email:prefix.toLowerCase()+'-admin@example.test',passwordHash:await bcrypt.hash(password,4),role:'Super Admin'}});
    users.push(admin.id);
    const login=async(email)=>{
      const r=await call(null,'POST','/v1/auth/login',{email,password});assert.equal(r.status,200,JSON.stringify(r.body));return r.body;
    };
    const a=(await login(admin.email)).access_token;
    const create=async(name,heads)=>{
      const r=await call(a,'POST','/v1/users',{name,email:prefix.toLowerCase()+'-'+name.toLowerCase()+'@example.test',password,role:LIMITED,limits:heads});
      assert.equal(r.status,201,JSON.stringify(r.body));users.push(r.body.data.id);return r.body.data;
    };
    const first=await create('Receiver',{expenses:{heads:LIMITED_HEADS}});
    const second=await create('OtherReceiver',{receipts:true});
    const u=(await login(first.email)).access_token,v=(await login(second.email)).access_token;
    const active=await prisma.client.create({data:{name:prefix+' Active',ob:500000}});
    const inactive=await prisma.client.create({data:{name:prefix+' Inactive',isActive:false}});
    clients.push(active.id,inactive.id);
    const post='/v1/payments/receipts',lookup='/v1/payments/receipt-clients',history=post+'?month=2026-12';
    assert.equal((await call(u,'GET',lookup)).status,403);
    const granted=await call(a,'PUT','/v1/users/'+first.id,{...first,limits:{...first.limits,receipts:true}});
    assert.equal(granted.status,200,JSON.stringify(granted.body));assert.deepEqual(granted.body.data.limits,{expenses:{heads:LIMITED_HEADS},receipts:true});
    const signed=await login(first.email);assert.deepEqual(signed.user.limits,granted.body.data.limits);
    const names=await call(u,'GET',lookup);assert.equal(names.status,200);
    assert.deepEqual(names.body.data.find(x=>x.id===active.id),{id:active.id,name:active.name});
    assert.ok(!names.body.data.some(x=>x.id===inactive.id));
    assert.ok(names.body.data.every(x=>Object.keys(x).sort().join(',')==='id,name'));
    const ex0=await prisma.expense.count(),ledger0=await prisma.ledgerEntry.count({where:{clientId:active.id}});
    const payload={...p,clientId:active.id};
    assert.equal((await call(u,'POST',post,{...payload,partyType:'vendor'})).status,403);
    assert.equal((await call(u,'POST',post,{...payload,vendorId:1})).status,403);
    assert.equal((await call(u,'POST',post,{...payload,clientId:inactive.id})).status,404);
    assert.equal((await call(u,'POST',post,{...payload,amount:1})).status,409);
    // Concurrent retry: exactly one insert and one ledger entry.
    const both=await Promise.all([call(u,'POST',post,payload),call(u,'POST',post,payload)]);
    assert.deepEqual(both.map(x=>x.status).sort(),[200,201],JSON.stringify(both));
    const receipt=both[0].body.data;assert.equal(both[1].body.data.id,receipt.id);
    assert.equal(receipt.amount,payload.amount);assert.equal(receipt.client,active.name);
    assert.equal((await call(u,'POST',post,{...payload,requestId:randomUUID()})).status,409);
    assert.equal((await call(u,'POST',post,{...payload,requestId:randomUUID(),amount:80000,ref:'r-1'})).status,409);
    assert.equal((await call(u,'POST',post,{...payload,amount:70001})).status,409);
    assert.equal(await prisma.payment.count({where:{clientId:active.id}}),1);
    assert.equal(await prisma.expense.count(),ex0);
    assert.equal(await prisma.ledgerEntry.count({where:{clientId:active.id}}),ledger0+1);
    const ledger=await prisma.ledgerEntry.findFirst({where:{clientId:active.id}});assert.equal(ledger.credit,70000);assert.equal(ledger.debit,0);
    const party=await prisma.client.findUnique({where:{id:active.id}});assert.equal(party.balance,430000);
    assert.equal(await prisma.auditLog.count({where:{table:'payments',recordId:receipt.id,action:'create',userId:first.id}}),1);
    const adminPayments=await call(a,'GET','/v1/payments?partyType=client&clientId='+active.id);
    assert.equal(adminPayments.status,200);assert.ok(adminPayments.body.data.some(x=>x.id===receipt.id&&x.amount===70000));
    const secondReceipt=await call(v,'POST',post,{...payload,amount:8000,ref:'R-2',requestId:randomUUID()});
    assert.equal(secondReceipt.status,201);
    const h=await call(u,'GET',history+'&userId='+second.id+'&partyType=vendor');
    assert.equal(h.status,200);assert.equal(h.body.data.length,1);assert.equal(h.body.data[0].id,receipt.id);
    assert.ok(!('createdById'in h.body.data[0]));assert.ok(!('balance'in h.body.data[0]));
    for(const [m,path] of [['GET','/v1/payments'],['POST','/v1/payments'],['PUT','/v1/payments/'+receipt.id],['DELETE','/v1/payments/'+receipt.id],['GET','/v1/clients/'+active.id+'/ledger'],['GET','/v1/reports/pnl'],['GET','/v1/vendors'],['POST','/v1/users']]){
      assert.equal((await call(u,m,path,m==='GET'?undefined:{})).status,403,path);
    }
    // Existing expense heads remain usable, other expense heads remain closed.
    assert.equal((await call(u,'GET','/v1/expenses')).status,200);
    assert.equal((await call(u,'POST','/v1/expenses',{date:today,cat:'Cash Received',desc:'Fixture',amt:300,type:'in'})).status,403);
    const removed=await call(a,'PUT','/v1/users/'+first.id,{...granted.body.data,limits:{expenses:{heads:LIMITED_HEADS}}});
    assert.equal(removed.status,200);assert.deepEqual(removed.body.data.limits,{expenses:{heads:LIMITED_HEADS}});
    assert.equal((await call(u,'GET',history)).status,403);assert.equal((await call(u,'POST',post,payload)).status,403);
    assert.equal((await call(u,'GET','/v1/expenses')).status,200);
  });
}
