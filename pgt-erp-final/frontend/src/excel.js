// src/excel.js  —  PGT International ERP  —  Professional Excel Reports
// Uses xlsx-js-style for full cell formatting (colors, fonts, borders, alignment)

import { isBilled, expectedProfit } from './lib/balances.js';
import { partyLedgers } from './lib/statement.js';
import { tripWhtRate, whtLabel } from './lib/tax.js';
import { companyProfit } from './lib/companyProfit.js';
import { withRunningBalance } from './lib/payrollCash.js';
import { monthsText, payrollNote, salariesDue, salaryDate } from './lib/payrollMonth.js';
import XLSXStyle from 'xlsx-js-style';

const CO = {
  name:    'PGT International (Private) Limited',
  ntn:     'B223032',
  phone:   '0300-1210706',
  email:   'ceo@pgtinternational.com',
  address: 'PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal',
};

const C = {
  navy:   '1B2A4A', navy2:  '0F1C34', amber:  'D97706', amber2: 'F59E0B',
  green:  '166534', red:    'DC2626', white:  'FFFFFF', light:  'F8FAFC',
  light2: 'F0F4F9', border: 'E2E8F0', muted:  '64748B', row_alt:'F8FAFC',
  gold:   'FEF3C7',
};

// ── STYLE HELPERS ───────────────────────────────────────────────
const bdr = (color='E2E8F0') => ({ style:'thin', color:{ rgb:color } });
const bdrM= (color='D97706') => ({ style:'medium', color:{ rgb:color } });

const allBorder = (c=C.border) => ({ top:bdr(c), bottom:bdr(c), left:bdr(c), right:bdr(c) });
const bottomBorder = (c=C.border) => ({ bottom:bdr(c) });

