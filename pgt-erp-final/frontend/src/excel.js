// src/excel.js  —  PGT International ERP  —  Professional Excel Reports
// Uses xlsx-js-style for full cell formatting (colors, fonts, borders, alignment)

import { isBilled, expectedProfit, tripClientBilled } from './lib/balances.js';
import { chronological } from './lib/statement.js';
import { companyProfit } from './lib/companyProfit.js';
import { withRunningBalance } from './lib/payrollCash.js';
import { missingPayrollMonths, monthsText } from './lib/payrollMonth.js';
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

// ── LETTERHEAD ──────────────────────────────────────────────────
function header(ws, title, NC) {
  const dt = new Date().toLocaleDateString('en-PK',{day:'2-digit',month:'long',year:'numeric'});
  wc(ws,0,0,`  🚛   ${CO.name}`,S.coName);
  for(let c=1;c<NC;c++) wc(ws,0,c,'',S.coName);
  mg(ws,0,0,0,NC-1);

  wc(ws,1,0,`     ${CO.address}   |   📞 ${CO.phone}   |   ✉  ${CO.email}   |   NTN: ${CO.ntn}`,S.coInfo);
  for(let c=1;c<NC;c++) wc(ws,1,c,'',S.coInfo);
  mg(ws,1,0,1,NC-1);

  wc(ws,2,0,`  ${title}`,S.reportTitle);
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
    ['Net Office Cash',expIn-expOut,'Closing balance'],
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
    'GST?','GST %','GST Amt','Inc.Tax(6%)','Invoice Total','Status'];
  const WCH =[5,   11,   12,       14,    22,       20,      9,         12,    14,        30,     9,
    14,           11,        10,       14,           11,          11,       14,
    7,     7,      12,        12,           14,           12];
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
    wc(ws,r,21,n(t.incomeTax),n(t.incomeTax)>0?S.mRed(a):S.dRs(a));
    wc(ws,r,22,n(t.invoiceTotal||t.cFreight),S.mNavy(a));
    wc(ws,r,23,t.status||'',S.dL(a)); r++;
  });

  const totRow=['','',`TOTAL  (${trips.length} trips)`,'','','','','','','','',
    totRev,totWSC,totHalt,
    trips.reduce((s,t)=>s+n(t.vFreight),0),
    trips.reduce((s,t)=>s+n(t.munshiyana),0),
    trips.reduce((s,t)=>s+n(t.localShift),0),
    totProf,
    trips.filter(t=>t.isGSTInvoice).length+' GST','','','','',''];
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
// SHEET 3 — CLIENTS RECEIVABLE
// ══════════════════════════════════════════════════════════════
function sheetClients(clients,trips) {
  const ws={};
  const COLS=['#','Client Name','Contact','Phone','Email','Address','Credit Days','Opening Bal.','Trips','Total Billed','Outstanding'];
  const WCH =[5,   28,           16,        13,     20,     26,        10,            14,            7,      15,            16];
  const NC=COLS.length;
  let r=header(ws,'CLIENTS — RECEIVABLE ACCOUNTS',NC);

  const totRecv=clients.reduce((s,c)=>s+n(c.balance),0);
  const totBilled=clients.reduce((s,cl)=>s+trips.filter(t=>t.client===cl.name&&isBilled(t)).reduce((x,t)=>x+n(t.cFreight),0),0);
  r=kpis(ws,r,[{l:'Total Clients',v:clients.length},{l:'Total Receivable (Rs)',v:totRecv},{l:'Total Billed (Rs)',v:totBilled},{l:'With Balance',v:clients.filter(c=>c.balance>0).length}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=6?S.colHR:S.colH)); r++;

  clients.forEach((cl,i)=>{
    const a=i%2!==0;
    const clT=trips.filter(t=>t.client===cl.name);
    const clR=clT.filter(isBilled).reduce((s,t)=>s+n(t.cFreight),0);
    wc(ws,r,0,i+1,S.dR(a));
    wc(ws,r,1,cl.name,S.dLB(a));
    wc(ws,r,2,cl.contact||'',S.dL(a));
    wc(ws,r,3,cl.phone||'',S.dRs(a));
    wc(ws,r,4,cl.email||'',S.dRs(a));
    wc(ws,r,5,cl.address||'',S.dRs(a));
    wc(ws,r,6,cl.creditDays,S.dR(a));
    wc(ws,r,7,n(cl.ob),S.mNavy(a));
    wc(ws,r,8,clT.length,S.dR(a));
    wc(ws,r,9,clR,S.mNavy(a));
    wc(ws,r,10,n(cl.balance),n(cl.balance)>0?S.mGreen(a):S.dR(a)); r++;
  });

  ['',' '+clients.length+' clients','','','','','','',trips.length,totBilled,totRecv].forEach((v,c)=>{
    if(c===9) wc(ws,r,c,n(v),S.totAmber);
    else if(c===10) wc(ws,r,c,n(v),S.totGreen);
    else wc(ws,r,c,v,c===1?S.totLbl:S.totL);
  }); r++;

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET 4 — VENDORS PAYABLE
// ══════════════════════════════════════════════════════════════
function sheetVendors(vendors,trips) {
  const ws={};
  const COLS=['#','Vendor / Broker Name','Type','Phone','Bank','Trips Assigned','Freight Paid','Outstanding Payable'];
  const WCH =[5,   28,                    12,     13,     18,    13,               15,             18];
  const NC=COLS.length;
  let r=header(ws,'VENDORS / BROKERS — PAYABLE ACCOUNTS',NC);

  const totPay=vendors.reduce((s,v)=>s+n(v.balance),0);
  const totVF=vendors.reduce((s,v)=>s+trips.filter(t=>t.broker===v.name).reduce((x,t)=>x+n(t.vFreight),0),0);
  r=kpis(ws,r,[{l:'Total Vendors',v:vendors.length},{l:'Total Payable (Rs)',v:totPay},{l:'Brokers',v:vendors.filter(v=>v.type==='broker').length},{l:'Transporters',v:vendors.filter(v=>v.type==='transporter').length}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=5?S.colHR:S.colH)); r++;

  vendors.forEach((v,i)=>{
    const a=i%2!==0;
    const vT=trips.filter(t=>t.broker===v.name);
    const vF=vT.reduce((s,t)=>s+n(t.vFreight),0);
    wc(ws,r,0,i+1,S.dR(a));
    wc(ws,r,1,v.name,S.dLB(a));
    wc(ws,r,2,v.type||'broker',S.dL(a));
    wc(ws,r,3,v.phone||'',S.dRs(a));
    wc(ws,r,4,v.bank||'',S.dRs(a));
    wc(ws,r,5,vT.length,S.dR(a));
    wc(ws,r,6,vF,S.mNavy(a));
    wc(ws,r,7,n(v.balance),n(v.balance)>0?S.mRed(a):S.dR(a)); r++;
  });

  ['',' '+vendors.length+' vendors','','','',trips.length,totVF,totPay].forEach((v,c)=>{
    if(c===6) wc(ws,r,c,n(v),S.totAmber);
    else if(c===7) wc(ws,r,c,n(v),S.totRed);
    else wc(ws,r,c,v,c===1?S.totLbl:S.totL);
  }); r++;

  r=footer(ws,r,NC);
  ws['!cols']=WCH.map(w=>({wch:w}));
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
function sheetExpenses(expenses) {
  const ws={};
  const COLS=['#','Date','Office','Category','Description','Cash In (Rs)','Cash Out (Rs)','Running Balance'];
  const WCH =[5,   11,    8,        16,         38,            14,            14,              17];
  const NC=COLS.length;
  let r=header(ws,'OFFICE EXPENSES — CASH REGISTER',NC);

  const totIn=(expenses||[]).filter(e=>e.type==='in').reduce((s,e)=>s+n(e.amt),0);
  const totOut=(expenses||[]).filter(e=>e.type==='out').reduce((s,e)=>s+n(e.amt),0);
  r=kpis(ws,r,[{l:'Total Entries',v:(expenses||[]).length},{l:'Cash In (Rs)',v:totIn},{l:'Cash Out (Rs)',v:totOut},{l:'Net Balance (Rs)',v:totIn-totOut}],NC);

  COLS.forEach((h,c)=>wc(ws,r,c,h,c>=5?S.colHR:S.colH)); r++;

  withRunningBalance(expenses).forEach((e,i)=>{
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

  ['',(expenses||[]).length+' entries','','','Total:',totIn,totOut,totIn-totOut].forEach((v,c)=>{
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
function sheetPnL(trips,payroll,expenses) {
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
  const { salaries: sal, runs: salRuns, directorRows, costs, officeRows, heldRows, net } = companyProfit({ tripProfit: gross, payroll, expenses });

  r=kpis(ws,r,[{l:'Total Revenue (Rs)',v:rev},{l:'Direct Costs (Rs)',v:vc-mu},{l:'Trip Profit (Rs)',v:gross},{l:'Company Profit (Rs)',v:net}],NC);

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
    wc(ws,r,0,`  GST Invoices — Income Tax(6%): Rs ${gstIncomeTax.toLocaleString()} | GST Deductions(20%): Rs ${gstDeductions.toLocaleString()} | Gross GST Invoice: Rs ${gstInvTotal.toLocaleString()}`,gstNoteS);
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
    wc(ws,r,0,`GST Invoices: ${gstTripCount} trips | Income Tax (6% on Total Invoice) deducted: Rs ${gstIncomeTaxTotal.toLocaleString()} | 20% GST Deductions: Rs ${gstDeductionTotal.toLocaleString()}`,gstNoteS2);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',gstNoteS2); mg(ws,r,0,r,NC-1); r++;
    wc(ws,r,0,'Formula: SubTotal(Freight+Halting) + GST = Total → Tax(6%) on Total → GST Ded(20%) separately → Net Receivable',gstNoteS2);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',gstNoteS2); mg(ws,r,0,r,NC-1); r++;
    for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;
  }
  r=sec(ws,r,'📤  INDIRECT COSTS',NC);
  row(`Staff Salaries (${salRuns ? `${salRuns} payroll run${salRuns===1?'':'s'}` : 'no payroll recorded'})`,sal,false,S.mRed(false));
  const missingPay = salRuns ? monthsText(missingPayrollMonths({ payroll, expenses, trips, today: new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'}) })) : '';
  if(missingPay){
    const noteS={font:{name:'Calibri',sz:9,italic:true,color:{rgb:'92400E'}},fill:{fgColor:{rgb:'FEF3C7'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:allBorder()};
    wc(ws,r,0,`  Payroll was not run for ${missingPay}, so those salaries are not subtracted.`,noteS);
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
// SHEET — CLIENT LEDGER (all clients, all dated entries)
// ══════════════════════════════════════════════════════════════
function sheetClientLedger(clients, trips) {
  const ws = {};
  const COLS = ['Date','Client Name','Voucher #','Description','Debit (Rs)','Credit (Rs)','Running Balance'];
  const WCH  = [12,    28,           12,          46,            15,           15,            18];
  const NC = COLS.length;
  const BILLED = ['Delivered','Invoiced','Paid'];
  let r = header(ws, 'CLIENT ACCOUNT LEDGER — DETAILED', NC);

  const totRecv = clients.reduce((s,c)=>s+(c.balance||0),0);
  r = kpis(ws,r,[
    {l:'Total Clients',     v: clients.length},
    {l:'Total Receivable',  v: totRecv},
    {l:'Clients with Balance', v: clients.filter(c=>c.balance>0).length},
    {l:'Total Billed Trips', v: trips.filter(t=>BILLED.includes(t.status)).length},
  ], NC);

  clients.forEach(cl => {
    // Section header for each client
    const secS = { font:{name:'Calibri',bold:true,sz:11,color:{rgb:'1B2A4A'}}, fill:{fgColor:{rgb:'DBEAFE'}},
      alignment:{horizontal:'left',vertical:'center',indent:1}, border:{top:{style:'medium',color:{rgb:'3B82F6'}},bottom:{style:'medium',color:{rgb:'3B82F6'}}} };
    wc(ws,r,0,`  👥  ${cl.name}`,secS); for(let c=1;c<NC-1;c++) wc(ws,r,c,'',secS);
    const balS = {...secS, font:{name:'Calibri',bold:true,sz:12,color:{rgb:cl.balance>0?'1D4ED8':'166534'}}, alignment:{horizontal:'right',vertical:'center',indent:1}};
    wc(ws,r,NC-1,`Outstanding: Rs ${(cl.balance||0).toLocaleString()}`,balS);
    mg(ws,r,0,r,NC-2); r++;

    // Column headers
    COLS.forEach((h,c)=>wc(ws,r,c,h,c>=4?S.colHR:S.colH)); r++;

    // Build ledger rows
    let runBal = cl.ob||0;
    const rows = [];
    if(cl.ob) rows.push({date:'—',vno:'OB',desc:'Opening Balance',debit:Math.max(cl.ob,0),credit:Math.max(-cl.ob,0),balance:runBal});

    trips.filter(t=>t.client===cl.name && BILLED.includes(t.status))
      .sort((a,b)=>a.date.localeCompare(b.date))
      .forEach(t=>{
        const halt    = (t.clientHalting||0);
        const wsc2    = t.weightStationCharges||0;
        const baseAmt = (t.cFreight||0) + halt + wsc2;
        const isGST2  = t.isGSTInvoice||false;
        const totalDebit = tripClientBilled(t);
        runBal += totalDebit;
        let descParts2 = [`${t.vehicle} · ${t.product} · ${t.route}`];
        if(wsc2>0) descParts2.push(`WSC: Rs ${wsc2.toLocaleString()}`);
        if(halt>0) descParts2.push(`Halt: Rs ${halt.toLocaleString()}`);
        if(isGST2&&t.invoiceTotal) descParts2.push(`GST(${t.gstPct}%): +Rs ${(t.gstAmount||0).toLocaleString()} | Tax(6%): -Rs ${(t.incomeTax||0).toLocaleString()} | Invoice: Rs ${t.invoiceTotal.toLocaleString()}`);
        rows.push({date:t.date, vno:'INV-'+(t.builty||t.id),
          desc:descParts2.join(' · ')+' ['+t.status+']',
          debit:totalDebit, credit:0, balance:runBal,
          freightOnly:t.cFreight||0, halting:halt});
      });
    (cl._payments||[]).sort((a,b)=>a.date.localeCompare(b.date))
      .forEach(p=>{
        runBal -= p.amount||0;
        rows.push({date:p.date, vno:'REC-'+p.id, desc:`Payment received · ${p.method||'Bank Transfer'}${p.ref?' ('+p.ref+')':''}`, debit:0, credit:p.amount, balance:runBal});
      });

    if(rows.length===0) {
      const emS={font:{name:'Calibri',sz:10,italic:true,color:{rgb:C.muted}},fill:{fgColor:{rgb:C.light}},alignment:{horizontal:'center',vertical:'center'}};
      wc(ws,r,0,'No transactions yet',emS); for(let c=1;c<NC;c++) wc(ws,r,c,'',emS); mg(ws,r,0,r,NC-1); r++;
    } else {
      chronological(rows).forEach((l,i)=>{
        const a=i%2!==0;
        wc(ws,r,0,l.date,S.dRs(a));
        wc(ws,r,1,cl.name,S.dL(a));
        wc(ws,r,2,l.vno,S.dRs(a));
        wc(ws,r,3,l.desc,S.dL(a));
        wc(ws,r,4,l.debit>0?n(l.debit):0,l.debit>0?S.mNavy(a):S.dRs(a));
        wc(ws,r,5,l.credit>0?n(l.credit):0,l.credit>0?S.mGreen(a):S.dRs(a));
        wc(ws,r,6,n(l.balance),l.balance>0?S.mNavy(a):S.mGreen(a)); r++;
      });
    }

    // Closing balance row
    const cbS={font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.white}},fill:{fgColor:{rgb:cl.balance>0?'1D4ED8':'166534'}},alignment:{horizontal:'right',vertical:'center',indent:1},numFmt:'#,##0'};
    const cbL={...cbS,alignment:{horizontal:'left',vertical:'center',indent:1}};
    wc(ws,r,0,'',cbL); wc(ws,r,1,'CLOSING BALANCE',cbL); for(let c=2;c<NC-1;c++) wc(ws,r,c,'',cbL);
    mg(ws,r,0,r,NC-2); wc(ws,r,NC-1,n(cl.balance),cbS); r++;

    // Spacer
    for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;
  });

  r = footer(ws,r,NC);
  ws['!cols'] = WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// SHEET — VENDOR LEDGER (all vendors, all dated entries)
// ══════════════════════════════════════════════════════════════
function sheetVendorLedger(vendors, trips) {
  const ws = {};
  const COLS = ['Date','Vendor / Broker','Voucher #','Description','V. Freight (Rs)','Halting (Rs)','Munshiyana','Total Debit','Paid (Rs)','Outstanding'];
  const WCH  = [12,    28,               12,          40,            15,               12,             12,           14,            15,          18];
  const NC = COLS.length;
  const BILLED = ['Delivered','Invoiced','Paid'];
  let r = header(ws, 'VENDOR / BROKER PAYABLE LEDGER — DETAILED', NC);

  const totPay = vendors.reduce((s,v)=>s+(v.balance||0),0);
  const totHalt = trips.filter(t=>BILLED.includes(t.status)).reduce((s,t)=>s+n(t.haltingCharges),0);
  const totMu   = trips.filter(t=>BILLED.includes(t.status)).reduce((s,t)=>s+n(t.munshiyana),0);
  r = kpis(ws,r,[
    {l:'Total Vendors',    v: vendors.length},
    {l:'Total Payable',    v: totPay},
    {l:'Total Halting',    v: totHalt},
    {l:'Total Munshiyana', v: totMu},
  ], NC);

  vendors.forEach(vn => {
    const secS = { font:{name:'Calibri',bold:true,sz:11,color:{rgb:'4C1D95'}}, fill:{fgColor:{rgb:'EDE9FE'}},
      alignment:{horizontal:'left',vertical:'center',indent:1}, border:{top:{style:'medium',color:{rgb:'7C3AED'}},bottom:{style:'medium',color:{rgb:'7C3AED'}}} };
    wc(ws,r,0,`  🏠  ${vn.name}`,secS); for(let c=1;c<NC-1;c++) wc(ws,r,c,'',secS);
    const balS = {...secS, font:{name:'Calibri',bold:true,sz:12,color:{rgb:vn.balance>0?'DC2626':'166534'}}, alignment:{horizontal:'right',vertical:'center',indent:1}};
    wc(ws,r,NC-1,`Payable: Rs ${(vn.balance||0).toLocaleString()}`,balS);
    mg(ws,r,0,r,NC-2); r++;

    COLS.forEach((h,c)=>wc(ws,r,c,h,c>=4?S.colHR:S.colH)); r++;

    let runBal = vn.ob||0;
    const rows = [];
    if(vn.ob) rows.push({date:'—',vno:'OB',desc:'Opening Balance',vFreight:0,halting:0,munshiyana:0,totalDebit:Math.max(vn.ob,0),credit:Math.max(-vn.ob,0),balance:runBal});
    trips.filter(t=>t.broker===vn.name && BILLED.includes(t.status))
      .sort((a,b)=>a.date.localeCompare(b.date))
      .forEach(t=>{
        const mu   = t.munshiyana||0;
        const halt = (t.vendorHalting||0);
        const cHalt = (t.clientHalting||0);
        const vwsc = t.vendorWeightStation||0;
        const totalDebit = (t.vFreight||0) + halt + vwsc - mu;  // Freight + Halting + VendorWSC − Munshiyana
        runBal += totalDebit;
        rows.push({date:t.date, vno:'FR-'+(t.builty||t.id),
          desc:`${t.vehicle} · ${t.product} · ${t.route} [${t.status}]`,
          vFreight:t.vFreight||0, halting:halt, clientHalting:cHalt, munshiyana:mu,
          totalDebit, credit:0, balance:runBal});
      });
    (vn._payments||[]).sort((a,b)=>a.date.localeCompare(b.date))
      .forEach(p=>{
        runBal -= p.amount||0;
        rows.push({date:p.date, vno:'PAY-'+p.id,
          desc:`Payment made · ${p.method||'Bank Transfer'}${p.ref?' ('+p.ref+')':''}`,
          vFreight:0, halting:0, munshiyana:0,
          totalDebit:0, credit:p.amount, balance:runBal});
      });

    if(rows.length===0){
      const emS={font:{name:'Calibri',sz:10,italic:true,color:{rgb:C.muted}},fill:{fgColor:{rgb:C.light}},alignment:{horizontal:'center',vertical:'center'}};
      wc(ws,r,0,'No transactions yet',emS); for(let c=1;c<NC;c++) wc(ws,r,c,'',emS); mg(ws,r,0,r,NC-1); r++;
    } else {
      chronological(rows).forEach((l,i)=>{
        const a=i%2!==0;
        wc(ws,r,0,l.date,S.dRs(a));
        wc(ws,r,1,vn.name,S.dL(a));
        wc(ws,r,2,l.vno,S.dRs(a));
        wc(ws,r,3,l.desc,S.dL(a));
        wc(ws,r,4,l.vFreight>0?n(l.vFreight):0,l.vFreight>0?S.mRed(a):S.dRs(a));
        const haltDisplay = l.halting>0 ? `${l.halting} (C:${l.clientHalting||l.halting})` : 0;
        wc(ws,r,5,l.halting>0?n(l.halting):0,l.halting>0?{...S.dR(a),font:{name:'Calibri',bold:true,sz:10,color:{rgb:'1D4ED8'}}}:S.dRs(a));
        wc(ws,r,6,l.munshiyana>0?n(l.munshiyana):0,l.munshiyana>0?{...S.dR(a),font:{name:'Calibri',sz:10,color:{rgb:'B45309'}}}:S.dRs(a));
        wc(ws,r,7,l.totalDebit>0?n(l.totalDebit):0,l.totalDebit>0?S.mRed(a):S.dRs(a));
        wc(ws,r,8,l.credit>0?n(l.credit):0,l.credit>0?S.mGreen(a):S.dRs(a));
        wc(ws,r,9,n(l.balance),l.balance>0?S.mRed(a):S.mGreen(a)); r++;
      });
    }

    // Formula note row
    const noteS={font:{name:'Calibri',sz:9,italic:true,color:{rgb:'166534'}},fill:{fgColor:{rgb:'F0FDF4'}},alignment:{horizontal:'left',vertical:'center',indent:1},border:{top:bdr(C.border),bottom:bdr(C.border)}};
    wc(ws,r,0,'Formula: Vendor Freight + Halting + Weigh Bridge Charges − Munshiyana = Net Payable',noteS);
    for(let c=1;c<NC;c++) wc(ws,r,c,'',noteS); mg(ws,r,0,r,NC-1); r++;

    const cbS={font:{name:'Calibri',bold:true,sz:10,color:{rgb:C.white}},fill:{fgColor:{rgb:vn.balance>0?'DC2626':'166534'}},alignment:{horizontal:'right',vertical:'center',indent:1},numFmt:'#,##0'};
    const cbL={...cbS,alignment:{horizontal:'left',vertical:'center',indent:1}};
    wc(ws,r,0,'',cbL); wc(ws,r,1,'CLOSING BALANCE',cbL); for(let c=2;c<NC-1;c++) wc(ws,r,c,'',cbL);
    mg(ws,r,0,r,NC-2); wc(ws,r,NC-1,n(vn.balance),cbS); r++;

    for(let c=0;c<NC;c++) wc(ws,r,c,'',S.blank); mg(ws,r,0,r,NC-1); r++;
  });

  r = footer(ws,r,NC);
  ws['!cols'] = WCH.map(w=>({wch:w}));
  ref(ws,r,NC-1); return ws;
}

// ══════════════════════════════════════════════════════════════
// EXPORTS
// ══════════════════════════════════════════════════════════════
export function downloadFullExcel({trips,clients,vendors,fleet,staff,expenses,payroll}) {
  const wb=XLSXStyle.utils.book_new();
  wb.Props={Title:'PGT International ERP Report',Company:CO.name,Author:CO.name};
  XLSXStyle.utils.book_append_sheet(wb,sheetSummary(trips,clients,vendors,fleet,staff,expenses),'📊 Summary');
  XLSXStyle.utils.book_append_sheet(wb,sheetTrips(trips),'📦 Log Book');
  XLSXStyle.utils.book_append_sheet(wb,sheetClients(clients,trips),'👥 Clients');
  XLSXStyle.utils.book_append_sheet(wb,sheetClientLedger(clients,trips),'📒 Client Ledger');
  XLSXStyle.utils.book_append_sheet(wb,sheetVendors(vendors,trips),'🏠 Vendors');
  XLSXStyle.utils.book_append_sheet(wb,sheetVendorLedger(vendors,trips),'📒 Vendor Ledger');
  XLSXStyle.utils.book_append_sheet(wb,sheetFleet(fleet,trips),'🚛 Fleet');
  XLSXStyle.utils.book_append_sheet(wb,sheetStaff(staff,payroll||[]),'👤 Staff');
  XLSXStyle.utils.book_append_sheet(wb,sheetExpenses(expenses||[]),'💳 Expenses');
  XLSXStyle.utils.book_append_sheet(wb,sheetPnL(trips.filter(isBilled),payroll||[],expenses||[]),'📈 P&L');
  const fn=`PGT_International_ERP_${new Date().toISOString().slice(0,10)}.xlsx`;
  XLSXStyle.writeFile(wb,fn);
  return fn;
}

export function downloadTripsExcel(trips) {
  const wb=XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb,sheetTrips(trips),'Log Book');
  XLSXStyle.writeFile(wb,`PGT_LogBook_${new Date().toISOString().slice(0,10)}.xlsx`);
}

export function downloadClientsExcel(clients,trips) {
  const wb=XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb,sheetClients(clients,trips),'Clients Receivable');
  XLSXStyle.writeFile(wb,`PGT_Clients_${new Date().toISOString().slice(0,10)}.xlsx`);
}

export function downloadVendorsExcel(vendors,trips) {
  const wb=XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb,sheetVendors(vendors,trips),'Vendors Payable');
  XLSXStyle.writeFile(wb,`PGT_Vendors_${new Date().toISOString().slice(0,10)}.xlsx`);
}