const S = {
  coName:      { font:{name:'Calibri',bold:true,sz:18,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'left',vertical:'center',indent:1} },
  coInfo:      { font:{name:'Calibri',sz:9,color:{rgb:'94A3B8'}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'left',vertical:'center',indent:1} },
  reportTitle: { font:{name:'Calibri',bold:true,sz:13,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.amber}}, alignment:{horizontal:'left',vertical:'center',indent:1} },
  rptDate:     { font:{name:'Calibri',sz:9,italic:true,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.amber}}, alignment:{horizontal:'right',vertical:'center',indent:1} },
  blank:       { fill:{fgColor:{rgb:C.light2}} },

  kpiLbl:  (accent) => ({ font:{name:'Calibri',bold:true,sz:8,color:{rgb:C.muted}}, fill:{fgColor:{rgb:C.light}}, alignment:{horizontal:'left',vertical:'bottom',indent:1}, border:{left:{style:'medium',color:{rgb:accent||C.navy}},bottom:bdr(C.border)} }),
  kpiVal:  (accent) => ({ font:{name:'Calibri',bold:true,sz:14,color:{rgb:accent||C.navy}}, fill:{fgColor:{rgb:C.light}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{right:bdr(C.border),bottom:{style:'medium',color:{rgb:accent||C.navy}}}, numFmt:'#,##0' }),

  secHeader: { font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.navy}}, fill:{fgColor:{rgb:C.light2}}, alignment:{horizontal:'left',vertical:'center',indent:1}, border:{left:{style:'medium',color:{rgb:C.amber}},bottom:{style:'medium',color:{rgb:C.amber}}} },

  colH:  { font:{name:'Calibri',bold:true,sz:9,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.navy}}, alignment:{horizontal:'center',vertical:'center'}, border:{bottom:bdrM(C.amber2),right:bdr('2D3F5E')} },
  colHR: { font:{name:'Calibri',bold:true,sz:9,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.navy}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{bottom:bdrM(C.amber2),right:bdr('2D3F5E')} },

  dL:  (alt) => ({ font:{name:'Calibri',sz:10}, fill:{fgColor:{rgb:alt?C.row_alt:C.white}}, alignment:{horizontal:'left',vertical:'center',indent:1}, border:allBorder() }),
  dLB: (alt) => ({ font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.navy}}, fill:{fgColor:{rgb:alt?C.row_alt:C.white}}, alignment:{horizontal:'left',vertical:'center',indent:1}, border:allBorder() }),
  dR:  (alt) => ({ font:{name:'Calibri',sz:10}, fill:{fgColor:{rgb:alt?C.row_alt:C.white}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:allBorder(), numFmt:'#,##0' }),
  dRs: (alt) => ({ font:{name:'Calibri',sz:9,color:{rgb:C.muted}}, fill:{fgColor:{rgb:alt?C.row_alt:C.white}}, alignment:{horizontal:'left',vertical:'center',indent:1}, border:allBorder() }),

  mGreen: (alt) => ({ font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.green}}, fill:{fgColor:{rgb:alt?'F0FDF4':C.white}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:allBorder(), numFmt:'#,##0' }),
  mRed:   (alt) => ({ font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.red}},   fill:{fgColor:{rgb:alt?'FEF2F2':C.white}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:allBorder(), numFmt:'#,##0' }),
  mNavy:  (alt) => ({ font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.navy}},  fill:{fgColor:{rgb:alt?C.row_alt:C.white}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:allBorder(), numFmt:'#,##0' }),

  totL: { font:{name:'Calibri',bold:true,sz:11,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{top:bdrM(C.amber)} },
  totLbl: { font:{name:'Calibri',bold:true,sz:11,color:{rgb:C.white}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'left',vertical:'center',indent:1}, border:{top:bdrM(C.amber)} },
  totAmber: { font:{name:'Calibri',bold:true,sz:13,color:{rgb:C.amber2}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{top:bdrM(C.amber)}, numFmt:'#,##0' },
  totGreen: { font:{name:'Calibri',bold:true,sz:13,color:{rgb:'86EFAC'}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{top:bdrM(C.amber)}, numFmt:'#,##0' },
  totRed:   { font:{name:'Calibri',bold:true,sz:13,color:{rgb:'FCA5A5'}}, fill:{fgColor:{rgb:C.navy2}}, alignment:{horizontal:'right',vertical:'center',indent:1}, border:{top:bdrM(C.amber)}, numFmt:'#,##0' },

  footer: { font:{name:'Calibri',sz:8,italic:true,color:{rgb:C.muted}}, fill:{fgColor:{rgb:C.light2}}, alignment:{horizontal:'center',vertical:'center'}, border:{top:bdr(C.border)} },
};

// ── CELL WRITERS ────────────────────────────────────────────────
const n = v => Number(v) || 0;
const addr = (r,c) => XLSXStyle.utils.encode_cell({r,c});

function wc(ws, r, c, v, s) {
  ws[addr(r,c)] = { v: v??'', t: typeof v==='number'?'n':'s', s };
}

function mg(ws, r1,c1,r2,c2) {
  if(!ws['!merges']) ws['!merges']=[];
  ws['!merges'].push({s:{r:r1,c:c1},e:{r:r2,c:c2}});
}

function ref(ws, maxR, maxC) {
  ws['!ref'] = XLSXStyle.utils.encode_range({r:0,c:0},{r:maxR,c:maxC});
}

// What the file being written covers, such as 'November 2026 · Vendor: X'. It is printed on every sheet.
let scopeText = '';

// ── LETTERHEAD ──────────────────────────────────────────────────
function header(ws, title, NC) {
  const dt = new Date().toLocaleDateString('en-PK',{day:'2-digit',month:'long',year:'numeric'});
  wc(ws,0,0,`  🚛   ${CO.name}`,S.coName);
  for(let c=1;c<NC;c++) wc(ws,0,c,'',S.coName);
  mg(ws,0,0,0,NC-1);

  wc(ws,1,0,`     ${CO.address}   |   📞 ${CO.phone}   |   ✉  ${CO.email}   |   NTN: ${CO.ntn}`,S.coInfo);
  for(let c=1;c<NC;c++) wc(ws,1,c,'',S.coInfo);
  mg(ws,1,0,1,NC-1);

  wc(ws,2,0,`  ${title}${scopeText?`   |   ${scopeText}`:''}`,S.reportTitle);
  for(let c=1;c<NC-1;c++) wc(ws,2,c,'',S.reportTitle);
  wc(ws,2,NC-1,`Generated: ${dt}  `,S.rptDate);
  mg(ws,2,0,2,NC-2);

  for(let c=0;c<NC;c++) wc(ws,3,c,'',S.blank);
  mg(ws,3,0,3,NC-1);

  if(!ws['!rows']) ws['!rows']=[];
  ws['!rows'][0]={hpt:30}; ws['!rows'][2]={hpt:24}; ws['!rows'][3]={hpt:5};
  return 4;
}

// ── KPI BAR (4 kpis) ────────────────────────────────────────────
function kpis(ws, r, items, NC) {
  const accents=[C.navy, C.amber, C.green, C.red];
  const sp = Math.floor(NC/4);
  items.forEach((k,i)=>{
    const cs=i*sp, ce=i===3?NC-1:cs+sp-1;
    const ac=accents[i];
    wc(ws,r,  cs,`  ${k.l}`,S.kpiLbl(ac)); for(let c=cs+1;c<=ce;c++) wc(ws,r,c,'',S.kpiLbl(ac)); if(cs<ce)mg(ws,r,cs,r,ce);
    wc(ws,r+1,cs,typeof k.v==='number'?n(k.v):k.v,S.kpiVal(ac)); for(let c=cs+1;c<=ce;c++) wc(ws,r+1,c,'',S.kpiVal(ac)); if(cs<ce)mg(ws,r+1,cs,r+1,ce);
  });
  for(let c=0;c<NC;c++) wc(ws,r+2,c,'',S.blank); mg(ws,r+2,0,r+2,NC-1);
  if(!ws['!rows']) ws['!rows']=[];
  ws['!rows'][r]={hpt:14}; ws['!rows'][r+1]={hpt:22};
  return r+3;
}

function sec(ws, r, lbl, NC) {
  wc(ws,r,0,`  ${lbl}`,S.secHeader);
  for(let c=1;c<NC;c++) wc(ws,r,c,'',S.secHeader);
  mg(ws,r,0,r,NC-1);
  return r+1;
}

function footer(ws, r, NC) {
  r++;
  const txt=`${CO.name}  ·  NTN: ${CO.ntn}  ·  ${CO.phone}  ·  ${CO.email}  ·  ${CO.address}  ·  Confidential — Internal Use Only`;
  wc(ws,r,0,txt,S.footer);
  for(let c=1;c<NC;c++) wc(ws,r,c,'',S.footer);
  mg(ws,r,0,r,NC-1);
  return r;
}

// ══════════════════════════════════════════════════════════════
// SHEET 1 — EXECUTIVE SUMMARY
// ══════════════════════════════════════════════════════════════
function sheetSummary(trips,clients,vendors,fleet,staff,expenses) {
  const ws={}, NC=8;
  let r=header(ws,'EXECUTIVE SUMMARY — BUSINESS OVERVIEW',NC);

  const done    = trips.filter(isBilled); // completed trips only
  const totRev  = done.reduce((s,t)=>s+n(t.cFreight),0);
  const totProf = done.reduce((s,t)=>s+n(t.profit),0);
  const totRecv = clients.reduce((s,c)=>s+n(c.balance),0);
  const totPay  = vendors.reduce((s,v)=>s+n(v.balance),0);

  r=kpis(ws,r,[{l:'Total Revenue (Rs)',v:totRev},{l:'Trip Profit (Rs)',v:totProf},{l:'Receivable (Rs)',v:totRecv},{l:'Payable (Rs)',v:totPay}],NC);

  // Ops section
  r=sec(ws,r,'📦  OPERATIONS',NC);
  ['Metric','','','Value','','Notes','',''].forEach((h,c)=>wc(ws,r,c,h,S.colH));
  mg(ws,r,0,r,2); mg(ws,r,3,r,4); mg(ws,r,5,r,7); r++;

  [
    ['Total Trips',trips.length,`Paid:${trips.filter(t=>t.status==='Paid').length} | In Transit:${trips.filter(t=>t.status==='In Transit').length} | Delivered:${trips.filter(t=>t.status==='Delivered').length}`],
    ['Total Revenue (Rs)',totRev,'Completed trips only'],
    ['Trip Profit (Rs)',totProf,`${totRev?((totProf/totRev)*100).toFixed(1):0}% profit margin, completed trips`],
    ['Expected Profit (Rs)',expectedProfit(trips),'Booked and in-transit trips'],
    ['Vendor / Broker Cost',done.reduce((s,t)=>s+n(t.vFreight),0),'Total freight paid to brokers'],
    ['Fleet Size',fleet.length,`Available:${fleet.filter(f=>f.status==='Available').length} | On Trip:${fleet.filter(f=>f.status==='On Trip').length} | Maintenance:${fleet.filter(f=>f.status==='Maintenance').length}`],
  ].forEach(([lbl,val,note],i)=>{
    const a=i%2!==0;
    wc(ws,r,0,lbl,S.dLB(a)); mg(ws,r,0,r,2);
    wc(ws,r,3,typeof val==='number'?n(val):val,S.mNavy(a)); mg(ws,r,3,r,4);
    wc(ws,r,5,note,S.dL(a)); mg(ws,r,5,r,7); r++;
  });

  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  // Finance section
  r=sec(ws,r,'💰  FINANCE',NC);
  ['Metric','','','Value','','Notes','',''].forEach((h,c)=>wc(ws,r,c,h,S.colH));
  mg(ws,r,0,r,2); mg(ws,r,3,r,4); mg(ws,r,5,r,7); r++;

  const expIn=(expenses||[]).filter(e=>e.type==='in').reduce((s,e)=>s+n(e.amt),0);
  const expOut=(expenses||[]).filter(e=>e.type==='out').reduce((s,e)=>s+n(e.amt),0);
  [
    ['Total Receivable (Rs)',totRecv,`${clients.filter(c=>c.balance>0).length} clients with outstanding`],
    ['Total Payable (Rs)',totPay,`${vendors.filter(v=>v.balance>0).length} vendors pending payment`],
    ['Net Position (Rs)',totRecv-totPay,'Receivable minus Payable'],
    ['Office Cash In',expIn,'Cash received in office'],
    ['Office Cash Out',expOut,'Expenses paid from cash'],
    ['Net Office Cash',expIn-expOut,'Cash in minus cash out'],
  ].forEach(([lbl,val,note],i)=>{
    const a=i%2!==0;
    wc(ws,r,0,lbl,S.dLB(a)); mg(ws,r,0,r,2);
    const ms=typeof val==='number'&&val<0?S.mRed(a):S.mNavy(a);
    wc(ws,r,3,n(val),ms); mg(ws,r,3,r,4);
    wc(ws,r,5,note,S.dL(a)); mg(ws,r,5,r,7); r++;
  });

  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  // Top clients
  r=sec(ws,r,'🏆  TOP 5 CLIENTS BY REVENUE',NC);
  ['#','Client Name','','','Trips','Revenue (Rs)','Outstanding (Rs)',''].forEach((h,c)=>wc(ws,r,c,h,c>=4?S.colHR:S.colH));
  mg(ws,r,1,r,3); mg(ws,r,6,r,7); r++;
  const cm={}; done.forEach(t=>{if(!cm[t.client])cm[t.client]={t:0,r:0};cm[t.client].t++;cm[t.client].r+=n(t.cFreight);});
  Object.entries(cm).sort((a,b)=>b[1].r-a[1].r).slice(0,5).forEach(([nm,d],i)=>{
    const a=i%2!==0,cl=clients.find(c=>c.name===nm);
    wc(ws,r,0,i+1,S.dR(a));
    wc(ws,r,1,nm,S.dLB(a)); mg(ws,r,1,r,3);
    wc(ws,r,4,d.t,S.dR(a));
    wc(ws,r,5,d.r,S.mNavy(a));
    wc(ws,r,6,cl?.balance||0,S.mGreen(a)); mg(ws,r,6,r,7); r++;
  });

  r=footer(ws,r,NC);
  ws['!cols']=[{wch:22},{wch:14},{wch:12},{wch:12},{wch:12},{wch:16},{wch:16},{wch:12}];
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 2 — LOG BOOK
// ══════════════════════════════════════════════════════════════
function sheetTrips(trips) {
  const ws={};
  const COLS=['#','Date','Vehicle','Type','Client','Broker','Builty #','BL #','Product','Route','Wt(T)',
    'Co. Freight','Wt.Station','V.Halting','V. Freight','Munshiyana','L/Shift','Net Profit',
    'GST?','GST %','GST Amt','Tax %','Withholding Tax','Invoice Total','Status'];
  const WCH =[5,   11,   12,       14,    22,       20,      9,         12,    14,        30,     9,
    14,           11,        10,       14,           11,          11,       14,
    7,     7,      12,        7,      15,       14,           12];
  const NC=COLS.length;
  let r=header(ws,'LOG BOOK — COMPLETE TRIP REGISTER',NC);

  const totRev=trips.reduce((s,t)=>s+n(t.cFreight),0);  // totals row: every trip listed
  const totProf=trips.reduce((s,t)=>s+n(t.profit),0);
  const doneRev=trips.filter(isBilled).reduce((s,t)=>s+n(t.cFreight),0);
  const doneProf=trips.filter(isBilled).reduce((s,t)=>s+n(t.profit),0);
  const totWSC=trips.reduce((s,t)=>s+n(t.weightStationCharges),0);
  const totHalt=trips.reduce((s,t)=>s+n((t.vendorHalting||0)),0);
  r=kpis(ws,r,[{l:'Total Trips',v:trips.length},{l:'Revenue, completed (Rs)',v:doneRev},{l:'Trip Profit, completed (Rs)',v:doneProf},{l:`Margin %`,v:`${doneRev?((doneProf/doneRev)*100).toFixed(1):0}%`}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=10?S.colHR:S.colH)); r++;

  trips.forEach((t,i)=>{
    const a=i%2!==0;
    const gstFlag = t.isGSTInvoice ? 'YES' : 'No';
    const gstStyle = t.isGSTInvoice ? {...S.dL(a),font:{name:'Calibri',bold:true,sz:10,color:{rgb:'166534'}}} : S.dRs(a);
    wc(ws,r,0,i+1,S.dRs(a));
    wc(ws,r,1,t.date,S.dL(a));
    wc(ws,r,2,t.vehicle,S.dLB(a));
    wc(ws,r,3,(t.vtype||'').replace(' Container','').replace(' Ft','ft'),S.dRs(a));
    wc(ws,r,4,t.client.split(',')[0],S.dL(a));
    wc(ws,r,5,(t.broker||'').split(' ').slice(0,3).join(' '),S.dRs(a));
    wc(ws,r,6,t.builty||'',S.dL(a));
    wc(ws,r,7,t.bl||'',S.dRs(a));
    wc(ws,r,8,t.product,S.dL(a));
    wc(ws,r,9,t.route,S.dRs(a));
    wc(ws,r,10,t.weight||'',S.dR(a));
    wc(ws,r,11,n(t.cFreight),S.mNavy(a));
    wc(ws,r,12,n(t.weightStationCharges),n(t.weightStationCharges)>0?S.mRed(a):S.dRs(a));
    const vh_=(t.vendorHalting||0);
    const ch_=(t.clientHalting||0);
    wc(ws,r,13,vh_>0?vh_:0,vh_>0?{...S.dR(a),font:{name:'Calibri',sz:10,color:{rgb:'1D4ED8'}}}:S.dRs(a));
    wc(ws,r,14,n(t.vFreight),S.dR(a));
    wc(ws,r,15,n(t.munshiyana),S.dR(a));
    wc(ws,r,16,n(t.localShift),S.dR(a));
    wc(ws,r,17,n(t.profit),n(t.profit)>=0?S.mGreen(a):S.mRed(a));
    wc(ws,r,18,gstFlag,gstStyle);
    wc(ws,r,19,t.isGSTInvoice?(t.gstPct||16)+'%':'—',S.dRs(a));
    wc(ws,r,20,n(t.gstAmount),n(t.gstAmount)>0?S.mGreen(a):S.dRs(a));
    wc(ws,r,21,t.isGSTInvoice?tripWhtRate(t)+'%':'—',S.dRs(a));
    wc(ws,r,22,n(t.incomeTax),n(t.incomeTax)>0?S.mRed(a):S.dRs(a));
    wc(ws,r,23,n(t.invoiceTotal||t.cFreight),S.mNavy(a));
    wc(ws,r,24,t.status||'',S.dL(a)); r++;
  });

  const totRow=['','',`TOTAL  (${trips.length} trips)`,'','','','','','','','',
    totRev,totWSC,totHalt,
    trips.reduce((s,t)=>s+n(t.vFreight),0),
    trips.reduce((s,t)=>s+n(t.munshiyana),0),
    trips.reduce((s,t)=>s+n(t.localShift),0),
    totProf,
    trips.filter(t=>t.isGSTInvoice).length+' GST','','','','','',''];
  totRow.forEach((v,c)=>{
    if(c===11) wc(ws,r,c,n(v),S.totAmber);
    else if(c===17) wc(ws,r,c,n(v),n(v)>=0?S.totGreen:S.totRed);
    else if(c>=12&&c<=16) wc(ws,r,c,n(v),S.totL);
    else wc(ws,r,c,v,c===2?S.totLbl:S.totL);
  }); r++;

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEETS 3 AND 4 — CLIENTS RECEIVABLE, VENDORS PAYABLE
// ══════════════════════════════════════════════════════════════
function sheetBalances(type, ledgers) {
  const ws={}, isC=type==='client';
  const own=isC
    ? [['Client Name',28,p=>p.name],['Contact',16,p=>p.contact],['Phone',13,p=>p.phone],['Email',20,p=>p.email],['Address',26,p=>p.address],['Credit Days',10,p=>p.creditDays]]
    : [['Vendor / Broker Name',28,p=>p.name],['Type',12,p=>p.type||'broker'],['Phone',13,p=>p.phone],['Bank',18,p=>p.bank]];
  const money=[['Opening Balance',15,'opening'],['Completed Trips',12,'trips'],[isC?'Billed':'Payable for Trips',15,'debit'],[isC?'Received':'Paid',15,'credit'],['Closing Balance',16,'closing']];
  const NC=1+own.length+money.length, at=1+own.length;
  const sum=k=>ledgers.reduce((t,l)=>t+n(l[k]),0);
  let r=header(ws,isC?'CLIENTS — RECEIVABLE ACCOUNTS':'VENDORS / BROKERS — PAYABLE ACCOUNTS',NC);
  r=kpis(ws,r,[{l:'Opening (Rs)',v:sum('opening')},{l:isC?'Billed (Rs)':'Payable for Trips (Rs)',v:sum('debit')},{l:isC?'Received (Rs)':'Paid (Rs)',v:sum('credit')},{l:'Closing (Rs)',v:sum('closing')}],NC);
  ['#',...own.map(c=>c[0]),...money.map(c=>c[0])].forEach((h,c)=>wc(ws,r,c,h,c>=at?S.colHR:S.colH)); r++;
  ledgers.forEach((l,i)=>{
    const a=i%2!==0;
    wc(ws,r,0,i+1,S.dR(a));
    own.forEach(([,,get],c)=>wc(ws,r,c+1,get(l.party)??'',c===0?S.dLB(a):S.dRs(a)));
    money.forEach(([,,k],c)=>wc(ws,r,at+c,n(l[k]),k==='trips'?S.dR(a):k==='closing'?(n(l[k])>0?(isC?S.mGreen(a):S.mRed(a)):S.dR(a)):S.mNavy(a)));
    r++;
  });
  for(let c=0;c<at;c++) wc(ws,r,c,c===1?`  ${ledgers.length} ${isC?'clients':'vendors'}`:'',c===1?S.totLbl:S.totL);
  money.forEach(([,,k],c)=>wc(ws,r,at+c,sum(k),k==='closing'?(isC?S.totGreen:S.totRed):S.totAmber)); r++;
  r=footer(ws,r,NC);
  ws['!cols']=[5,...own.map(c=>c[1]),...money.map(c=>c[1])].map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 5 — FLEET
// ══════════════════════════════════════════════════════════════
function sheetFleet(fleet,trips) {
  const ws={};
  const COLS=['#','Reg. Number','Type','Year','Owner','Assigned Broker','Trips','Insurance Expiry','Status','Notes'];
  const WCH =[5,   12,           18,     7,     14,     22,               7,      16,                12,      22];
  const NC=COLS.length;
  let r=header(ws,'FLEET MANAGEMENT — VEHICLE REGISTER',NC);

  const td=new Date(); const in60=new Date(td); in60.setDate(td.getDate()+60);
  const exp=fleet.filter(v=>v.ins&&new Date(v.ins)<=in60);
  r=kpis(ws,r,[{l:'Total Vehicles',v:fleet.length},{l:'Available',v:fleet.filter(f=>f.status==='Available').length},{l:'On Trip',v:fleet.filter(f=>f.status==='On Trip').length},{l:'Insurance Alerts',v:exp.length}],NC);

  if(exp.length>0){
    const ws2={font:{name:'Calibri',bold:true,sz:10,color:{rgb:'92400E'}},fill:{fgColor:{rgb:'FEF3C7'}},alignment:{horizontal:'left',vertical:'center',indent:1}};
    wc(ws,r,0,`  ⚠  Insurance expiring within 60 days: ${exp.map(v=>v.reg).join(', ')}`,ws2);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',ws2); mg(ws,r,0,r,NC-1); r++;
  }

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=6?S.colHR:S.colH)); r++;

  fleet.forEach((v,i)=>{
    const a=i%2!==0;
    const vt=trips.filter(t=>t.vehicle===v.reg).length;
    const iw=v.ins&&new Date(v.ins)<=in60;
    const sc=v.status==='On Trip'?'B45309':v.status==='Available'?C.green:v.status==='Maintenance'?C.red:C.muted;
    wc(ws,r,0,i+1,S.dR(a));
    wc(ws,r,1,v.reg,S.dLB(a));
    wc(ws,r,2,v.type,S.dL(a));
    wc(ws,r,3,v.yr||'',S.dR(a));
    wc(ws,r,4,v.owner,S.dL(a));
    wc(ws,r,5,v.broker||'—',S.dRs(a));
    wc(ws,r,6,vt,S.dR(a));
    wc(ws,r,7,(v.ins||'—')+(iw?' ⚠':''),{...S.dRs(a),font:{name:'Calibri',sz:10,color:{rgb:iw?'92400E':C.muted}},fill:{fgColor:{rgb:iw?'FEF3C7':(a?C.row_alt:C.white)}}});
    wc(ws,r,8,v.status,{...S.dL(a),font:{name:'Calibri',bold:true,sz:10,color:{rgb:sc}}});
    wc(ws,r,9,v.notes||'',S.dRs(a)); r++;
  });

  [`Fleet: ${fleet.length}`,'','',`Avail: ${fleet.filter(f=>f.status==='Available').length}`,'',`OnTrip: ${fleet.filter(f=>f.status==='On Trip').length}`,'',`Maint: ${fleet.filter(f=>f.status==='Maintenance').length}`,'',''].forEach((v,c)=>wc(ws,r,c,v,S.totL)); r++;

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 6 — STAFF & PAYROLL
// ══════════════════════════════════════════════════════════════
function sheetStaff(staff,payroll) {
  const ws={};
  const COLS=['ID','Name','Position','Department','Phone','Gross Salary','Advance','Deduction','Net Pay','Bank','Account #','Join Date','Status'];
  const WCH =[9,   20,    20,         14,           12,    13,            13,        12,          12,      16,    16,          11,          10];
  const NC=COLS.length;
  let r=header(ws,'STAFF & PAYROLL — HUMAN RESOURCES',NC);

  const grossT=staff.reduce((s,e)=>s+n(e.salary),0);
  const advT=staff.reduce((s,e)=>s+n(e.advance),0);
  const dedT=staff.reduce((s,e)=>s+n(e.deduction),0);
  r=kpis(ws,r,[{l:'Active Staff',v:staff.filter(e=>e.status==='Active').length},{l:'Monthly Gross (Rs)',v:grossT},{l:'Total Advances (Rs)',v:advT},{l:'Net Payroll (Rs)',v:grossT-dedT}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=5&&c<=8?S.colHR:S.colH)); r++;

  staff.forEach((e,i)=>{
    const a=i%2!==0;
    const net=n(e.salary)-n(e.deduction);
    wc(ws,r,0,e.id,S.dRs(a));
    wc(ws,r,1,e.name,S.dLB(a));
    wc(ws,r,2,e.pos||'',S.dL(a));
    wc(ws,r,3,e.dept||'',S.dL(a));
    wc(ws,r,4,e.phone||'',S.dRs(a));
    wc(ws,r,5,n(e.salary),S.mGreen(a));
    wc(ws,r,6,n(e.advance),n(e.advance)>n(e.salary)?S.mRed(a):S.mNavy(a));
    wc(ws,r,7,n(e.deduction),S.dR(a));
    wc(ws,r,8,net,S.mGreen(a));
    wc(ws,r,9,e.bank||'',S.dRs(a));
    wc(ws,r,10,e.acc||'',S.dRs(a));
    wc(ws,r,11,e.joinDate||'',S.dRs(a));
    wc(ws,r,12,e.status,{...S.dL(a),font:{name:'Calibri',bold:true,sz:10,color:{rgb:e.status==='Active'?C.green:C.red}}}); r++;
  });

  ['','  '+staff.length+' staff','','','',grossT,advT,dedT,grossT-dedT,'','','',''].forEach((v,c)=>{
    if(c>=5&&c<=8) wc(ws,r,c,n(v),(c===5||c===8)?S.totGreen:S.totL);
    else wc(ws,r,c,v,c===1?S.totLbl:S.totL);
  }); r++;

  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;
  r=sec(ws,r,'📅  PAYROLL RUN HISTORY',NC);
  ['Month','Paid On','Gross Total','Advances','Net Paid','Staff Count','Status','','','','','',''].forEach((h,c)=>wc(ws,r,c,h,c>=2&&c<=4?S.colHR:S.colH));
  mg(ws,r,6,r,NC-1); r++;

  (payroll||[]).forEach((p,i)=>{
    const a=i%2!==0;
    wc(ws,r,0,p.month,{...S.dL(a),font:{name:'Calibri',bold:true,sz:10}});
    wc(ws,r,1,p.date,S.dL(a));
    wc(ws,r,2,n(p.gross),S.mNavy(a));
    wc(ws,r,3,n(p.advances),S.dR(a));
    wc(ws,r,4,n(p.net),S.mGreen(a));
    wc(ws,r,5,p.staffCount??'',S.dR(a));
    wc(ws,r,6,p.status,{...S.dL(a),font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.green}}});
    for(let c=7;c<NC;c++) wc(ws,r,c,'',S.dL(a)); r++;
  });

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 7 — EXPENSES
// ══════════════════════════════════════════════════════════════
function sheetExpenses(expenses,opening=0) {
  const ws={};
  const COLS=['#','Date','Office','Category','Description','Cash In (Rs)','Cash Out (Rs)','Running Balance'];
  const WCH =[5,   11,    8,        16,         38,            14,            14,              17];
  const NC=COLS.length;
  let r=header(ws,'OFFICE EXPENSES — CASH REGISTER',NC);

  const totIn=(expenses||[]).filter(e=>e.type==='in').reduce((s,e)=>s+n(e.amt),0);
  const totOut=(expenses||[]).filter(e=>e.type==='out').reduce((s,e)=>s+n(e.amt),0);
  r=kpis(ws,r,[{l:'Total Entries',v:(expenses||[]).length},{l:'Cash In (Rs)',v:totIn},{l:'Cash Out (Rs)',v:totOut},{l:'Closing Balance (Rs)',v:opening+totIn-totOut}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=5?S.colHR:S.colH)); r++;

  if(opening){
    ['','','','','Opening balance','','',opening].forEach((v,c)=>wc(ws,r,c,v,c===7?S.mNavy(false):S.dLB(false))); r++;
  }
  withRunningBalance(expenses,opening).forEach((e,i)=>{
    const a=i%2!==0;
    const isIn=e.type==='in';
    wc(ws,r,0,i+1,S.dRs(a));
    wc(ws,r,1,e.date,S.dL(a));
    wc(ws,r,2,e.office||'SWL',{...S.dL(a),font:{name:'Calibri',bold:true,sz:10}});
    wc(ws,r,3,e.cat,S.dL(a));
    wc(ws,r,4,e.desc,S.dRs(a));
    wc(ws,r,5,isIn?n(e.amt):0,isIn?S.mGreen(a):S.dR(a));
    wc(ws,r,6,!isIn?n(e.amt):0,!isIn?S.mRed(a):S.dR(a));
    wc(ws,r,7,n(e.balance||0),S.mNavy(a)); r++;
  });

  ['',(expenses||[]).length+' entries','','','Total:',totIn,totOut,opening+totIn-totOut].forEach((v,c)=>{
    if(c===5) wc(ws,r,c,n(v),S.totGreen);
    else if(c===6) wc(ws,r,c,n(v),S.totRed);
    else if(c===7) wc(ws,r,c,n(v),S.totAmber);
    else wc(ws,r,c,v,c===4?S.totLbl:S.totL);
  }); r++;

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 8 — P&L
// ══════════════════════════════════════════════════════════════
function sheetPnL(trips,payroll,expenses,{range={},tripOnly=false,due=[]}={}) {
  const ws={}, NC=4;
  let r=header(ws,'PROFIT & LOSS STATEMENT',NC);

  const rev  = trips.reduce((s,t)=>s+n(t.cFreight),0);
  const wsc  = trips.reduce((s,t)=>s+n(t.weightStationCharges),0);
  const vc   = trips.reduce((s,t)=>s+n(t.vFreight),0);
  const mu   = trips.reduce((s,t)=>s+n(t.munshiyana),0);
  const ls   = trips.reduce((s,t)=>s+n(t.localShift),0);
  const clientHaltTot = trips.reduce((s,t)=>s+n((t.clientHalting||0)),0);
  const vendorHaltTot = trips.reduce((s,t)=>s+n((t.vendorHalting||0)),0);
  const halt = clientHaltTot; // for display in pass-through section
  // Correct formula: Profit = cFreight + weightStation - vFreight + munshiyana
  // localShift and halting are pass-through (charged to client, paid to vendor — net = 0)
  const gstIncomeTaxTotal = trips.reduce((s,t)=>s+n(t.incomeTax),0);
  const gstDeductionTotal = trips.reduce((s,t)=>s+n(t.gstDeduction),0);
  const gstTripCount = trips.filter(t=>t.isGSTInvoice).length;
  // Saved profit of each completed trip, the same figure the app shows.
  const gross = trips.reduce((s,t)=>s+n(t.profit),0);
  const adjust = gross - (rev + wsc - vc + mu);
  const { recorded, dueSalaries, dueMonths, runs: salRuns, directorRows, costs, officeRows, heldRows, net } = companyProfit({ tripProfit: gross, payroll, expenses, due, inPeriod: within(range) });

  r=kpis(ws,r,[{l:'Total Revenue (Rs)',v:rev},{l:'Direct Costs (Rs)',v:vc-mu},{l:'Trip Profit (Rs)',v:gross},tripOnly?{l:'Trip Margin',v:`${rev>0?((gross/rev)*100).toFixed(1):0}%`}:{l:'Company Profit (Rs)',v:net}],NC);

  const row=(lbl,val,a,ms)=>{
    const dl=a?S.dL(true):S.dL(false);
    wc(ws,r,0,lbl,{...dl,font:{name:'Calibri',bold:true,sz:10}}); mg(ws,r,0,r,2);
    wc(ws,r,3,n(val),ms||S.mNavy(a)); r++;
  };

  r=sec(ws,r,'📥  INCOME',NC);
  row(`Client Freight  (${trips.length} trips)`,rev,false);
  row(`Weight Station Charges`,wsc,true,S.mNavy(true));
  if(trips.some(t=>t.isGSTInvoice)){
    const gstInvTotal = trips.reduce((s,t)=>{
      if(!t.isGSTInvoice) return s;
      const subT = (t.cFreight||0)+((t.clientHalting||0));
      const gstR = Math.round(subT*parseFloat(t.gstPct||16)/100);
      return s + subT + gstR;   // subTotal + full GST
    },0);
    const gstIncomeTax  = trips.reduce((s,t)=>s+n(t.incomeTax),0);
    const gstDeductions = trips.reduce((s,t)=>s+n(t.gstDeduction),0);
    const gstNoteS={font:{name:'Calibri',sz:9,italic:true,color:{rgb:'1D4ED8'}},fill:{fgColor:{rgb:'EFF6FF'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:allBorder()};
    wc(ws,r,0,`  GST Invoices — Income Tax (${whtLabel(trips)}): Rs ${gstIncomeTax.toLocaleString()} | GST Deductions(20%): Rs ${gstDeductions.toLocaleString()} | Gross GST Invoice: Rs ${gstInvTotal.toLocaleString()}`,gstNoteS);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',gstNoteS); mg(ws,r,0,r,NC-1); r++;
  }
  wc(ws,r,0,'TOTAL INCOME',S.totLbl); mg(ws,r,0,r,2); wc(ws,r,3,n(rev+wsc),S.totGreen); r++;
  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  r=sec(ws,r,'📤  DIRECT COSTS',NC);
  row('Vendor / Broker Freight',vc,false,S.mRed(false));
  row('Munshiyana (deducted from vendor — adds to margin)',mu,true,{...S.mGreen(true)});
  wc(ws,r,0,'TOTAL DIRECT COSTS (net)',S.totLbl); mg(ws,r,0,r,2); wc(ws,r,3,n(vc-mu),S.totRed); r++;
  if(adjust) row('Halting and vendor weigh station, net',adjust,false,adjust>0?S.mGreen(false):S.mRed(false));
  wc(ws,r,0,'  TRIP PROFIT',{...S.secHeader,font:{name:'Calibri',bold:true,sz:12,color:{rgb:C.green}}}); mg(ws,r,0,r,2); wc(ws,r,3,n(gross),S.mGreen(false)); r++;
  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  r=sec(ws,r,'🔄  PASS-THROUGH (Client → PGT → Vendor, Net = 0)',NC);
  const ptS={font:{name:'Calibri',sz:10,color:{rgb:C.muted}},fill:{fgColor:{rgb:C.light}},alignment:{horizontal:'left',vertical:'center',indent:1},border:allBorder()};
  wc(ws,r,0,'Local & Shifting (charged to client, paid to vendor)',ptS); mg(ws,r,0,r,2); wc(ws,r,3,n(ls),{...ptS,alignment:{horizontal:'right',vertical:'center',indent:1},numFmt:'#,##0'}); r++;
  wc(ws,r,0,`Halting Pass-Through — Client: Rs ${clientHaltTot.toLocaleString()} collected | Vendor: Rs ${vendorHaltTot.toLocaleString()} paid | Net PGT: Rs ${(clientHaltTot-vendorHaltTot).toLocaleString()}`,ptS); mg(ws,r,0,r,2); wc(ws,r,3,n(halt),{...ptS,alignment:{horizontal:'right',vertical:'center',indent:1},numFmt:'#,##0'}); r++;
  wc(ws,r,0,'Local & Shifting impact on profit',ptS); mg(ws,r,0,r,2); wc(ws,r,3,'Rs 0 (pass-through)',{...ptS,font:{name:'Calibri',bold:true,sz:10,color:{rgb:'166534'}},alignment:{horizontal:'right',vertical:'center',indent:1}}); r++;
  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  if(gstTripCount>0){
    r=sec(ws,r,'🧾  GST INVOICE SUMMARY',NC);
    const gstNoteS2={font:{name:'Calibri',sz:9,color:{rgb:'1D4ED8'}},fill:{fgColor:{rgb:'EFF6FF'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:allBorder()};
    wc(ws,r,0,`GST Invoices: ${gstTripCount} trips | Income Tax (${whtLabel(trips)} on Total Invoice) deducted: Rs ${gstIncomeTaxTotal.toLocaleString()} | 20% GST Deductions: Rs ${gstDeductionTotal.toLocaleString()}`,gstNoteS2);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',gstNoteS2); mg(ws,r,0,r,NC-1); r++;
    wc(ws,r,0,`Formula: SubTotal(Freight+Halting) + GST = Total → Tax (${whtLabel(trips)}) on Total → GST Ded(20%) separately → Net Receivable`,gstNoteS2);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',gstNoteS2); mg(ws,r,0,r,NC-1); r++;
    for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;
  }
  if(tripOnly){
    wc(ws,r,0,'  Salaries and office expenses are for the whole company, so they are not part of this sheet.',S.dRs(false)); mg(ws,r,0,r,NC-1); r++;
    r=footer(ws,r,NC);
    ws['!cols']=[{wch:38},{wch:14},{wch:14},{wch:18}];
    ref(ws,r,NC-1); return ws;
  }
  r=sec(ws,r,'📤  INDIRECT COSTS',NC);
  row(`Staff Salaries (${salRuns ? `${salRuns} payroll run${salRuns===1?'':'s'}` : 'no payroll recorded'})`,recorded,false,S.mRed(false));
  if(dueSalaries) row(`Staff salaries due, payroll not run yet: ${monthsText(dueMonths)}`,dueSalaries,true,S.mRed(true));
  const missingPay = payrollNote(due);
  if(missingPay){
    const noteS={font:{name:'Calibri',sz:9,italic:true,color:{rgb:'92400E'}},fill:{fgColor:{rgb:'FEF3C7'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:allBorder()};
    wc(ws,r,0,`  ${missingPay}`,noteS);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',noteS); mg(ws,r,0,r,NC-1); r++;
  }
  directorRows.forEach(o=>row(`Director salary, ${o.cat.replace('Drawing - ','')}`,o.amount,false,S.mRed(false)));
  officeRows.forEach((o,i)=>row(o.cat,o.amount,i%2===0,S.mRed(i%2===0)));
  wc(ws,r,0,'TOTAL INDIRECT COSTS',S.totLbl); mg(ws,r,0,r,2); wc(ws,r,3,n(costs),S.totRed); r++;
  for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;

  wc(ws,r,0,'  COMPANY PROFIT',{font:{name:'Calibri',bold:true,sz:15,color:{rgb:C.white}},fill:{fgColor:{rgb:C.navy2}},alignment:{horizontal:'left',vertical:'center',indent:1},border:{top:{style:'medium',color:{rgb:C.amber}}}}); mg(ws,r,0,r,2);
  wc(ws,r,3,n(net),{font:{name:'Calibri',bold:true,sz:15,color:{rgb:net>=0?C.amber2:C.red}},fill:{fgColor:{rgb:C.navy2}},alignment:{horizontal:'right',vertical:'center',indent:1},border:{top:{style:'medium',color:{rgb:C.amber}}},numFmt:'#,##0'}); r++;
  wc(ws,r,0,'',S.blank); mg(ws,r,0,r,2); wc(ws,r,3,`Net Margin: ${rev>0?((net/rev)*100).toFixed(2):0}%`,{font:{name:'Calibri',bold:true,sz:11,color:{rgb:C.amber}},fill:{fgColor:{rgb:C.navy2}},alignment:{horizontal:'right',vertical:'center',indent:1}}); r++;

  if(heldRows.length){
    r=sec(ws,r,'NOT SUBTRACTED YET, WAITING FOR A DECISION',NC);
    heldRows.forEach((h,i)=>row(h.cat,h.amount,i%2!==0));
  }
  r=footer(ws,r,NC);
  ws['!cols']=[{wch:38},{wch:14},{wch:14},{wch:18}];
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET — LEDGERS, one block for each client or vendor
// ══════════════════════════════════════════════════════════════
const LEDGER_PARTS = {
  client: [['Freight',e=>e.freightOnly],['Halting',e=>e.halting],['GST',e=>e.isGST?e.gstAmount:0],['Tax %',e=>e.isGST?`${e.whtPct}%`:''],['Withholding Tax',e=>e.isGST?-e.incomeTax:0],['20% of GST',e=>e.isGST?-e.gstDeduction:0],['Weigh Station',e=>e.wsc]],
  vendor: [['Freight',e=>e.vFreightOnly],['Halting',e=>e.vendorHalting],['Weigh Station',e=>e.vwsc],['Munshiyana',e=>-e.munshiyana]],
};
function sheetLedger(type, ledgers) {
  const ws={}, isC=type==='client', parts=LEDGER_PARTS[type];
  const COLS=['Date',isC?'Client Name':'Vendor / Broker','Voucher #','Description','Details',...parts.map(p=>p[0]),isC?'Billed (Rs)':'Payable (Rs)',isC?'Received (Rs)':'Paid (Rs)','Balance (Rs)'];
  const NC=COLS.length, D=NC-3, side=isC?'1D4ED8':'DC2626';
  const sum=k=>ledgers.reduce((t,l)=>t+n(l[k]),0);
  let r=header(ws,isC?'CLIENT ACCOUNT LEDGER':'VENDOR / BROKER LEDGER',NC);
  r=kpis(ws,r,[{l:'Opening (Rs)',v:sum('opening')},{l:isC?'Billed (Rs)':'Payable (Rs)',v:sum('debit')},{l:isC?'Received (Rs)':'Paid (Rs)',v:sum('credit')},{l:'Closing (Rs)',v:sum('closing')}],NC);
  const line=(cells,style)=>{ cells.forEach((v,c)=>wc(ws,r,c,v,typeof style==='function'?style(c):style)); r++; };
  const blank=k=>Array(k).fill('');
  ledgers.forEach(l=>{
    const edge={style:'medium',color:{rgb:isC?'3B82F6':'7C3AED'}};
    const secS={font:{name:'Calibri',bold:true,sz:11,color:{rgb:isC?'1B2A4A':'4C1D95'}},fill:{fgColor:{rgb:isC?'DBEAFE':'EDE9FE'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:{top:edge,bottom:edge}};
    mg(ws,r,0,r,NC-1); line([`  ${l.party.name}`,...blank(NC-1)],secS);
    line(COLS,c=>c>4?S.colHR:S.colH);
    if(l.opening||l.from) line([l.from||'',l.party.name,'','Opening balance',...blank(NC-5),n(l.opening)],c=>c===NC-1?S.mNavy(false):S.dLB(false));
    l.rows.forEach((e,i)=>{
      const a=i%2!==0, trip=String(e.id).startsWith('t-');
      line([e.date,l.party.name,e.vno,e.desc+(e.bank?` · ${e.bank}`:''),e.detail||'',...parts.map(([,get])=>{const v=trip?get(e):'';return typeof v==='string'?v:n(v);}),n(e.debit),n(e.credit),n(e.balance)],
        c=>c===0||c===2||c===4?S.dRs(a):c<4?S.dL(a):c<D?S.dR(a):c===D+1?(e.credit?S.mGreen(a):S.dR(a)):c===D?(e.debit?S.mNavy(a):S.dR(a)):S.mNavy(a));
    });
    if(!l.rows.length) line(['','','','No trips or payments',...blank(NC-4)],S.dRs(false));
    const cbS={font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.white}},fill:{fgColor:{rgb:l.closing>0?side:'166534'}},alignment:{horizontal:'right',vertical:'center',indent:1},numFmt:'#,##0'};
    const cbL={...cbS,alignment:{horizontal:'left',vertical:'center',indent:1}};
    line(['','CLOSING BALANCE',l.to||'',`${l.trips} trips, ${l.payments} payments`,...blank(NC-7),n(l.debit),n(l.credit),n(l.closing)],c=>c>=D?cbS:cbL);
    mg(ws,r,0,r,NC-1); line(blank(NC),S.blank);
  });
  r=footer(ws,r,NC);
  ws['!cols']=[12,28,12,52,38,...parts.map(()=>14),15,15,26].map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET — ANY ONE-TABLE REPORT, from the same rows as the printed copy
// Column kinds: t text, b bold text, s small text, n number, m rupees, g profit, d amount owed, p percent, i days left
// ══════════════════════════════════════════════════════════════
const KIND={
  t:a=>S.dL(a), b:a=>S.dLB(a), s:a=>S.dRs(a), n:a=>S.dR(a), m:a=>S.mNavy(a),
  g:(a,v)=>v<0?S.mRed(a):S.mGreen(a), d:(a,v)=>v>0?S.mRed(a):S.mGreen(a), p:a=>({...S.dR(a),numFmt:'0.0"%"'}),
  i:(a,v)=>v!=null&&v<60?S.mRed(a):S.dR(a),
};
function sheetTable({title,cols,rows,total}) {
  const ws={}, NC=cols.length+1, text=k=>'tbs'.includes(k);
  let r=header(ws,title,NC);
  ['#',...cols.map(c=>c[0])].forEach((h,c)=>wc(ws,r,c,h,c&&!text(cols[c-1][1])?S.colHR:S.colH)); r++;
  rows.forEach((row,i)=>{
    const a=i%2!==0;
    wc(ws,r,0,i+1,S.dRs(a));
    row.forEach((v,c)=>wc(ws,r,c+1,text(cols[c][1])?String(v??''):v==null?'':n(v),KIND[cols[c][1]](a,v))); r++;
  });
  if(!rows.length){ wc(ws,r,0,'Nothing to show for this filter',S.dRs(false)); for(let c=1;c<NC;c++) wc(ws,r,c,'',S.dRs(false)); mg(ws,r,0,r,NC-1); r++; }
  else if(total){ wc(ws,r,0,'',S.totL); total.forEach((v,c)=>wc(ws,r,c+1,typeof v==='number'?v:v??'',text(cols[c][1])?S.totLbl:cols[c][1]==='p'?{...S.totAmber,numFmt:'0.0"%"'}:S.totAmber)); r++; }
  r=footer(ws,r,NC);
  ws['!cols']=[{wch:5},...cols.map(([h,k],c)=>({wch:Math.min(42,Math.max(h.length+3,text(k)?8:13,...(text(k)?rows.slice(0,200).map(x=>String(x[c]??'').length+2):[])))}))];
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// EXPORTS
// ══════════════════════════════════════════════════════════════
const within=({from='',to=''}={})=>d=>(!from||d>=from)&&(!to||d<=to);

/** Write one file. `scope` says what it covers: it is printed on every sheet and used in the file name. */
function save(name, scope, make) {
  scopeText = scope && scope!=='All time' ? scope : '';
  try {
    const wb=XLSXStyle.utils.book_new();
    wb.Props={Title:'PGT International ERP Report',Company:CO.name,Author:CO.name};
    make().forEach(([tab,ws])=>XLSXStyle.utils.book_append_sheet(wb,ws,tab));
    const tail=(scopeText||new Date().toLocaleDateString('en-CA')).replace(/[^A-Za-z0-9-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60);
    const fn=`PGT_${name}_${tail}.xlsx`;
    XLSXStyle.writeFile(wb,fn);
    return fn;
  } finally { scopeText=''; }
}

const FULL=['summary','log','clients','clientLedger','vendors','vendorLedger','fleet','staff','cash','pnl'];

/**
 * The full workbook, or only the sheets named in `sheets`, for one filter.
 * `trips` is every trip, because a ledger needs the older ones for its opening balance;
 * `logTrips` are the trips inside the filter.
 */
export function downloadFullExcel({trips,logTrips=trips,clients=[],vendors=[],fleet=[],staff=[],expenses=[],payroll=[],range={},scope='',tripOnly=false,sheets=FULL,name='International_ERP'}) {
  const inPeriod=within(range);
  const busy=l=>!scope||scope==='All time'||l.opening||l.rows.length; // a filtered file skips parties with nothing to show
  const cl=partyLedgers('client',clients,trips,range).filter(busy), vn=partyLedgers('vendor',vendors,trips,range).filter(busy);
  const asParty=l=>({...l.party,ob:l.opening,balance:l.closing});
  const cash=(expenses||[]).filter(e=>e.date&&inPeriod(e.date));
  const due=salariesDue({staff,payroll:payroll||[],expenses:expenses||[],trips,from:range.from||'',to:range.to||'9999-12-31',today:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'})});
  const before=range.from?withRunningBalance((expenses||[]).filter(e=>e.date&&e.date<range.from)).at(-1)?.balance||0:0;
  const make={
    summary:()=>['📊 Summary',sheetSummary(logTrips,cl.map(asParty),vn.map(asParty),fleet,staff,cash)],
    log:()=>['📦 Log Book',sheetTrips(logTrips)],
    clients:()=>['👥 Clients',sheetBalances('client',cl)],
    clientLedger:()=>['📒 Client Ledger',sheetLedger('client',cl)],
    vendors:()=>['🏠 Vendors',sheetBalances('vendor',vn)],
    vendorLedger:()=>['📒 Vendor Ledger',sheetLedger('vendor',vn)],
    fleet:()=>['🚛 Fleet',sheetFleet(fleet,logTrips)],
    staff:()=>['👤 Staff',sheetStaff(staff,(payroll||[]).filter(p=>p.date&&inPeriod(salaryDate(p))))],
    cash:()=>['💳 Expenses',sheetExpenses(cash,before)],
    pnl:()=>['📈 P&L',sheetPnL(logTrips.filter(isBilled),payroll||[],expenses||[],{range,tripOnly,due})],
  };
  return save(name,scope,()=>sheets.map(k=>make[k]()));
}

export const downloadTripsExcel=(trips,scope='')=>save('LogBook',scope,()=>[['Log Book',sheetTrips(trips)]]);

/** The ledger of the chosen client or vendor. */
export const downloadLedgerExcel=(type,ledger,when)=>save(`${type==='client'?'Client':'Vendor'}_Ledger_${ledger.party.name.replace(/[^A-Za-z0-9]+/g,'_').slice(0,30)}`,when,()=>[['Ledger',sheetLedger(type,[ledger])]]);

/** A one-table report, with the same rows as its printed copy. */
export const downloadTableExcel=({title,file,scope,...table})=>save(file,scope,()=>[['Report',sheetTable({title,...table})]]);
