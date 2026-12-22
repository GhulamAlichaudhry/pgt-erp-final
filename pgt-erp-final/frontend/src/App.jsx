import { useState, useEffect, useCallback, useRef } from "react";
import * as API from "./api.js";
import { downloadFullExcel, downloadTripsExcel, downloadClientsExcel, downloadVendorsExcel } from './excel.js';
import {
  BILLED_STATUSES,
  computeTripProfit,
} from './lib/balances.js';
import { computeGstInvoice } from './lib/tax.js';
import { buildClientLedger, buildVendorLedger } from './lib/statement.js';
import FieldPage from './pages/FieldPage.jsx';
import AuditPanel from './pages/AuditPanel.jsx';
import FbrDesk from './pages/FbrDesk.jsx';
import { AskPgt, BriefingCard, AgentKeysPanel } from './pages/AskPgt.jsx';
import { PROVINCES } from './lib/fbrCatalog.js';
import { fbrComplianceHtml } from './lib/fbrPrint.js';
import {
  MARGIN_WARN_PCT,
  tripMarginPct,
  isLowMarginTrip,
  findTripAnomalies,
  lowMarginActiveTrips,
  buildClientCreditHeat,
  buildProvinceRouteMatrix,
  buildProvinceSummary,
  buildVehicleScorecard,
  buildDriverScorecard,
  buildWhatsAppReminder,
} from './lib/insights.js';

// ─── COMPANY & HELPERS ─────────────────────────────────────
const CO = { name:"PGT International (Private) Limited", ntn:"B223032", phone:"0300-1210706", email:"ceo@pgtinternational.com", address:"PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal", bankName:"Allied Bank Limited (ABL)", bankAccount:"PGT International Pvt Ltd", bankNum:"ABL #0016" };
const pkr = n => n == null ? "—" : "Rs " + Number(n).toLocaleString("en-PK");
const uid = () => Math.random().toString(36).slice(2,9);
const today = () => new Date().toISOString().slice(0,10);
const fmtDate = d => d ? new Date(d).toLocaleDateString("en-PK",{day:"2-digit",month:"short",year:"numeric"}) : "—";

// ─── REPORT HELPERS ────────────────────────────────────────
const downloadCSV = (rows, filename) => {
  const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob = new Blob(["\uFEFF"+csv], {type:"text/csv;charset=utf-8;"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
};

const PRINT_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&display=swap');
  *{box-sizing:border-box;margin:0;padding:0} body{font-family:'DM Sans',sans-serif;background:#fff;color:#1E293B;font-size:12.5px}
  .sf{font-family:'Sora',sans-serif}
  /* LETTERHEAD */
  .lh{background:linear-gradient(135deg,#0f1c34,#1B2A4A);padding:0;border-radius:0;margin-bottom:0;overflow:hidden}
  .lh-top{display:flex;justify-content:space-between;align-items:center;padding:18px 24px 14px}
  .lh-logo{display:flex;align-items:center;gap:12px}
  .lh-icon{width:46px;height:46px;border-radius:11px;background:linear-gradient(135deg,#D97706,#B45309);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0}
  .lh-co{color:#fff}.lh-name{font-family:'Sora',sans-serif;font-size:17px;font-weight:800;line-height:1.2}
  .lh-sub{font-size:10px;opacity:.7;margin-top:2px}
  .lh-kpi{display:flex;gap:20px;text-align:right}
  .kpi-b{color:#fff}.kpi-l{font-size:9px;opacity:.65;text-transform:uppercase;letter-spacing:.5px}
  .kpi-v{font-family:'Sora',sans-serif;font-size:16px;font-weight:800;color:#F59E0B;margin-top:1px}
  .lh-bar{background:#D97706;padding:7px 24px;display:flex;justify-content:space-between;align-items:center}
  .lh-rtitle{font-family:'Sora',sans-serif;font-size:12px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:.7px}
  .lh-rdate{font-size:10px;color:#fff9}
  .lh-addr{background:#162036;padding:6px 24px;font-size:9.5px;color:#94A3B8;display:flex;gap:16px}
  /* TABLE — wrap by default so wide reports do not shrink the page */
  .tw{overflow-x:auto;margin-top:14px}
  table{width:100%;border-collapse:collapse;font-size:11.5px}
  thead tr{background:#F0F4F9}
  th{text-align:left;padding:8px 11px;font-size:10px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.6px;border-bottom:2px solid #E2E8F0;white-space:normal;word-break:break-word}
  td{padding:7px 11px;border-bottom:1px solid #F1F5F9;white-space:normal;word-break:break-word;vertical-align:middle}
  td.nowrap, th.nowrap{white-space:nowrap}
  tbody tr:nth-child(even){background:#FAFBFE}
  tbody tr:last-child td{border-bottom:none}
  .r{text-align:right}.gn{color:#166534;font-weight:700}.rd{color:#DC2626;font-weight:700}.am{color:#D97706;font-weight:700}.nv{color:#1B2A4A;font-weight:700}
  .tot{background:#1B2A4A;color:#fff;font-weight:800}.tot td{border-bottom:none;padding:9px 11px}
  /* LEDGER */
  .led-hdr{background:linear-gradient(135deg,#0f1c34,#1B2A4A);border-radius:9px;padding:13px 16px;margin:16px 0 10px;display:flex;justify-content:space-between;align-items:center}
  .led-party{font-family:'Sora',sans-serif;font-size:13px;font-weight:700;color:#fff}
  .led-bal{text-align:right}.led-bl{font-size:9px;color:#fff7;text-transform:uppercase;letter-spacing:.5px}
  .led-bv{font-family:'Sora',sans-serif;font-size:16px;font-weight:800;color:#F59E0B}
  /* WATERMARK */
  .wm{position:fixed;bottom:16px;right:16px;font-size:9px;color:#CBD5E1;font-style:italic}
  /* PRINT */
  @media print{.no-print{display:none!important}.page-break{page-break-before:always}}
  /* KPI GRID */
  .kpig{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
  .kpic{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 13px;border-left:3px solid #1B2A4A}
  .kpiv{font-family:'Sora',sans-serif;font-size:16px;font-weight:800;color:#1B2A4A}
  .kpil{font-size:9px;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:.5px;margin-top:2px}
  .kpis{font-size:10px;color:#166534;font-weight:600;margin-top:2px}
  /* VOUCHER */
  .vch{border:2px solid #E2E8F0;border-radius:10px;padding:18px;margin:14px 0}
  .vch-row{display:flex;border-bottom:1px solid #F1F5F9;padding:8px 0}.vch-l{font-weight:700;width:38%;color:#64748B;font-size:11px}.vch-v{font-size:11px}
  .sig-row{display:flex;justify-content:space-around;margin-top:36px;padding:0 12px}
  .sig{text-align:center;min-width:120px}.sig-line{border-top:1px solid #1B2A4A;padding-top:5px;font-size:9px;color:#64748B;margin-top:0}
  /* SECTION HEADING */
  .sec-h{background:#F0F4F9;border-left:4px solid #D97706;padding:8px 13px;font-family:'Sora',sans-serif;font-size:11px;font-weight:700;color:#1B2A4A;margin:16px 0 8px}
`;

// ─── PRINT MODAL SYSTEM (no popup blocker) ─────────────────
let _setPrintDoc = null;
const printHTML = (bodyHTML, title, orientation = 'portrait') => {
  const usableWidth = orientation === 'landscape' ? '273mm' : '186mm';
  const full = `<!DOCTYPE html><html><head><title>${title}</title><style>
    ${PRINT_CSS}
    @page { size: A4 ${orientation}; margin: 12mm; }
    body { width: ${usableWidth}; max-width: ${usableWidth}; }
    @media print { @page { size: A4 ${orientation}; margin: 12mm; } body { width: ${usableWidth}; max-width: ${usableWidth}; } }
  </style></head><body>
  ${bodyHTML}
  <div class="ft" style="margin-top:20px;font-size:9px;color:#94A3B8;text-align:center;border-top:1px solid #E2E8F0;padding-top:8px">
    ${CO.name} &nbsp;·&nbsp; ${CO.phone} &nbsp;·&nbsp; ${CO.email} &nbsp;·&nbsp; NTN: ${CO.ntn} &nbsp;·&nbsp; ${CO.address}
  </div>
  <script>window.onload=function(){window.print();}<\/script>
  </body></html>`;
  const w = window.open('', '_blank', 'width=1050,height=780');
  if (w) { w.document.write(full); w.document.close(); }
};

const PrintModal = ({doc, onClose}) => null;

// ─── SEED DATA (cleared for fresh start) ──────────────────
const SEED_CLIENTS = [];
const SEED_VENDORS = [];
const SEED_FLEET = [];
const SEED_TRIPS = [];

const SEED_EXPENSES = [];
const SEED_STAFF = [];
const SEED_PAYROLL_HIST = [];

const DEFAULT_BANKS = [
  "Faysal Bank (FAF-Fays#5130)",
  "Meezan Bank (FAF-Mez#3008)",
  "Allied Bank Limited (ABL)",
  "HBL - Habib Bank Limited",
  "UBL - United Bank Limited",
  "MCB Bank Limited",
  "Bank Alfalah",
  "Bank Al-Habib",
  "National Bank of Pakistan (NBP)",
  "Standard Chartered Pakistan",
  "Silk Bank",
  "JS Bank",
  "Dubai Islamic Bank (DIB)",
  "Cash Payment",
];
const ST = {"Booked":{bg:"#EFF6FF",c:"#1D4ED8",d:"#3B82F6"},"In Transit":{bg:"#FFFBEB",c:"#B45309",d:"#F59E0B"},"Delivered":{bg:"#F0FDF4",c:"#15803D",d:"#22C55E"},"Invoiced":{bg:"#F5F3FF",c:"#6D28D9",d:"#8B5CF6"},"Paid":{bg:"#ECFDF5",c:"#065F46",d:"#10B981"}};
const FST = {"Available":{bg:"#F0FDF4",c:"#15803D",d:"#22C55E"},"On Trip":{bg:"#FFFBEB",c:"#B45309",d:"#F59E0B"},"Maintenance":{bg:"#FEF2F2",c:"#DC2626",d:"#EF4444"},"Inactive":{bg:"#F1F5F9",c:"#64748B",d:"#94A3B8"}};
const BASE_VTYPES = ["Flat Bed","20 Ft Container","40 Ft Container","40 Ft Half Body","Double 20 Ft","Other"];
const BASE_PRODUCTS = ["Cotton Bales","Lactose","Feed","Pumice Stone","Soyabean Meal","Natural Rubber","Paper Reels","Crockery","Chemicals","Other"];
const ROLES = ["Super Admin","Manager Finance","Accounts Manager","Operations","Data Entry","Report Viewer"];
const DEPTS = ["Operations","Accounts","Administration","Logistics","HR"];
const POSITIONS = ["Port Supervisor","Operations Manager","Accounts Manager","Driver","Data Entry Operator","Office Boy","Dispatcher","Mechanic","Security Guard","HR Manager"];

// ─── CSS ─────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--nv:#1B2A4A;--nv2:#243558;--am:#D97706;--am2:#F59E0B;--gn:#16A34A;--rd:#DC2626;--bg:#F0F4F9;--wh:#FFF;--bd:#E2E8F0;--tx:#1E293B;--mu:#64748B;--lt:#F8FAFC}
body{font-family:'DM Sans',sans-serif;background:var(--bg);color:var(--tx);font-size:14px}
::-webkit-scrollbar{width:5px;height:5px}::-webkit-scrollbar-thumb{background:#CBD5E1;border-radius:8px}
input,select,textarea,button{font-family:inherit}
.sf{font-family:'Sora',sans-serif}
.app{display:flex;min-height:100vh}
.sb{width:236px;background:linear-gradient(175deg,#0f1c34,#1B2A4A);display:flex;flex-direction:column;position:fixed;height:100vh;z-index:100}
.sb-head{padding:18px 14px;border-bottom:1px solid #fff2}
.sb-logo{display:flex;align-items:center;gap:10px}
.sb-icon{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#D97706,#b45309);display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0}
.sb-name{font-family:'Sora',sans-serif;font-size:13px;font-weight:800;color:#fff;line-height:1.2}
.sb-sub{font-size:9px;color:#fff5;font-weight:500}
.sb-nav{flex:1;overflow-y:auto;padding:8px}
.nb-grp{font-size:9px;font-weight:800;color:#fff3;text-transform:uppercase;letter-spacing:1.5px;padding:10px 10px 4px}
.ni{display:flex;align-items:center;gap:9px;padding:9px 10px;border-radius:9px;cursor:pointer;color:#fff8;font-size:13px;font-weight:500;transition:all .15s;margin-bottom:1px}
.ni:hover{background:#fff1;color:#fff}
.ni.on{background:#fff2;color:#fff;border-left:2px solid #F59E0B}
.nbdg{margin-left:auto;background:#D97706;color:#fff;border-radius:20px;font-size:9px;font-weight:800;padding:2px 7px}
.sb-foot{padding:10px 12px;border-top:1px solid #fff2}
.sb-user{display:flex;align-items:center;gap:9px;padding:8px;border-radius:9px;background:#fff1}
.sb-av{width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#D97706,#b45309);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#fff;flex-shrink:0}
.sb-uname{font-size:12px;font-weight:700;color:#ffffffdd}
.sb-role{font-size:10px;color:#fff5}
.mn{margin-left:236px;flex:1;display:flex;flex-direction:column;min-height:100vh}
.topbar{background:#fff;border-bottom:1px solid var(--bd);height:58px;padding:0 24px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:50}
.tb-title{font-family:'Sora',sans-serif;font-size:16px;font-weight:700;color:var(--nv)}
.tb-sub{font-size:11px;color:var(--mu);margin-top:1px}
.page{padding:22px 24px;flex:1}
.btn{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;border:none;transition:all .15s;white-space:nowrap}
.btn:active{transform:scale(.97)}
.b-p{background:var(--nv);color:#fff}.b-p:hover{background:var(--nv2)}
.b-o{background:#fff;color:var(--nv);border:1.5px solid var(--bd)}.b-o:hover{border-color:var(--nv);background:var(--lt)}
.b-g{background:var(--gn);color:#fff}.b-g:hover{background:#15803d}
.b-r{background:#FEF2F2;color:var(--rd);border:1.5px solid #FECACA}.b-r:hover{background:#FEE2E2}
.b-am{background:var(--am);color:#fff}.b-am:hover{background:#b45309}
.b-pu{background:#7C3AED;color:#fff}.b-pu:hover{background:#6D28D9}
.b-teal{background:#0D9488;color:#fff}.b-teal:hover{background:#0F766E}
.b-sm{padding:6px 11px;font-size:12px}
.b-xs{padding:4px 8px;font-size:11px}
.kg{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:18px}
.kc{background:#fff;border:1px solid var(--bd);border-radius:13px;padding:16px 18px}
.ki{width:38px;height:38px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:18px;margin-bottom:10px}
.kv{font-family:'Sora',sans-serif;font-size:20px;font-weight:800;color:var(--nv)}
.kl{font-size:11px;color:var(--mu);margin-top:2px;font-weight:600;text-transform:uppercase;letter-spacing:.4px}
.kd{font-size:11px;font-weight:600;margin-top:4px;color:var(--gn)}
.card{background:#fff;border:1px solid var(--bd);border-radius:13px;overflow:hidden}
.ch{padding:14px 18px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;gap:10px}
.ct{font-family:'Sora',sans-serif;font-size:13px;font-weight:700;color:var(--nv)}
.cp{padding:16px 18px}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse}
thead tr{background:var(--bg)}
th{text-align:left;padding:9px 13px;font-size:10px;font-weight:800;color:var(--mu);text-transform:uppercase;letter-spacing:.7px;border-bottom:1px solid var(--bd);white-space:nowrap}
td{padding:10px 13px;font-size:13px;border-bottom:1px solid #F1F5F9;white-space:nowrap;vertical-align:middle}
tbody tr:hover{background:#FAFBFE}
tbody tr:last-child td{border-bottom:none}
.bdg{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:20px;font-size:11px;font-weight:700}
.bdt{width:5px;height:5px;border-radius:50%}
.fstrip{display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.fsel{border:1.5px solid var(--bd);border-radius:8px;padding:7px 11px;font-size:12px;color:var(--tx);outline:none;background:#fff;cursor:pointer}
.fsel:focus{border-color:var(--nv)}
.srch{position:relative}
.srch input{border:1.5px solid var(--bd);border-radius:8px;padding:7px 11px 7px 32px;font-size:13px;outline:none;width:210px;background:#fff;transition:all .15s}
.srch input:focus{border-color:var(--nv);width:250px}
.srch span{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--mu);font-size:13px;pointer-events:none}
.ss{display:flex;gap:9px;margin-bottom:14px;flex-wrap:wrap}
.sp{background:#fff;border:1px solid var(--bd);border-radius:9px;padding:9px 14px;min-width:120px}
.spl{font-size:10px;color:var(--mu);font-weight:700;text-transform:uppercase;letter-spacing:.4px}
.spv{font-family:'Sora',sans-serif;font-size:15px;font-weight:800;color:var(--nv);margin-top:1px}
.mov{position:fixed;inset:0;background:#00000070;display:flex;align-items:center;justify-content:center;z-index:200;padding:16px;backdrop-filter:blur(2px)}
.mod{background:#fff;border-radius:15px;width:100%;max-width:740px;max-height:90vh;overflow-y:auto;box-shadow:0 24px 60px #0000003a}
.mod-sm{max-width:480px}
.mod-lg{max-width:920px}
.mh{padding:16px 20px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:#fff;z-index:1;border-radius:15px 15px 0 0}
.mt{font-family:'Sora',sans-serif;font-size:14px;font-weight:700;color:var(--nv)}
.mx{width:28px;height:28px;border-radius:7px;border:none;background:var(--bg);cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--mu);font-size:16px}
.mx:hover{background:var(--bd)}
.mb{padding:18px 20px}
.mft{padding:13px 20px;border-top:1px solid var(--bd);display:flex;justify-content:flex-end;gap:8px}
.fg{display:grid;gap:12px}
.fg2{grid-template-columns:1fr 1fr}
.fg3{grid-template-columns:1fr 1fr 1fr}
.fg4{grid-template-columns:1fr 1fr 1fr 1fr}
.fgp{display:flex;flex-direction:column;gap:4px}
.flab{font-size:11px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.4px}
.flab .r{color:var(--rd)}
.fc{border:1.5px solid var(--bd);border-radius:8px;padding:8px 11px;font-size:13px;color:var(--tx);outline:none;transition:border .15s;background:#fff;width:100%}
.fc:focus{border-color:var(--nv)}
.fc-b{background:#EFF6FF;border-color:#93C5FD;color:#1D4ED8;font-weight:700}
.fc-g{background:#F0FDF4;border-color:#86EFAC;color:#166534;font-weight:700}
.sec{background:var(--lt);border:1px solid var(--bd);border-radius:9px;padding:13px;margin-bottom:12px}
.sec-t{font-size:11px;font-weight:800;color:var(--nv);text-transform:uppercase;letter-spacing:.7px;margin-bottom:10px}
.lhdr{border-radius:10px;padding:14px 18px;margin-bottom:13px;display:flex;justify-content:space-between;align-items:center}
.lp{font-family:'Sora',sans-serif;font-size:14px;font-weight:700}
.lb{font-family:'Sora',sans-serif;font-size:20px;font-weight:800;color:var(--am2)}
.bars{display:flex;align-items:flex-end;gap:6px;height:120px}
.bg2{display:flex;align-items:flex-end;gap:3px;flex:1}
.bbar{border-radius:4px 4px 0 0;min-width:10px;cursor:pointer}
.blabs{display:flex;justify-content:space-around;margin-top:5px}
.blab{font-size:10px;color:var(--mu);text-align:center;flex:1}
.rg{display:grid;grid-template-columns:repeat(3,1fr);gap:13px}
.rc{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:16px;transition:all .15s}
.rc:hover{border-color:#6366F1;box-shadow:0 4px 18px #6366f115;transform:translateY(-2px)}
.rci{width:42px;height:42px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:20px;margin-bottom:10px}
.tog{width:38px;height:21px;border-radius:20px;cursor:pointer;position:relative;border:none;transition:background .2s}
.tog::after{content:"";position:absolute;width:15px;height:15px;border-radius:50%;background:#fff;top:3px;left:3px;transition:transform .2s;box-shadow:0 1px 3px #0003}
.tog.on{background:var(--gn)}.tog.on::after{transform:translateX(17px)}
.tog.off{background:#CBD5E1}
.fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:13px}
.fcard{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:15px;transition:all .15s;cursor:pointer}
.fcard:hover{box-shadow:0 4px 14px #0000001a;transform:translateY(-1px)}
.pp{display:inline-flex;align-items:center;gap:6px;border-radius:8px;padding:5px 11px;margin-bottom:12px;font-size:13px;font-weight:700}
.lw{min-height:100vh;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#0d1a2e,#1B2A4A,#2a4a7a)}
.lc{background:#fff;border-radius:20px;padding:42px;width:420px;box-shadow:0 32px 80px #0000004d}
.lin{width:100%;border:1.5px solid var(--bd);border-radius:9px;padding:11px 13px;font-size:14px;color:var(--tx);outline:none;transition:all .18s;background:var(--bg)}
.lin:focus{border-color:var(--nv);background:#fff}
.lbtn{width:100%;background:var(--nv);color:#fff;border:none;border-radius:10px;padding:13px;font-size:15px;font-weight:700;font-family:'Sora',sans-serif;cursor:pointer;transition:all .18s;margin-top:8px}
.lbtn:hover{background:var(--nv2);transform:translateY(-1px)}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.g23{display:grid;grid-template-columns:2fr 1fr;gap:14px}
.c-gn{color:var(--gn)}.c-rd{color:var(--rd)}.c-am{color:var(--am)}.c-nv{color:var(--nv)}.c-mu{color:var(--mu)}
.fw7{font-weight:700}.fw8{font-weight:800}
.mb14{margin-bottom:14px}
.toast{position:fixed;top:18px;right:18px;z-index:999;background:#fff;border:1px solid var(--bd);border-radius:12px;padding:12px 16px;box-shadow:0 8px 24px #00000020;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;border-left:4px solid var(--gn);min-width:280px;animation:tin .25s ease}
@keyframes tin{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}
hr.dv{border:none;border-top:1px solid var(--bd);margin:14px 0}
.tabs{display:flex;gap:2px;border-bottom:2px solid var(--bd);margin-bottom:16px}
.tab{padding:9px 18px;font-size:13px;font-weight:600;cursor:pointer;border:none;background:none;color:var(--mu);border-bottom:2px solid transparent;margin-bottom:-2px;transition:all .15s}
.tab.on{color:var(--nv);border-bottom-color:var(--am2)}
.adv-warn{background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;padding:4px 9px;font-size:11px;color:#B45309;font-weight:700}
.adv-ok{background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:4px 9px;font-size:11px;color:#166534;font-weight:700}

/* ── HAMBURGER ──────────────────────────────────────────── */
.hmb{display:none;flex-direction:column;gap:5px;cursor:pointer;padding:6px;border-radius:8px;border:none;background:var(--bg)}
.hmb span{display:block;width:22px;height:2px;background:var(--nv);border-radius:2px;transition:all .25s}
.hmb.open span:nth-child(1){transform:translateY(7px) rotate(45deg)}
.hmb.open span:nth-child(2){opacity:0}
.hmb.open span:nth-child(3){transform:translateY(-7px) rotate(-45deg)}

/* ── OVERLAY ─────────────────────────────────────────────── */
.sb-overlay{display:none;position:fixed;inset:0;background:#00000060;z-index:99;backdrop-filter:blur(2px)}
.sb-overlay.show{display:block}

/* ─── RESPONSIVE BREAKPOINTS ────────────────────────────── */

/* Tablet: 768px – 1100px */
@media(max-width:1100px){
  .sb{width:200px}
  .mn{margin-left:200px}
  .kg{grid-template-columns:repeat(2,1fr)}
  .rg{grid-template-columns:repeat(2,1fr)}
  .fg4{grid-template-columns:1fr 1fr}
}

/* Mobile: ≤ 768px */
@media(max-width:768px){
  /* Sidebar: slide-in drawer */
  .hmb{display:flex}
  .sb{width:260px;transform:translateX(-100%);transition:transform .28s cubic-bezier(.4,0,.2,1)}
  .sb.open{transform:translateX(0)}
  .mn{margin-left:0}

  /* Topbar */
  .topbar{padding:0 14px;height:54px}
  .tb-title{font-size:14px}
  .tb-sub{display:none}

  /* Page padding */
  .page{padding:14px}

  /* KPI grid: 2 cols */
  .kg{grid-template-columns:repeat(2,1fr);gap:9px}
  .kc{padding:12px 13px}
  .kv{font-size:16px}

  /* Report grid: 1 col */
  .rg{grid-template-columns:1fr}

  /* Filter strip: wrap */
  .fstrip{flex-wrap:wrap;gap:6px}
  .fstrip .btn{font-size:12px;padding:7px 11px}
  .srch input{width:100% !important}
  .srch{flex:1;min-width:0}
  .fsel{flex:1}

  /* Stats strip: wrap */
  .ss{flex-wrap:wrap;gap:7px}
  .sp{flex:1;min-width:calc(50% - 7px)}

  /* Forms: 1 col */
  .fg2,.fg3,.fg4{grid-template-columns:1fr}
  .g2,.g23{grid-template-columns:1fr}

  /* Tables: scroll */
  .tw{overflow-x:auto;-webkit-overflow-scrolling:touch}
  td,th{font-size:12px;padding:8px 10px}

  /* Cards */
  .card{border-radius:10px}
  .ch{flex-wrap:wrap;gap:8px;padding:11px 13px}
  .ch .btn{font-size:11px;padding:5px 9px}

  /* Modal: full screen */
  .mov{padding:0;align-items:flex-end}
  .mod{border-radius:18px 18px 0 0;max-height:92vh;max-width:100%}
  .mod-sm,.mod-lg{max-width:100%;border-radius:18px 18px 0 0}
  .mh{padding:14px 16px}
  .mb{padding:14px 16px}
  .mft{padding:12px 16px}

  /* Login card */
  .lc{width:calc(100vw - 28px);padding:28px 22px;border-radius:16px}

  /* Hide mini chart bars in KPI cards on mobile */
  .kpi-bars-hide{display:none}

  /* Dashboard chart grid */
  div[style*="grid-template-columns:2fr 1fr"]{grid-template-columns:1fr !important}
  div[style*="grid-template-columns:repeat(4,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  div[style*="grid-template-columns:repeat(3,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  div[style*="grid-template-columns:1fr 1fr 1fr"]{grid-template-columns:1fr !important}

  /* Fleet card grid */
  .fgrid{grid-template-columns:1fr}
  .resp-kpi5,.resp-5col{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr !important}
  .resp-6col{grid-template-columns:repeat(2,1fr) !important}
  .resp-report-grid{grid-template-columns:1fr 1fr !important}
  .cf-kpi{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr 1fr !important}
  .resp-6col{grid-template-columns:repeat(3,1fr) !important}

  /* Payroll table action buttons */
  .b-xs{padding:3px 7px;font-size:10px}
}

/* Responsive chart grid */
.resp-chart{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
@media(max-width:900px){.resp-chart{grid-template-columns:1fr !important}}

/* Small phones: ≤ 400px */
@media(max-width:400px){
  .resp-kpi5,.resp-5col{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr !important}
  .resp-6col{grid-template-columns:repeat(2,1fr) !important}
  .resp-report-grid{grid-template-columns:1fr !important}
  .kg{grid-template-columns:1fr}
  .sp{min-width:100%}
  .page{padding:10px}
  .topbar{padding:0 10px}

  /* Dashboard inline grids */
  div[style*="repeat(6,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  div[style*="repeat(5,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  div[style*="grid-template-columns:'repeat(4,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  div[style*="1fr 1fr 1fr"]{grid-template-columns:1fr 1fr !important}

  /* Reports section cards: 1 col */
  div[style*="Math.min"]{grid-template-columns:1fr !important}

  /* Cash flow KPI */
  .cf-kpi{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr 1fr !important}
  .resp-6col{grid-template-columns:repeat(3,1fr) !important}

  /* Sidebar overlay backdrop */
  .sb-backdrop{display:block}

  /* Fleet filter bar */
  .fleet-bar{flex-direction:column}

  /* Trip filter bar: stack inputs */
  input[type="date"]{min-width:0;flex:1}

  /* Tables: min font */
  td,th{white-space:nowrap}

  /* Action buttons in tables: smaller */
  .b-xs{padding:2px 6px;font-size:10px}

  /* Modal footer: stack buttons */
  .mft{flex-wrap:wrap;gap:8px}
  .mft .btn{flex:1;min-width:120px;justify-content:center}

  /* Stats strip on mobile: 2 cols max */
  .ss .sp{min-width:calc(50% - 7px);flex:auto}
}

/* Responsive utility classes */
.resp-6col{display:grid;grid-template-columns:repeat(6,1fr)}
.resp-3col{display:grid;grid-template-columns:repeat(3,1fr)}
.resp-kpi5{display:grid;grid-template-columns:repeat(5,1fr)}
.resp-report-grid{display:grid}
.resp-5col{display:grid;grid-template-columns:repeat(5,1fr)}

/* Tablet: 769px - 1024px */
@media(min-width:769px) and (max-width:1024px){
  .sb{width:220px}
  .mn{margin-left:220px}
  .kg{grid-template-columns:repeat(2,1fr)}
  div[style*="repeat(5,1fr)"]{grid-template-columns:repeat(3,1fr) !important}
  div[style*="repeat(4,1fr)"]{grid-template-columns:repeat(2,1fr) !important}
  .fg3{grid-template-columns:1fr 1fr}
}
`;

// ─── SHARED COMPONENTS ─────────────────────────────────────
const Bdg = ({s,cfg}) => { const c = cfg?.[s]||{bg:"#F1F5F9",c:"#64748B",d:"#94A3B8"}; return <span className="bdg" style={{background:c.bg,color:c.c}}><span className="bdt" style={{background:c.d}}/>{s}</span>; };
const MX = ({onClick}) => <button className="mx" onClick={onClick}>✕</button>;
const Srch = ({v,oc,ph="Search…"}) => <div className="srch"><span>🔍</span><input value={v} onChange={e=>oc(e.target.value)} placeholder={ph}/></div>;
const Tog = ({on,onClick}) => <button className={`tog ${on?"on":"off"}`} onClick={onClick}/>;
const Toast = ({msg}) => msg ? <div className="toast">✅ {msg}</div> : null;
const ConfirmDel = ({msg,onYes,onNo}) => (
  <div className="mov"><div className="mod mod-sm">
    <div className="mh"><span className="mt">⚠️ Confirm Delete</span><MX onClick={onNo}/></div>
    <div className="mb"><p style={{fontSize:14,lineHeight:1.6}}>{msg}</p></div>
    <div className="mft"><button className="btn b-o" onClick={onNo}>Cancel</button><button className="btn b-r" onClick={onYes}>🗑 Delete</button></div>
  </div></div>
);

// Balance formulas live in ./lib/balances.js. Ledger rows live in ./lib/statement.js.

// ─── TRIP MODAL ────────────────────────────────────────────
// Freight modes: lumpSum (direct Rs amount) | perTon (weight × rate)
// Profit = cFreight - vFreight + munshiyana - localShift
// Halting charges: recorded but NOT deducted from PGT profit (paid by vehicle owner)
const TripModal = ({init,clients,vendors,fleet,staff=[],trips=[],customVtypes,setCVT,customProducts,setCPR,customDests,setCDST,onClose,onSave}) => {
  const isEdit = !!init?.id;
  const VTYPES   = [...BASE_VTYPES,  ...(customVtypes ||[]).map(x=>x.value)];
  const PRODUCTS = [...BASE_PRODUCTS,...(customProducts||[]).map(x=>x.value)];
  const DESTS    = [...(customDests||[]).map(x=>x.value)];
  const [newVtype,sNVT]=useState("");   const [addingVtype,sAVT]=useState(false);
  const [newProduct,sNPR]=useState(""); const [addingProduct,sAPR]=useState(false);
  const [newDest,sNDST]=useState("");   const [addingDest,sADST]=useState(false);
  const [newClientName,sNCL]=useState("");  const [addingClient,sACL]=useState(false);
  const [newVendorName,sNVN]=useState("");  const [addingVendor,sAVN]=useState(false);
  const isExternalDriverInit = !!(init && !init.driverId && init.driverName);
  const [addingDriver,sADR]=useState(isExternalDriverInit);
  const [customDriverName,sCDN]=useState(isExternalDriverInit ? (init.driverName||"") : "");
  const [customDriverPhone,sCDP]=useState(isExternalDriverInit ? (init.driverPhone||"") : "");
  const blank = {
    date:today(), client:"", broker:"", vehicle:"", builty:"", bl:"",
    vtype:"40 Ft Container", product:"", route:"", province:"Punjab", weight:"",
    freightMode:"lumpSum", cRate:"", cFreight:"",
    vFreightMode:"lumpSum", vRate:"", vFreight:"",
    munshiyana:"0", localShift:"0", clientHalting:"0", vendorHalting:"0",
    weightStationCharges:"0", vendorWeightStation:"0",
    driverId:"", driverName:"", driverPhone:"",
    isGSTInvoice:false, gstPct:"16", gstDeduct20:false,
    gstAmount:0, incomeTax:0, invoiceTotal:0,
    profit:"", status:"Booked"
  };
  const drivers = (staff||[]).filter(e => e.status === "Active");
  const [f,sf] = useState(init ? {
    ...blank, ...init,
    weight: init.weight||"",
    cRate:  init.cRate||"",   freightMode: init.freightMode||"lumpSum",
    vRate:  init.vRate||"",   vFreightMode: init.vFreightMode||"lumpSum",
    clientHalting:          init.clientHalting!==undefined ? String(init.clientHalting) : String(init.haltingCharges||"0"),
    vendorHalting:          init.vendorHalting!==undefined ? String(init.vendorHalting) : "0",
    weightStationCharges:   init.weightStationCharges||"0",
    province:               init.province||"Punjab",
    vendorWeightStation:    init.vendorWeightStation||"0",
    driverId:               init.driverId||"",
    driverName:             init.driverName||"",
    driverPhone:            init.driverPhone||"",
    isGSTInvoice:           init.isGSTInvoice||false,
    gstPct:                 init.gstPct||"16",
    gstDeduct20:            init.gstDeduct20||false,
  } : blank);

  const applyCustomDriver = () => {
    const name = customDriverName.trim();
    if (!name) { alert("Enter driver name"); return; }
    sf(p => ({ ...p, driverId: "", driverName: name, driverPhone: customDriverPhone.trim() }));
    sADR(false);
  };

  const upd = (k,v) => {
    const n = {...f,[k]:v};
    // Auto-apply client GST settings when client is selected
    if(k==='client' && v) {
      const cl = clients.find(c=>c.name===v);
      if(cl?.isGSTClient && !n.isGSTInvoice) {
        n.isGSTInvoice = true;
        n.gstPct       = cl.gstPct||'16';
        n.gstDeduct20  = cl.gstDeduct20||false;
      }
    }
    const w   = parseFloat(n.weight)||0;
    // Client freight
    if(n.freightMode==="perTon"){
      const cr = parseFloat(n.cRate)||0;
      if(cr>0 && w>0) n.cFreight = String(Math.round(w*cr));
    }
    // Vendor freight
    if(n.vFreightMode==="perTon"){
      const vr = parseFloat(n.vRate)||0;
      if(vr>0 && w>0) n.vFreight = String(Math.round(w*vr));
    }
    // Profit = Client Freight + wsc + clientHalting − vFreight + munshiyana − vendorHalting
    // Local/Shift is charged to client AND paid out → cancels → no net effect on profit
    // Halting: clientHalting collected from client, vendorHalting paid to vendor
    // If amounts differ, PGT gains/loses the difference
    const cf  = parseFloat(n.cFreight)||0;
    const vfr = parseFloat(n.vFreight)||0;
    const mu  = parseFloat(n.munshiyana)||0;
    const ls  = parseFloat(n.localShift)||0;
    const wsc  = parseFloat(n.weightStationCharges)||0;  // client WSC
    const vwsc = parseFloat(n.vendorWeightStation)||0;   // vendor WSC
    const ch   = parseFloat(n.clientHalting)||0;
    const vh   = parseFloat(n.vendorHalting)||0;
    n.profit   = String(computeTripProfit({ cFr:cf, wsc, ch, vFr:vfr, mu, vh, vwsc }));
    // GST Invoice — exact calculation sequence per business rules:
    // Step 1: subTotal = base freight + halting
    // Step 2: gstRaw = subTotal × GST%  (always full GST, never reduced before adding)
    // Step 3: totalInvoice = subTotal + gstRaw
    // Step 4: incomeTax = totalInvoice × 6%
    // Step 5: gstDeduction = gstRaw × 20% (only if gstDeduct20, applied separately at end)
    // Step 6: netReceivable = totalInvoice − incomeTax − gstDeduction
    {
      const tax = computeGstInvoice({
        cFreight: cf, clientHalting: ch, gstPct: n.gstPct,
        gstDeduct20: n.gstDeduct20, isGSTInvoice: n.isGSTInvoice,
      });
      n.gstAmount = tax.gstAmount;
      n.gstDeduction = tax.gstDeduction;
      n.incomeTax = tax.incomeTax;
      n.invoiceTotal = tax.invoiceTotal;
      n.totalInvoice = tax.totalInvoice;
    }
    sf(n);
  };
  const pv   = parseFloat(f.profit)||0;
  const cf   = parseFloat(f.cFreight)||0;
  const margin = cf>0 ? ((pv/cf)*100).toFixed(1) : "0";
  // Freight mode toggle helper
  const ModeBtn = ({mode, current, onChange, labels}) => (
    <div style={{display:"flex",gap:0,marginBottom:10,borderRadius:7,overflow:"hidden",border:"1.5px solid #E2E8F0"}}>
      {["lumpSum","perTon"].map(m=>(
        <button key={m} type="button"
          style={{flex:1,padding:"5px 0",fontSize:11,fontWeight:700,cursor:"pointer",border:"none",
            background:current===m?"#1B2A4A":"#F8FAFC",
            color:current===m?"#fff":"#64748B",transition:"all .15s"}}
          onClick={()=>onChange(m)}>
          {m==="lumpSum"?"💰 Lump Sum":"⚖️ Per Ton"}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mov"><div className="mod" style={{maxWidth:680}}>
      <div className="mh" style={{background:"linear-gradient(135deg,#0F1C34,#1B2A4A)"}}>
        <span className="mt" style={{color:"#fff"}}>{isEdit?"✏️ Edit Trip":"➕ New Trip Entry"}</span>
        <MX onClick={onClose}/>
      </div>

      {/* Profit banner */}
      {f.cFreight && (
        <div style={{margin:"12px 16px 0",padding:"10px 14px",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"space-between",
          background:pv>=0?"linear-gradient(135deg,#ECFDF5,#D1FAE5)":"linear-gradient(135deg,#FEF2F2,#FECACA)",
          border:`1.5px solid ${pv>=0?"#86EFAC":"#FCA5A5"}`}}>
          <div style={{fontSize:11,fontWeight:700,color:pv>=0?"#166534":"#991B1B",textTransform:"uppercase",letterSpacing:".4px"}}>
            {pv>=0?"✅ Net Profit":"⚠️ Loss"}
          </div>
          <div style={{fontSize:18,fontWeight:800,color:pv>=0?"#166534":"#DC2626"}}>{pkr(pv)}</div>
          <div style={{fontSize:11,color:pv>=0?"#166534":"#991B1B",opacity:.7}}>{margin}% margin</div>
        </div>
      )}

      <div className="mb" style={{paddingTop:10}}>
        {/* Trip Details */}
        <div className="sec">
          <div className="sec-t">📋 Trip Details</div>
          <div className="fg fg3 mb14">
            <div className="fgp"><label className="flab">Date *</label><input className="fc" type="date" value={f.date} onChange={e=>upd("date",e.target.value)}/></div>
            <div className="fgp"><label className="flab">Builty No.</label><input className="fc" type="number" placeholder="12688" value={f.builty} onChange={e=>upd("builty",e.target.value)}/></div>
            <div className="fgp"><label className="flab">BL# (Bill of Lading)</label><input className="fc" placeholder="MERA33836900" value={f.bl} onChange={e=>upd("bl",e.target.value)}/></div>
          </div>
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab">Client *</label>
              {!addingClient ? (
                <div style={{display:"flex",gap:5}}>
                  <select className="fc" style={{flex:1}} value={f.client} onChange={e=>upd("client",e.target.value)}>
                    <option value="">Select client…</option>{clients.map(c=><option key={c.id} value={c.name}>{c.name.split(",")[0]}</option>)}
                  </select>
                  <button type="button" title="Add new client" onClick={()=>sACL(true)}
                    style={{padding:"0 10px",background:"var(--am)",border:"none",borderRadius:7,color:"#fff",fontWeight:800,fontSize:14,cursor:"pointer",flexShrink:0}}>+</button>
                </div>
              ) : (
                <div style={{display:"flex",gap:5}}>
                  <input className="fc" style={{flex:1}} placeholder="Type new client name…" autoFocus
                    value={newClientName} onChange={e=>sNCL(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Enter"&&newClientName.trim()){upd("client",newClientName.trim());sNCL("");sACL(false);}if(e.key==="Escape")sACL(false);}}/>
                  <button type="button" onClick={()=>{if(newClientName.trim()){upd("client",newClientName.trim());sNCL("");sACL(false);}}}
                    style={{padding:"0 10px",background:"var(--gn)",border:"none",borderRadius:7,color:"#fff",fontWeight:800,cursor:"pointer",flexShrink:0}}>✓</button>
                  <button type="button" onClick={()=>{sNCL("");sACL(false);}}
                    style={{padding:"0 9px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer",flexShrink:0}}>✕</button>
                </div>
              )}
            </div>
            <div className="fgp"><label className="flab">Broker / Vendor *</label>
              {!addingVendor ? (
                <div style={{display:"flex",gap:5}}>
                  <select className="fc" style={{flex:1}} value={f.broker} onChange={e=>upd("broker",e.target.value)}>
                    <option value="">Select broker…</option>{vendors.map(v=><option key={v.id} value={v.name}>{v.name}</option>)}
                  </select>
                  <button type="button" title="Add new vendor" onClick={()=>sAVN(true)}
                    style={{padding:"0 10px",background:"var(--am)",border:"none",borderRadius:7,color:"#fff",fontWeight:800,fontSize:14,cursor:"pointer",flexShrink:0}}>+</button>
                </div>
              ) : (
                <div style={{display:"flex",gap:5}}>
                  <input className="fc" style={{flex:1}} placeholder="Type new vendor/broker name…" autoFocus
                    value={newVendorName} onChange={e=>sNVN(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Enter"&&newVendorName.trim()){upd("broker",newVendorName.trim());sNVN("");sAVN(false);}if(e.key==="Escape")sAVN(false);}}/>
                  <button type="button" onClick={()=>{if(newVendorName.trim()){upd("broker",newVendorName.trim());sNVN("");sAVN(false);}}}
                    style={{padding:"0 10px",background:"var(--gn)",border:"none",borderRadius:7,color:"#fff",fontWeight:800,cursor:"pointer",flexShrink:0}}>✓</button>
                  <button type="button" onClick={()=>{sNVN("");sAVN(false);}}
                    style={{padding:"0 9px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer",flexShrink:0}}>✕</button>
                </div>
              )}
            </div>
          </div>
          <div className="fg fg3 mb14">
            <div className="fgp"><label className="flab">Vehicle # *</label>
              <input className="fc" list="vlist" placeholder="JW-6444" value={f.vehicle} onChange={e=>upd("vehicle",e.target.value)}/>
              <datalist id="vlist">{fleet.map(v=><option key={v.id} value={v.reg}/>)}</datalist>
            </div>
            <div className="fgp"><label className="flab">Driver</label>
              {!addingDriver ? (
                <div>
                  <div style={{display:"flex",gap:5}}>
                    <select className="fc" style={{flex:1}} value={f.driverId||""} onChange={e=>{
                      const id=e.target.value;
                      const d=drivers.find(x=>x.id===id);
                      sCDN(""); sCDP("");
                      sf(p=>({...p, driverId:id, driverName:d?d.name:"", driverPhone:d?.phone||""}));
                    }}>
                      <option value="">— Unassigned —</option>
                      {drivers.map(d=><option key={d.id} value={d.id}>{d.id} · {d.name}{d.pos?` (${d.pos})`:""}</option>)}
                    </select>
                    <button type="button" title="Add external driver (name + phone)" onClick={()=>{
                      sADR(true);
                      sCDN(f.driverId ? "" : (f.driverName||""));
                      sCDP(f.driverId ? "" : (f.driverPhone||""));
                    }}
                      style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:14,fontWeight:800}}>+</button>
                  </div>
                  {!f.driverId && f.driverName && (
                    <div style={{marginTop:5,padding:"6px 9px",background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:7,fontSize:11,color:"#92400E"}}>
                      External driver: <strong>{f.driverName}</strong>
                      {f.driverPhone ? ` · ${f.driverPhone}` : ""}
                      <button type="button" onClick={()=>{sf(p=>({...p,driverId:"",driverName:"",driverPhone:""}));sCDN("");sCDP("");}}
                        style={{marginLeft:8,border:"none",background:"transparent",color:"#DC2626",cursor:"pointer",fontWeight:700,fontSize:11}}>Clear</button>
                    </div>
                  )}
                  <div style={{fontSize:9,color:"var(--mu)",marginTop:3}}>Staff list, or + for outside driver name &amp; phone</div>
                </div>
              ) : (
                <div style={{padding:"8px 10px",background:"#FFFBEB",border:"1.5px solid #FDE68A",borderRadius:8}}>
                  <div style={{fontSize:10,fontWeight:800,color:"#92400E",marginBottom:6}}>External driver (not on staff list)</div>
                  <div className="fg fg2" style={{marginBottom:6}}>
                    <div className="fgp" style={{marginBottom:0}}>
                      <label className="flab">Driver Name *</label>
                      <input className="fc" placeholder="e.g. Ali Raza" value={customDriverName} autoFocus
                        onChange={e=>sCDN(e.target.value)}
                        onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();applyCustomDriver();} if(e.key==="Escape")sADR(false);}}/>
                    </div>
                    <div className="fgp" style={{marginBottom:0}}>
                      <label className="flab">Phone Number</label>
                      <input className="fc" placeholder="03XX-XXXXXXX" value={customDriverPhone}
                        onChange={e=>sCDP(e.target.value)}
                        onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();applyCustomDriver();} if(e.key==="Escape")sADR(false);}}/>
                    </div>
                  </div>
                  <div style={{display:"flex",gap:5}}>
                    <button type="button" onClick={applyCustomDriver}
                      style={{padding:"5px 12px",background:"var(--gn)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontWeight:700,fontSize:12}}>✓ Use Driver</button>
                    <button type="button" onClick={()=>sADR(false)}
                      style={{padding:"5px 10px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer",fontSize:12}}>✕ Cancel</button>
                  </div>
                </div>
              )}
            </div>
            <div className="fgp"><label className="flab">Vehicle Type</label>
              <div style={{display:"flex",gap:5}}>
                <select className="fc" style={{flex:1}} value={f.vtype} onChange={e=>upd("vtype",e.target.value)}>
                  {VTYPES.map(v=><option key={v}>{v}</option>)}
                </select>
                <button type="button" title="Add custom type" onClick={()=>sAVT(v=>!v)}
                  style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:14,fontWeight:800}}>+</button>
              </div>
              {addingVtype&&<div style={{marginTop:5,display:"flex",gap:5}}>
                <input className="fc" style={{flex:1,marginTop:0}} placeholder="e.g. 60 Ft Lowbed" value={newVtype} onChange={e=>sNVT(e.target.value)}
                  onKeyDown={async e=>{if(e.key==="Enter"&&newVtype.trim()){try{const r=await API.createOption({category:"vtype",value:newVtype.trim()});setCVT(p=>[...p,r.data]);upd("vtype",newVtype.trim());sNVT("");sAVT(false);}catch(err){alert(err.message);}}}}/>
                <button type="button" onClick={async()=>{if(!newVtype.trim()){alert("Enter type name");return;}try{const r=await API.createOption({category:"vtype",value:newVtype.trim()});setCVT(p=>[...p,r.data]);upd("vtype",newVtype.trim());sNVT("");sAVT(false);}catch(err){alert(err.message);}}}
                  style={{padding:"0 10px",background:"var(--gn)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontWeight:700}}>✓ Add</button>
                <button type="button" onClick={()=>sAVT(false)} style={{padding:"0 9px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer"}}>✕</button>
              </div>}
            </div>
            <div className="fgp"><label className="flab">Product / Cargo</label>
              <div style={{display:"flex",gap:5}}>
                <select className="fc" style={{flex:1}} value={f.product} onChange={e=>upd("product",e.target.value)}>
                  <option value="">Select…</option>{PRODUCTS.map(p=><option key={p}>{p}</option>)}
                </select>
                <button type="button" title="Add custom product" onClick={()=>sAPR(v=>!v)}
                  style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:14,fontWeight:800}}>+</button>
              </div>
              {addingProduct&&<div style={{marginTop:5,display:"flex",gap:5}}>
                <input className="fc" style={{flex:1,marginTop:0}} placeholder="e.g. Steel Coils" value={newProduct} onChange={e=>sNPR(e.target.value)}
                  onKeyDown={async e=>{if(e.key==="Enter"&&newProduct.trim()){try{const r=await API.createOption({category:"product",value:newProduct.trim()});setCPR(p=>[...p,r.data]);upd("product",newProduct.trim());sNPR("");sAPR(false);}catch(err){alert(err.message);}}}}/>
                <button type="button" onClick={async()=>{if(!newProduct.trim()){alert("Enter product name");return;}try{const r=await API.createOption({category:"product",value:newProduct.trim()});setCPR(p=>[...p,r.data]);upd("product",newProduct.trim());sNPR("");sAPR(false);}catch(err){alert(err.message);}}}
                  style={{padding:"0 10px",background:"var(--gn)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontWeight:700}}>✓ Add</button>
                <button type="button" onClick={()=>sAPR(false)} style={{padding:"0 9px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer"}}>✕</button>
              </div>}
            </div>
          </div>
          <div className="fgp"><label className="flab">Route / Destination *</label>
            <div style={{display:"flex",gap:5}}>
              <input className="fc" style={{flex:1}} list="rdlist" placeholder="e.g. Karachi → Lahore" value={f.route} onChange={e=>upd("route",e.target.value)}/>
              <datalist id="rdlist">{DESTS.map(d=><option key={d} value={d}/>)}</datalist>
              <button type="button" title="Save as custom destination" onClick={()=>sADST(v=>!v)}
                style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:14,fontWeight:800}}>+</button>
            </div>
            {addingDest&&<div style={{marginTop:5,display:"flex",gap:5}}>
              <input className="fc" style={{flex:1,marginTop:0}} placeholder="e.g. Karachi → Faisalabad" value={newDest} onChange={e=>sNDST(e.target.value)}
                onKeyDown={async e=>{if(e.key==="Enter"&&newDest.trim()){try{const r=await API.createOption({category:"destination",value:newDest.trim()});setCDST(p=>[...p,r.data]);upd("route",newDest.trim());sNDST("");sADST(false);}catch(err){alert(err.message);}}}}/>
              <button type="button" onClick={async()=>{const v=newDest.trim()||f.route.trim();if(!v){alert("Enter destination");return;}try{const r=await API.createOption({category:"destination",value:v});setCDST(p=>[...p,r.data]);sNDST("");sADST(false);alert("Destination saved!");}catch(err){alert(err.message);}}}
                style={{padding:"0 10px",background:"var(--gn)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontWeight:700}}>✓ Save</button>
              <button type="button" onClick={()=>sADST(false)} style={{padding:"0 9px",background:"var(--bd)",border:"none",borderRadius:7,cursor:"pointer"}}>✕</button>
            </div>}
          </div>
          {/* Province / Region */}
          <div className="fgp" style={{marginTop:8}}>
            <label className="flab">📍 Province / Region</label>
            <div style={{display:"flex",gap:6}}>
              {["Punjab","Karachi","Sindh","KPK","Balochistan","AJK","Other"].map(pv=>(
                <button key={pv} type="button"
                  onClick={()=>upd("province",pv)}
                  style={{padding:"5px 12px",borderRadius:8,border:"1.5px solid",cursor:"pointer",fontSize:11,fontWeight:700,
                    borderColor:f.province===pv?"var(--am)":"var(--bd)",
                    background:f.province===pv?"var(--am)":"var(--bg)",
                    color:f.province===pv?"#fff":"var(--mu)"}}>
                  {pv}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Freight Grid */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
          {/* Client Freight */}
          <div className="sec" style={{marginBottom:0,background:"#F0F7FF",borderColor:"#BFDBFE"}}>
            <div className="sec-t" style={{color:"#1D4ED8",marginBottom:8}}>💰 Client Freight</div>
            <ModeBtn current={f.freightMode} onChange={v=>upd("freightMode",v)}/>
            <div className="fgp mb14">
              <label className="flab">Weight (Ton)</label>
              <input className="fc" type="number" step="0.01" placeholder="38.05" value={f.weight} onChange={e=>upd("weight",e.target.value)}/>
            </div>
            {f.freightMode==="perTon" ? (
              <>
                <div className="fgp mb14"><label className="flab">Rate / Ton (Rs)</label><input className="fc" type="number" placeholder="12,200" value={f.cRate} onChange={e=>upd("cRate",e.target.value)}/></div>
                <div className="fgp"><label className="flab">Total Freight (Rs) — auto</label><input className="fc fc-b" readOnly style={{background:"#EFF6FF",color:"#1D4ED8"}} value={f.cFreight?pkr(parseFloat(f.cFreight)||0):""}/></div>
              </>
            ) : (
              <div className="fgp"><label className="flab">Lump Sum Freight (Rs)</label><input className="fc fc-b" type="number" placeholder="410,000" value={f.cFreight} onChange={e=>upd("cFreight",e.target.value)}/></div>
            )}
            {/* Weight Station Charges — TWO separate fields */}
            <div style={{marginTop:8,background:"#FAFAFA",borderRadius:9,border:"1px solid #E5E7EB",padding:"10px 12px"}}>
              <div style={{fontSize:10,fontWeight:800,color:"#374151",marginBottom:8}}>⚖️ Weight Station Charges</div>
              <div className="fg fg2">
                <div className="fgp">
                  <label className="flab" style={{color:"#166534",fontWeight:700,fontSize:10}}>↑ Client Side (Rs)</label>
                  <input className="fc" type="number" placeholder="0" value={f.weightStationCharges} onChange={e=>upd("weightStationCharges",e.target.value)}
                    style={{borderColor:"#BBF7D0",background:"#F0FDF4"}}/>
                  <div style={{fontSize:8.5,color:"#166534",marginTop:2}}>Charged to client — added to invoice</div>
                </div>
                <div className="fgp">
                  <label className="flab" style={{color:"#DC2626",fontWeight:700,fontSize:10}}>↓ Vendor Side (Rs)</label>
                  <input className="fc" type="number" placeholder="0" value={f.vendorWeightStation} onChange={e=>upd("vendorWeightStation",e.target.value)}
                    style={{borderColor:"#FECACA",background:"#FEF2F2"}}/>
                  <div style={{fontSize:8.5,color:"#DC2626",marginTop:2}}>Paid at weigh bridge — deducted from vendor payable</div>
                </div>
              </div>
              {(parseFloat(f.weightStationCharges)||0)>0||(parseFloat(f.vendorWeightStation)||0)>0?(
                <div style={{marginTop:6,fontSize:9.5,color:"#64748B",background:"#F1F5F9",borderRadius:6,padding:"4px 8px",display:"flex",gap:12}}>
                  <span style={{color:"#166534",fontWeight:700}}>Client: +{pkr(parseFloat(f.weightStationCharges)||0)}</span>
                  <span>·</span>
                  <span style={{color:"#DC2626",fontWeight:700}}>Vendor: −{pkr(parseFloat(f.vendorWeightStation)||0)}</span>
                  {(parseFloat(f.weightStationCharges)||0)!==(parseFloat(f.vendorWeightStation)||0)&&
                    <span style={{color:"#B45309",fontWeight:700}}>· Net PGT: {pkr((parseFloat(f.weightStationCharges)||0)-(parseFloat(f.vendorWeightStation)||0))}</span>}
                </div>
              ):null}
            </div>
            {/* GST Invoice Toggle */}
            <div style={{marginTop:8,padding:"8px 10px",background:"#EFF6FF",borderRadius:8,border:"1px solid #BFDBFE"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom: f.isGSTInvoice?8:0}}>
                <input type="checkbox" id="gst-tog" checked={f.isGSTInvoice} onChange={e=>upd("isGSTInvoice",e.target.checked)}
                  style={{width:15,height:15,cursor:"pointer",accentColor:"#1D4ED8"}}/>
                <label htmlFor="gst-tog" style={{fontSize:11,fontWeight:700,color:"#1D4ED8",cursor:"pointer"}}>GST Invoice</label>
                {f.isGSTInvoice&&f.cFreight&&<span style={{marginLeft:"auto",fontSize:10,color:"#1D4ED8",fontWeight:700}}>Invoice Total: {pkr(f.invoiceTotal||0)}</span>}
              </div>
              {f.isGSTInvoice&&(
                <div>
                  <div style={{display:"flex",gap:8,marginBottom:6}}>
                    <div style={{flex:1}}>
                      <div style={{fontSize:10,fontWeight:700,color:"#1e40af",marginBottom:3}}>GST Rate</div>
                      <select className="fc" value={f.gstPct} onChange={e=>upd("gstPct",e.target.value)}
                        style={{fontSize:11}}>
                        <option value="15">15%</option>
                        <option value="16">16%</option>
                      </select>
                    </div>
                    <div style={{flex:1,display:"flex",flexDirection:"column",justifyContent:"flex-end"}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,padding:"5px 8px",background:"#DBEAFE",borderRadius:6}}>
                        <input type="checkbox" id="gst-ded" checked={f.gstDeduct20} onChange={e=>upd("gstDeduct20",e.target.checked)}
                          style={{width:13,height:13,cursor:"pointer",accentColor:"#1D4ED8"}}/>
                        <label htmlFor="gst-ded" style={{fontSize:10,fontWeight:700,color:"#1e40af",cursor:"pointer"}}>Deduct 20% from GST</label>
                      </div>
                    </div>
                  </div>
                  {f.cFreight&&(
                    <div style={{background:"#fff",borderRadius:6,padding:"7px 10px",border:"1px solid #BFDBFE",fontSize:10}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{color:"#64748B"}}>Base Freight</span>
                        <span style={{fontWeight:700,color:"#1B2A4A"}}>{pkr(parseFloat(f.cFreight)||0)}</span>
                      </div>
                      {(parseFloat(f.clientHalting)||0)>0&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{color:"#1D4ED8"}}>+ Client Halting</span>
                        <span style={{fontWeight:700,color:"#1D4ED8"}}>+{pkr(parseFloat(f.clientHalting)||0)}</span>
                      </div>}
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,paddingTop:3,borderTop:"1px solid #BFDBFE"}}>
                        <span style={{fontWeight:700,color:"#1B2A4A"}}>Sub Total</span>
                        <span style={{fontWeight:700}}>{pkr((parseFloat(f.cFreight)||0)+(parseFloat(f.clientHalting)||0))}</span>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{color:"#166534"}}>+ GST ({f.gstPct}%) on Sub Total</span>
                        <span style={{fontWeight:700,color:"#166534"}}>+{pkr(f.gstAmount||0)}</span>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,paddingTop:3,borderTop:"1px solid #BFDBFE"}}>
                        <span style={{color:"#1D4ED8",fontWeight:700}}>Total Invoice (incl. GST)</span>
                        <span style={{fontWeight:700,color:"#1D4ED8"}}>{pkr(f.totalInvoice||0)}</span>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{color:"#DC2626"}}>− Income Tax 6% (on Total Invoice)</span>
                        <span style={{fontWeight:700,color:"#DC2626"}}>−{pkr(f.incomeTax||0)}</span>
                      </div>
                      {f.gstDeduct20&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{color:"#DC2626"}}>− GST Deduction (20% of GST)</span>
                        <span style={{fontWeight:700,color:"#DC2626"}}>−{pkr(f.gstDeduction||0)}</span>
                      </div>}
                      <div style={{display:"flex",justifyContent:"space-between",borderTop:"1px solid #BFDBFE",paddingTop:4}}>
                        <span style={{fontWeight:800,color:"#166534"}}>✅ Net Receivable</span>
                        <span style={{fontWeight:800,fontSize:13,color:"#166534"}}>{pkr(f.invoiceTotal||0)}</span>
                      </div>
                      <div style={{fontSize:9,color:"#64748B",marginTop:4}}>GST figures affect invoice only — PGT profit is based on base freight</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Vendor Cost */}
          <div className="sec" style={{marginBottom:0,borderColor:"#FED7AA",background:"#FFFBF0"}}>
            <div className="sec-t" style={{color:"#B45309",marginBottom:8}}>🚛 Vendor / Broker Cost</div>
            <ModeBtn current={f.vFreightMode} onChange={v=>upd("vFreightMode",v)}/>
            {f.vFreightMode==="perTon" ? (
              <>
                <div className="fgp mb14"><label className="flab">V. Rate / Ton (Rs)</label><input className="fc" type="number" placeholder="11,700" value={f.vRate} onChange={e=>upd("vRate",e.target.value)}/></div>
                <div className="fgp mb10"><label className="flab">V. Freight (Rs) — auto</label><input className="fc" readOnly style={{background:"#FFF7ED",color:"#B45309"}} value={f.vFreight?pkr(parseFloat(f.vFreight)||0):""}/></div>
              </>
            ) : (
              <div className="fgp mb10"><label className="flab">V. Lump Sum Freight (Rs)</label><input className="fc" type="number" placeholder="320,000" value={f.vFreight} onChange={e=>upd("vFreight",e.target.value)}/></div>
            )}
            <div className="fg fg2 mb10">
              <div className="fgp">
                <label className="flab" style={{fontSize:10}}>Munshiyana / Bank Chg</label>
                <input className="fc" type="number" placeholder="0" value={f.munshiyana} onChange={e=>upd("munshiyana",e.target.value)}/>
                <div style={{fontSize:9,color:"#166534",marginTop:2}}>↑ Deducted from vendor, adds to PGT margin</div>
              </div>
              <div className="fgp">
                <label className="flab" style={{fontSize:10}}>Local / Shift Charges</label>
                <input className="fc" type="number" placeholder="0" value={f.localShift} onChange={e=>upd("localShift",e.target.value)}/>
              </div>
            </div>
          </div>
        </div>

        {/* Halting Charges — TWO separate fields: client amount vs vendor amount */}
        <div className="sec" style={{marginBottom:12,background:"#FFFBEB",borderColor:"#FDE68A"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
            <div className="sec-t" style={{color:"#B45309",marginBottom:0}}>⏱️ Halting Charges (Vehicle waited &gt;24h)</div>
            {(()=>{const ch=parseFloat(f.clientHalting)||0,vh=parseFloat(f.vendorHalting)||0,net=ch-vh;
              return net!==0&&<span style={{fontSize:10,background:net>0?"#DCFCE7":"#FEF2F2",color:net>0?"#166534":"#DC2626",padding:"3px 10px",borderRadius:20,fontWeight:700}}>
                {net>0?"PGT gains ":"PGT pays "}{pkr(Math.abs(net))} extra
              </span>;})()}
          </div>
          <div className="fg fg2">
            <div className="fgp">
              <label className="flab" style={{color:"#166534",fontWeight:700}}>↑ Client Halting (Rs)</label>
              <input className="fc" type="number" placeholder="0" value={f.clientHalting} onChange={e=>upd("clientHalting",e.target.value)}
                style={{borderColor:"#BBF7D0",background:"#F0FDF4"}}/>
              <div style={{fontSize:9,color:"#166534",marginTop:2}}>Amount charged TO client — added to client receivable &amp; invoice</div>
            </div>
            <div className="fgp">
              <label className="flab" style={{color:"#DC2626",fontWeight:700}}>↓ Vendor Halting (Rs)</label>
              <input className="fc" type="number" placeholder="0" value={f.vendorHalting} onChange={e=>upd("vendorHalting",e.target.value)}
                style={{borderColor:"#FECACA",background:"#FEF2F2"}}/>
              <div style={{fontSize:9,color:"#DC2626",marginTop:2}}>Amount paid TO vendor — added to vendor payable &amp; ledger</div>
            </div>
          </div>
          {(()=>{const ch=parseFloat(f.clientHalting)||0,vh=parseFloat(f.vendorHalting)||0;
            return (ch>0||vh>0)&&(
              <div style={{display:"flex",gap:12,marginTop:8,padding:"8px 11px",background:"#FFFBF5",borderRadius:7,border:"1px solid #FDE68A",fontSize:10}}>
                <span style={{color:"#166534",fontWeight:700}}>Client: +{pkr(ch)}</span>
                <span style={{color:"#94A3B8"}}>→</span>
                <span style={{color:"#DC2626",fontWeight:700}}>Vendor: −{pkr(vh)}</span>
                <span style={{color:"#94A3B8"}}>→</span>
                <span style={{fontWeight:700,color:ch-vh>=0?"#166534":"#DC2626"}}>
                  PGT net: {ch-vh>=0?"+":""}{pkr(ch-vh)}
                </span>
              </div>
            );})()}
        </div>

        {/* Bottom row: Profit + Status */}
        <div className="fg fg2">
          <div className="fgp">
            <label className="flab">Net Profit (PGT)</label>
            <input className="fc" readOnly
              style={{background:pv>=0?"#F0FDF4":"#FEF2F2",borderColor:pv>=0?"#86EFAC":"#FECACA",
                color:pv>=0?"#166534":"#DC2626",fontWeight:800,fontSize:15}}
              value={f.cFreight?pkr(pv):"Enter freight to calculate"}/>
            <div style={{fontSize:9,color:"#64748B",marginTop:2}}>= Client Freight + Client Halting + Client WSC − Vendor Freight + Munshiyana − Vendor Halting − Vendor WSC</div>
            {!!(parseFloat(f.cFreight)||0) && (
              <div style={{fontSize:10,marginTop:4,fontWeight:700,color:isLowMarginTrip({cFreight:parseFloat(f.cFreight)||0,profit:pv})?"#B45309":"#166534"}}>
                Margin {tripMarginPct({cFreight:parseFloat(f.cFreight)||0,profit:pv}).toFixed(1)}%
                {isLowMarginTrip({cFreight:parseFloat(f.cFreight)||0,profit:pv}) ? ` · ⚠ below ${MARGIN_WARN_PCT}% threshold` : " · healthy"}
              </div>
            )}
          </div>
          <div className="fgp">
            <label className="flab">Status</label>
            <select className="fc" value={f.status} onChange={e=>upd("status",e.target.value)}>{Object.keys(ST).map(s=><option key={s}>{s}</option>)}</select>
          </div>
        </div>
        {(()=>{
          const cFr=parseFloat(f.cFreight)||0, vFr=parseFloat(f.vFreight)||0;
          const draft={...f,cFreight:cFr,vFreight:vFr,profit:pv};
          const {warnings,blockers}=findTripAnomalies(draft,trips,isEdit?f.id:null);
          if(!warnings.length&&!blockers.length) return null;
          return (
            <div style={{marginTop:10,padding:"10px 12px",borderRadius:9,border:"1.5px solid #FDE68A",background:"#FFFBEB"}}>
              <div style={{fontSize:11,fontWeight:800,color:"#92400E",marginBottom:6}}>⚠ Save checks</div>
              {blockers.map((m,i)=><div key={"b"+i} style={{fontSize:11,color:"#DC2626",fontWeight:700,marginBottom:3}}>⛔ {m}</div>)}
              {warnings.map((m,i)=><div key={"w"+i} style={{fontSize:11,color:"#B45309",marginBottom:3}}>⚠ {m}</div>)}
            </div>
          );
        })()}
      </div>

      <div className="mft">
        <button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{
          if(!f.client||!f.vehicle||!f.broker){alert("Fill: Client, Vehicle, Broker");return;}
          const cFr  = parseFloat(f.cFreight)||0;
          const vFr  = parseFloat(f.vFreight)||0;
          const mu   = parseFloat(f.munshiyana)||0;
          const ls   = parseFloat(f.localShift)||0;
          const ch   = parseFloat(f.clientHalting)||0;
          const vh   = parseFloat(f.vendorHalting)||0;
          const wsc  = parseFloat(f.weightStationCharges)||0;
          const vwsc = parseFloat(f.vendorWeightStation)||0;
          const profit = computeTripProfit({ cFr, wsc, ch, vFr, mu, vh, vwsc });
          // If external-driver panel is open, take name/phone from it
          let drvId = f.driverId || null;
          let drvName = f.driverName || null;
          let drvPhone = f.driverPhone || null;
          if (addingDriver || (!drvId && customDriverName.trim())) {
            if (!customDriverName.trim() && !drvName) { alert("Enter driver name or pick staff"); return; }
            if (customDriverName.trim()) {
              drvId = null;
              drvName = customDriverName.trim();
              drvPhone = customDriverPhone.trim() || null;
            }
          }
          const payload = {...f, id:isEdit?f.id:uid(),
            cFreight:cFr, vFreight:vFr, munshiyana:mu, localShift:ls,
            clientHalting:ch, vendorHalting:vh,
            haltingCharges:ch,  // legacy field kept for backward compat
            weightStationCharges:wsc,
            vendorWeightStation:vwsc,
            province:f.province||"Punjab",
            driverId:drvId,
            driverName:drvName,
            driverPhone:drvPhone,
            isGSTInvoice:f.isGSTInvoice||false,
            gstPct:f.gstPct||"16",
            gstDeduct20:f.gstDeduct20||false,
            gstAmount:f.gstAmount||0,
            gstDeduction:f.gstDeduction||0,
            totalInvoice:f.totalInvoice||cFr,
            incomeTax:f.incomeTax||0,
            invoiceTotal:f.invoiceTotal||cFr,
            profit,
            weight: parseFloat(f.weight)||null,
            cRate:  parseFloat(f.cRate)||0,
            vRate:  parseFloat(f.vRate)||0,
          };
          const {warnings,blockers}=findTripAnomalies(payload,trips,isEdit?f.id:null);
          if(blockers.length){
            const ok=window.confirm(blockers.join("\n")+"\n\nSave anyway as a confirmed duplicate?");
            if(!ok) return;
            payload.confirmDuplicate=true;
          } else if(warnings.length){
            const ok=window.confirm(warnings.join("\n")+"\n\nContinue saving this trip?");
            if(!ok) return;
          }
          onSave(payload);
          onClose();
        }}>✓ {isEdit?"Update Trip":"Save Trip"}</button>
      </div>
    </div></div>
  );
};

// ─── PAYMENT MODAL ─────────────────────────────────────────
const PaymentModal = ({party,type,onClose,onSave,initPayment=null,customBanks:propBanks=[],setCustomBanks:setPropBanks=null}) => {
  const isEdit = !!initPayment;
  const [f,sf]=useState(initPayment ? {
    date:initPayment.date||today(), amount:String(initPayment.amount||""),
    bank:initPayment.bank||"Faysal Bank (FAF-Fays#5130)",
    ref:initPayment.ref||"", method:initPayment.method||"Online Transfer"
  } : {date:today(),amount:"",bank:"Faysal Bank (FAF-Fays#5130)",ref:"",method:"Online Transfer"});
  const [customBanks,setCustomBanks]=useState(()=>{
    try{ return JSON.parse(localStorage.getItem('pgt_custom_banks')||'[]'); }catch(e){ return []; }
  });
  // Persist custom banks to localStorage when they change
  const allBanks = [...new Set([...DEFAULT_BANKS, ...propBanks, ...customBanks])];
  const saveBankLocal=async(b)=>{
    const updated=[...customBanks.includes(b)?customBanks:[...customBanks,b]];
    setCustomBanks(updated);
    if(setPropBanks) setPropBanks(p=>[...new Set([...p,b])]);
    try{ localStorage.setItem('pgt_custom_banks',JSON.stringify(updated)); }catch(e){}
    try{ await API.createOption({category:'bank',value:b}); }catch(e){}
  };
  const amt=parseFloat(f.amount)||0;
  return (
    <div className="mov"><div className="mod mod-sm">
      <div className="mh"><span className="mt">{isEdit?"✏️ Edit Payment":(type==="client"?"💰 Record Receipt":"💳 Record Payment")}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div style={{background:"var(--bg)",borderRadius:9,padding:"11px 14px",marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:14,color:"var(--nv)"}}>{party.name}</div>
          <div style={{fontSize:12,color:"var(--mu)",marginTop:2}}>Balance: <strong style={{color:type==="client"?"var(--nv)":"var(--rd)"}}>{pkr(party.balance)}</strong></div>
        </div>
        <div className="fg" style={{gap:11}}>
          <div className="fg fg2">
            <div className="fgp"><label className="flab">Date</label><input className="fc" type="date" value={f.date} onChange={e=>sf(p=>({...p,date:e.target.value}))}/></div>
            <div className="fgp"><label className="flab">Amount (Rs) *</label><input className="fc" type="number" placeholder="500000" value={f.amount} onChange={e=>sf(p=>({...p,amount:e.target.value}))}/></div>
          </div>
          <div className="fgp"><label className="flab">Bank Account</label>
            <div style={{display:"flex",gap:5}}>
              <input className="fc" list="bank-opts-list" placeholder="Type or select bank…"
                style={{flex:1}} value={f.bank} onChange={e=>sf(p=>({...p,bank:e.target.value}))}/>
              {f.bank&&f.bank.trim()&&!allBanks.includes(f.bank.trim())&&(
                <button type="button" title="Save this bank to your list"
                  onClick={async()=>{
                    try{
                      await API.createOption({category:'bank',value:f.bank.trim()});
                      setCustomBanks(p=>[...p,f.bank.trim()]);
                      toast('Bank saved to list: '+f.bank.trim());
                    }catch(e){toast('Saved locally');}
                    saveBankLocal(f.bank.trim());
                  }}
                  style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:11,fontWeight:700,flexShrink:0,whiteSpace:"nowrap"}}>
                  + Save
                </button>
              )}
            </div>
            <datalist id="bank-opts-list">
              {allBanks.map(b=><option key={b} value={b}/>)}
            </datalist>
            <div style={{fontSize:9,color:"var(--mu)",marginTop:2}}>Type any bank name. Click "+ Save" to add it to your list permanently.</div>
          </div>
          <div className="fg fg2">
            <div className="fgp"><label className="flab">Method</label>
              <select className="fc" value={f.method} onChange={e=>sf(p=>({...p,method:e.target.value}))}>
                {["Online Transfer","Cash","Cheque","RTGS"].map(m=><option key={m}>{m}</option>)}
              </select>
            </div>
            <div className="fgp"><label className="flab">Reference / TRX ID</label><input className="fc" placeholder="Mez#4562" value={f.ref} onChange={e=>sf(p=>({...p,ref:e.target.value}))}/></div>
          </div>
        </div>
        {amt>0&&<div style={{marginTop:11,padding:"9px 13px",background:"#F0FDF4",border:"1px solid #BBF7D0",borderRadius:8,fontSize:13}}>
          New balance after payment: <strong style={{color:"var(--nv)"}}>{pkr(party.balance-amt)}</strong>
        </div>}
      </div>
      <div className="mft">
        <button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-g" onClick={()=>{if(!amt||amt<=0){alert("Enter valid amount");return;} onSave({...f,amount:amt,id:isEdit?initPayment.id:uid(),isEdited:isEdit,oldAmount:isEdit?initPayment.amount:undefined,editedAt:isEdit?new Date().toLocaleString():undefined});onClose();}}>✓ {isEdit?"Update":"Save"} Payment</button>
      </div>
    </div></div>
  );
};

// ─── LEDGER MODAL ──────────────────────────────────────────
const LedgerModal = ({party,entries,type,onClose,onPayment,canPay=true,onEditPayment,trips=[],toast}) => {
  const isC=type==="client";
  const bal=entries.length?entries[entries.length-1].balance:party.balance;
  const unpaidTrips = isC ? (trips||[]).filter(t => t.client===party.name && BILLED_STATUSES.includes(t.status) && t.status!=='Paid') : [];
  const wa = isC && bal>0 ? buildWhatsAppReminder(party, {
    balance: bal,
    unpaidTrips,
    companyName: CO.name,
    companyPhone: CO.phone,
  }) : null;
  return (
    <div className="mov"><div className="mod mod-lg">
      <div className="mh"><span className="mt">📒 Ledger — {party.name}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="lhdr" style={{background:isC?"linear-gradient(135deg,#1B2A4A,#243558)":"linear-gradient(135deg,#4C1D95,#6D28D9)"}}>
          <div>
            <div style={{fontSize:10,color:"#fff8",marginBottom:3}}>{isC?"CLIENT":"VENDOR"} ACCOUNT STATEMENT</div>
            <div className="lp" style={{color:"#fff"}}>{party.name}</div>
            <div style={{fontSize:11,color:"#fff8",marginTop:2}}>{party.phone||""}{party.bank?` | Bank: ${party.bank}`:""}</div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:10,color:"#fff8",marginBottom:3}}>{isC?"RECEIVABLE":"PAYABLE"} BALANCE</div>
            <div className="lb">{pkr(Math.abs(bal))}</div>
          </div>
        </div>
        {wa && (
          <div style={{marginBottom:12,padding:"10px 12px",borderRadius:9,border:"1.5px solid #BBF7D0",background:"#F0FDF4",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{flex:1,minWidth:180}}>
              <div style={{fontSize:12,fontWeight:800,color:"#166534"}}>WhatsApp payment reminder</div>
              <div style={{fontSize:10,color:"#64748B",marginTop:2}}>
                {wa.waNumber ? `Opens chat with ${party.phone}` : "Add a phone number on the client to enable WhatsApp"}
              </div>
            </div>
            {wa.url ? (
              <a href={wa.url} target="_blank" rel="noreferrer" className="btn b-g b-sm" style={{textDecoration:"none"}}
                onClick={()=>{
                  if(party?.id) API.logReminder(party.id, wa.message).catch(()=>{});
                  toast&&toast("WhatsApp reminder opened and logged");
                }}>💬 Send Reminder</a>
            ) : (
              <button className="btn b-o b-sm" disabled title="Phone required">💬 Send Reminder</button>
            )}
            <button className="btn b-o b-sm" onClick={()=>{
              navigator.clipboard?.writeText(wa.message).then(()=>toast&&toast("Reminder text copied")).catch(()=>alert(wa.message));
            }}>📋 Copy Text</button>
          </div>
        )}
        <div className="tw">
          <table>
            <thead><tr>
              <th>#</th><th>Date</th><th>Voucher</th><th>Description</th>
              <th style={{textAlign:"right"}}>Debit (Dr)</th>
              {!isC&&<th style={{textAlign:"right",color:"#B45309"}}>Munshiyana</th>}
              <th style={{textAlign:"right"}}>Credit (Cr)</th>
              <th style={{textAlign:"right"}}>Balance</th>
            </tr></thead>
            <tbody>
              {entries.map((e,i)=>(
                <tr key={e.id}>
                  <td className="c-mu" style={{fontSize:10}}>{i+1}</td><td className="c-mu">{e.date}</td>
                  <td style={{fontFamily:"monospace",fontSize:11,fontWeight:700,color:isC?"var(--nv)":"#6D28D9"}}>{e.vno}</td>
                  <td style={{maxWidth:220,whiteSpace:"normal"}}>
                    {e.desc}
                    {e.editedAt&&<div style={{fontSize:9,color:"#94A3B8",marginTop:2}}>✏️ Edited {e.editedAt} by {e.editedBy||'user'} (was {pkr(e.oldAmount||0)})</div>}
                  </td>
                  <td className="c-nv fw7" style={{textAlign:"right"}}>
                    {e.debit?pkr(e.debit):"—"}
                    {/* Vendor ledger: freight+halting breakdown */}
                    {!isC&&<div style={{fontSize:9,marginTop:1}}>
                      <span style={{color:"#64748B"}}>Freight: {pkr(e.vFreightOnly)}</span>
                      {e.vendorHalting>0&&<span style={{color:"#1D4ED8"}}> + Halting: {pkr(e.vendorHalting)}</span>}
                      {e.munshiyana>0&&<span style={{color:"#B45309"}}> − Munshiyana: {pkr(e.munshiyana)}</span>}
                    </div>}
                    {/* Client ledger: non-GST breakdown */}
                    {isC&&!e.isGST&&(e.halting>0||e.wsc>0)&&<div style={{fontSize:9,color:"#64748B",marginTop:1}}>
                      Freight: {pkr(e.freightOnly)}{e.wsc>0?` + Wt.Station: ${pkr(e.wsc)}`:''}{e.halting>0?` + Halting: ${pkr(e.halting)}`:''}
                    </div>}
                    {/* Client ledger: GST invoice full breakdown */}
                    {isC&&e.isGST&&e.invoiceTotal>0&&(
                      <div style={{fontSize:9,marginTop:3,background:"#EFF6FF",borderRadius:5,padding:"4px 7px",border:"1px solid #BFDBFE"}}>
                        <div style={{color:"#64748B",marginBottom:1}}>Sub Total: {pkr(e.baseAmt)}</div>
                        <div style={{color:"#166534",marginBottom:1}}>+ GST ({e.gstPct}%): +{pkr(e.gstAmount)}</div>
                        <div style={{color:"#1D4ED8",fontWeight:600,marginBottom:1}}>= Total Invoice: {pkr((e.baseAmt||0)+(e.gstAmount||0))}</div>
                        <div style={{color:"#DC2626",marginBottom:1}}>− Income Tax 6%: −{pkr(e.incomeTax)}</div>
                        {e.gstDeduction>0&&<div style={{color:"#DC2626",marginBottom:1}}>− GST Deduction 20%: −{pkr(e.gstDeduction)}</div>}
                        <div style={{color:"#1D4ED8",fontWeight:700,borderTop:"1px solid #BFDBFE",paddingTop:2}}>Net Receivable: {pkr(e.invoiceTotal)}</div>
                      </div>
                    )}
                  </td>
                  {!isC&&<td style={{textAlign:"right",fontSize:11,color:e.munshiyana?"#B45309":"var(--mu)"}}>{e.munshiyana?pkr(e.munshiyana):"—"}</td>}
                  <td className="c-gn fw7" style={{textAlign:"right"}}>
                    {e.credit?pkr(e.credit):"—"}
                    {e.credit>0&&canPay&&onEditPayment&&<button
                      onClick={()=>onEditPayment(e)}
                      title="Edit this payment"
                      style={{marginLeft:6,background:"var(--am)",border:"none",borderRadius:5,padding:"2px 7px",fontSize:10,cursor:"pointer",color:"#fff",fontWeight:700}}>✏️ Edit</button>}
                  </td>
                  <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:e.balance>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.balance)}</td>
                </tr>
              ))}
              {!entries.length&&<tr><td colSpan={isC?7:8} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No entries yet</td></tr>}
            </tbody>
          </table>
          {!isC&&<div style={{padding:"7px 11px",background:"#FFFBEB",borderTop:"1px solid #FDE68A",fontSize:10,color:"#92400E"}}>
            ⚠️ Munshiyana shown for reference only — does NOT reduce vendor payable amount
          </div>}
        </div>
      </div>
      <div className="mft">
        {canPay&&<button className="btn b-am b-sm" onClick={()=>{onClose();onPayment(party);}}>💳 Record Payment</button>}
        {wa?.url&&<a href={wa.url} target="_blank" rel="noreferrer" className="btn b-g b-sm" style={{textDecoration:"none"}}>💬 WhatsApp</a>}
        <button className="btn b-o b-sm" onClick={()=>{
          const hdrs = isC
            ? '<th>#</th><th>Date</th><th>Voucher</th><th>Description</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th>'
            : '<th>#</th><th>Date</th><th>Voucher</th><th>Description</th><th class="r">Freight</th><th class="r" style="color:#B45309">Munshiyana</th><th class="r">Credit</th><th class="r">Balance</th>';
          const rows = entries.map((e,i)=>isC
            ? `<tr><td>${i+1}</td><td>${e.date}</td><td>${e.vno}</td><td>${e.desc}</td><td class="r">${e.debit?pkr(e.debit):""}</td><td class="r gn">${e.credit?pkr(e.credit):""}</td><td class="r">${pkr(e.balance)}</td></tr>`
            : `<tr><td>${i+1}</td><td>${e.date}</td><td>${e.vno}</td><td>${e.desc}</td><td class="r rd">${e.debit?pkr(e.debit):""}</td><td class="r" style="color:#B45309">${e.munshiyana?pkr(e.munshiyana):"—"}</td><td class="r gn">${e.credit?pkr(e.credit):""}</td><td class="r">${pkr(e.balance)}</td></tr>`
          ).join("");
          const footer = isC ? "" : '<tr><td colspan="8" style="font-size:10px;color:#92400E;padding:8px;background:#FFFBEB">⚠️ Munshiyana is shown for reference only — does NOT reduce vendor payable amount</td></tr>';
          printHTML(`<table><thead><tr>${hdrs}</tr></thead><tbody>${rows}${footer}</tbody></table>`,`Ledger - ${party.name}`,'landscape');
        }}>🖨 Print PDF</button>
        <button className="btn b-p" onClick={onClose}>Close</button>
      </div>
    </div></div>
  );
};

// ─── FLEET MODAL ──────────────────────────────────────────
const FleetModal = ({init,onClose,onSave}) => {
  const isEdit=!!init?.id;
  const [f,sf]=useState(init||{reg:"",type:"40 Ft Container",owner:"Owner Driver",broker:"",status:"Available",ins:"",yr:2022,notes:""});
  return (
    <div className="mov"><div className="mod">
      <div className="mh"><span className="mt">{isEdit?"✏️ Edit Vehicle":"🚛 Add Vehicle"}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Registration # *</label><input className="fc" placeholder="JW-6444" value={f.reg} onChange={e=>sf(p=>({...p,reg:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Type</label>
            <select className="fc" value={f.type} onChange={e=>sf(p=>({...p,type:e.target.value}))}>{BASE_VTYPES.map(v=><option key={v}>{v}</option>)}</select>
          </div>
          <div className="fgp"><label className="flab">Year</label><input className="fc" type="number" min="2000" max="2030" value={f.yr} onChange={e=>sf(p=>({...p,yr:parseInt(e.target.value)||2022}))}/></div>
        </div>
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Owner Type</label>
            <select className="fc" value={f.owner} onChange={e=>sf(p=>({...p,owner:e.target.value}))}>
              {["Self","Owner Driver","Rental","Leased"].map(o=><option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="fgp"><label className="flab">Assigned Broker</label><input className="fc" placeholder="Shahi Cargo" value={f.broker} onChange={e=>sf(p=>({...p,broker:e.target.value}))}/></div>
        </div>
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Status</label>
            <select className="fc" value={f.status} onChange={e=>sf(p=>({...p,status:e.target.value}))}>{Object.keys(FST).map(s=><option key={s}>{s}</option>)}</select>
          </div>
          <div className="fgp"><label className="flab">Insurance Expiry</label><input className="fc" type="date" value={f.ins} onChange={e=>sf(p=>({...p,ins:e.target.value}))}/></div>
        </div>
        <div className="fgp"><label className="flab">Notes</label><textarea className="fc" rows={2} style={{resize:"vertical"}} value={f.notes} onChange={e=>sf(p=>({...p,notes:e.target.value}))}/></div>
      </div>
      <div className="mft">
        <button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.reg.trim()){alert("Enter registration");return;} onSave({...f,id:isEdit?f.id:uid()});onClose();}}>✓ {isEdit?"Update":"Add Vehicle"}</button>
      </div>
    </div></div>
  );
};

// ─── ADVANCED SVG CHART COMPONENTS ────────────────────────
const mkPath = (pts, W, H, minV, maxV) => {
  const x = (i) => (i/(pts.length-1))*W;
  const y = (v) => H - ((v-minV)/(maxV-minV||1))*(H-10) - 5;
  let d = `M ${x(0)} ${y(pts[0])}`;
  for(let i=1;i<pts.length;i++){
    const mx=(x(i-1)+x(i))/2;
    d+=` C ${mx} ${y(pts[i-1])}, ${mx} ${y(pts[i])}, ${x(i)} ${y(pts[i])}`;
  }
  return d;
};
const mkArea = (pts, W, H, minV, maxV) => mkPath(pts,W,H,minV,maxV)+` L ${(pts.length-1)/(pts.length-1)*W} ${H} L 0 ${H} Z`;

const MultiLineChart = ({data, lines, labels, h=200}) => {
  const W=700,H=h;
  const allV = lines.flatMap(l=>data.map(d=>d[l.key]));
  const minV=Math.min(...allV)*0.9, maxV=Math.max(...allV)*1.05;
  const yTicks=5;
  return (
    <div style={{position:"relative",padding:"0 0 20px 0"}}>
      <svg viewBox={`0 0 ${W} ${H+30}`} style={{width:"100%",height:"auto",overflow:"visible"}}>
        <defs>
          {lines.map(l=>(
            <linearGradient key={l.key+"g"} id={`grad-${l.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={l.color} stopOpacity="0.2"/>
              <stop offset="100%" stopColor={l.color} stopOpacity="0.01"/>
            </linearGradient>
          ))}
        </defs>
        {/* Grid lines */}
        {Array.from({length:yTicks}).map((_,i)=>{
          const v=minV+(maxV-minV)*(i/(yTicks-1));
          const yp=H-((v-minV)/(maxV-minV||1))*(H-10)-5;
          return <line key={i} x1={0} y1={yp} x2={W} y2={yp} stroke="#E2E8F0" strokeWidth="1"/>;
        })}
        {/* Area fills */}
        {lines.map(l=>(
          <path key={l.key+"a"} d={mkArea(data.map(d=>d[l.key]),W,H,minV,maxV)} fill={`url(#grad-${l.key})`}/>
        ))}
        {/* Lines */}
        {lines.map(l=>(
          <path key={l.key+"l"} d={mkPath(data.map(d=>d[l.key]),W,H,minV,maxV)} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinecap="round"/>
        ))}
        {/* Dots */}
        {lines.map(l=>data.map((d,i)=>{
          const xp=(i/(data.length-1))*W;
          const yp=H-((d[l.key]-minV)/(maxV-minV||1))*(H-10)-5;
          return <circle key={l.key+i} cx={xp} cy={yp} r={4} fill={l.color} stroke="#fff" strokeWidth="2"/>;
        }))}
        {/* X labels */}
        {labels.map((lb,i)=>{
          const xp=(i/(labels.length-1))*W;
          return <text key={i} x={xp} y={H+22} textAnchor="middle" fontSize="11" fill="#64748B">{lb}</text>;
        })}
        {/* Y axis value labels */}
        {Array.from({length:yTicks}).map((_,i)=>{
          const v=minV+(maxV-minV)*(i/(yTicks-1));
          const yp=H-((v-minV)/(maxV-minV||1))*(H-10)-5;
          return <text key={i} x={-6} y={yp+4} textAnchor="end" fontSize="9" fill="#94A3B8">{v>=1000000?(v/1000000).toFixed(1)+"M":v>=1000?(v/1000).toFixed(0)+"K":v}</text>;
        })}
      </svg>
    </div>
  );
};

const DonutChart = ({slices, size=130}) => {
  const total=slices.reduce((s,sl)=>s+sl.v,0)||1;
  let cum=0; const r=45, cx=50, cy=50, stroke=12;
  const arcs=slices.map(sl=>{
    const start=cum/total*360, sweep=sl.v/total*360;
    cum+=sl.v;
    const s2r=(d)=>d*Math.PI/180;
    const x1=cx+r*Math.sin(s2r(start)), y1=cy-r*Math.cos(s2r(start));
    const x2=cx+r*Math.sin(s2r(start+sweep)), y2=cy-r*Math.cos(s2r(start+sweep));
    const large=sweep>180?1:0;
    return {d:`M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`,color:sl.color,pct:((sl.v/total)*100).toFixed(1),label:sl.label};
  });
  return (
    <svg viewBox="0 0 100 100" style={{width:size,height:size}}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#F1F5F9" strokeWidth={stroke}/>
      {arcs.map((a,i)=><path key={i} d={a.d} fill="none" stroke={a.color} strokeWidth={stroke} strokeLinecap="round"/>)}
    </svg>
  );
};

const Sparkline = ({data, color="#1B2A4A", h=28}) => {
  if(!data||data.length<2) return null;
  const W=80, mn=Math.min(...data), mx=Math.max(...data)||1;
  const pts=data.map((v,i)=>`${(i/(data.length-1))*W},${h-((v-mn)/(mx-mn||1))*(h-4)-2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${h}`} style={{width:80,height:h}}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
};

// ─── PAGES ───────────────────────────────────────────────
const Dashboard = ({trips: recentTrips,clients,vendors,fleet,expenses=[],go,userRole="Super Admin"}) => {
  // App state holds only the newest 50 trips; the period filter needs every month.
  const [trips, setDashTrips] = useState(recentTrips);
  useEffect(() => {
    let live = true;
    API.fetchTrips({ all: '1' }).then(r => { if (live) setDashTrips(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const [overview, setOverview] = useState(null);
  const [agentAlerts, setAgentAlerts] = useState([]);
  useEffect(() => {
    let live = true;
    API.fetchAgentAlerts().then(r => { if (live) setAgentAlerts(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // ── Period filter (Month / Year / Date range) ──
  const [dMo,setDMo]   = useState('');  // YYYY-MM
  const [dYr,setDYr]   = useState('');  // YYYY
  const [dFrom,setDFrom]= useState(''); // YYYY-MM-DD
  const [dTo,setDTo]   = useState('');  // YYYY-MM-DD
  const dHasFilter = !!(dMo||dYr||dFrom||dTo);
  useEffect(() => {
    const params = {};
    if (dFrom) params.from = dFrom;
    if (dTo) params.to = dTo;
    if (dMo) params.month = dMo;
    if (dYr) params.year = dYr;
    API.fetchOverview(params).then(r => setOverview(r.data)).catch(() => setOverview(null));
  }, [dMo, dYr, dFrom, dTo]);
  const dPeriodLbl = dFrom&&dTo ? `${dFrom} → ${dTo}`
    : dMo ? (()=>{const[y,m]=dMo.split('-');return ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m]+' '+y;})()
    : dYr ? `Year ${dYr}` : 'All Time';
  // Filter trips based on selected period
  const fdTrips = trips.filter(t=>{
    if(dFrom && t.date < dFrom) return false;
    if(dTo   && t.date > dTo  ) return false;
    if(dMo   && t.date?.slice(0,7) !== dMo) return false;
    if(dYr   && t.date?.slice(0,4) !== dYr) return false;
    return true;
  });
  // Only count billed trips in revenue/cost (same as what's in receivable)
  const billedTrips=fdTrips.filter(t=>BILLED_STATUSES.includes(t.status));
  const rev=overview ? overview.revenue : billedTrips.reduce((s,t)=>s+(t.cFreight||0),0);
  const vPay=overview ? overview.vendorCost : billedTrips.reduce((s,t)=>s+(t.vFreight||0),0);
  const mu=billedTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
  const ls=billedTrips.reduce((s,t)=>s+(t.localShift||0),0);
  const prof=overview ? overview.netProfit : rev-vPay+mu-ls;
  // Live balances computed from trips
  const recv=overview ? overview.totalReceivables : clients.reduce((s,c)=>s+(c.balance||0),0);
  const pay=overview ? overview.totalPayables : vendors.reduce((s,v)=>s+(v.balance||0),0);
  const onTrip=fleet.filter(f=>f.status==="On Trip").length;
  const fStat=s=>fleet.filter(f=>f.status===s).length;

  // Latest 3 calendar months ending this month (e.g. Oct 2026 → Aug, Sep, Oct 2026)
  const MN_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmtAmt = (v) => {
    const n = Number(v)||0;
    if (Math.abs(n) >= 1e6) return (n/1e6).toFixed(1)+"M";
    if (Math.abs(n) >= 1e3) return (n/1e3).toFixed(0)+"K";
    return String(Math.round(n));
  };
  const nowRef = new Date();
  const monthData = overview?.months?.length >= 2 ? overview.months.slice(-3).map(row => {
    const [y, m] = row.key.split('-');
    return { m: MN_SHORT[(+m || 1) - 1], key: row.key, yr: +y, rev: row.rev, cost: row.cost, prof: row.prof, exp: row.exp };
  }) : [2,1,0].map(offset => {
    const d = new Date(nowRef.getFullYear(), nowRef.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const mt = trips.filter(t => (t.date||'').slice(0,7) === key);
    const mRev  = mt.reduce((s,t)=>s+(t.cFreight||0),0);
    const mCost = mt.reduce((s,t)=>s+(t.vFreight||0)+(t.vendorHalting||0)+(t.vendorWeightStation||0),0);
    const mProf = mt.reduce((s,t)=>s+(t.profit||0),0);
    const mExp  = (expenses||[])
      .filter(e => (e.date||'').slice(0,7) === key && e.type === 'out')
      .reduce((s,e)=>s+(e.amt||0),0);
    return { m: MN_SHORT[d.getMonth()], key, yr: d.getFullYear(), rev: mRev, cost: mCost, prof: mProf, exp: mExp };
  });
  const trendLbl = `${monthData[0].m} ${monthData[0].yr} — ${monthData[monthData.length-1].m} ${monthData[monthData.length-1].yr}`;

  const topC=overview?.topClients?.length
    ? overview.topClients.map(c => [c.name, c.revenue])
    : Object.entries(fdTrips.reduce((a,t)=>{a[t.client]=(a[t.client]||0)+t.cFreight;return a},{})).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const CLR=["#1B2A4A","#3B82F6","#16A34A","#8B5CF6","#F59E0B"];
  const mx2=Math.max(...monthData.map(d=>Math.max(d.prof,d.exp)),1)*1.1;

  // Mini sparkbars for KPI cards
  const Bars=({data,color})=>{
    const mx=Math.max(...data)||1;
    return <div style={{display:"flex",alignItems:"flex-end",gap:2,height:24}}>
      {data.map((v,i)=><div key={i} style={{flex:1,height:Math.max((v/mx)*100,8)+"%",background:i===data.length-1?color:"#E2E8F0",borderRadius:"2px 2px 0 0"}}/>)}
    </div>;
  };

  // SVG smooth line chart
  const W=540,H=140;
  const keys=["rev","cost","prof"],colors=["#3B82F6","#F59E0B","#22C55E"];
  const keyLbl={rev:"Rev",cost:"Cost",prof:"Profit"};
  const allV=keys.flatMap(k=>monthData.map(d=>d[k]));
  const mn=Math.min(...allV)*0.85,mxV=Math.max(...allV)*1.08||1;
  const cx=i=>(i/(monthData.length-1))*(W-40)+20;
  const cy=v=>H-((v-mn)/(mxV-mn||1))*(H-10)-5;
  const mkP=pts=>{let d="M "+cx(0)+" "+cy(pts[0]);for(let i=1;i<pts.length;i++){const m=(cx(i-1)+cx(i))/2;d+=" C "+m+" "+cy(pts[i-1])+", "+m+" "+cy(pts[i])+", "+cx(i)+" "+cy(pts[i]);}return d;};
  // End labels (latest month) — shift right + vertical deconflict so close values stay readable
  const lastI = monthData.length - 1;
  const lastX = cx(lastI);
  const endLabels = (() => {
    const last = monthData[lastI] || {};
    const rows = keys.map((k, i) => ({
      k, i, color: colors[i],
      text: `${keyLbl[k]} ${fmtAmt(last[k])}`,
      y: cy(last[k] || 0),
      rawY: cy(last[k] || 0),
    })).sort((a, b) => a.rawY - b.rawY);
    const minGap = 14;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].y - rows[i - 1].y < minGap) rows[i].y = rows[i - 1].y + minGap;
    }
    // Keep within chart vertical bounds
    const top = 10, bot = H - 4;
    if (rows.length && rows[0].y < top) {
      const shift = top - rows[0].y;
      rows.forEach(r => { r.y += shift; });
    }
    if (rows.length && rows[rows.length - 1].y > bot) {
      const shift = rows[rows.length - 1].y - bot;
      rows.forEach(r => { r.y -= shift; });
    }
    // Re-enforce gaps after clamp
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].y - rows[i - 1].y < minGap) rows[i].y = rows[i - 1].y + minGap;
    }
    return rows;
  })();

  // Ring donut
  const rSlices=[{v:fStat("On Trip"),c:"#F59E0B",l:"On Trip"},{v:fStat("Available"),c:"#22C55E",l:"Available"},{v:fStat("Maintenance"),c:"#EF4444",l:"Maintenance"},{v:0,c:"#CBD5E1",l:"Inactive"}];
  const rTotal=rSlices.reduce((s,x)=>s+x.v,0)||1;
  let cumR=-90;
  const rArcs=rSlices.map(sl=>{
    const sw=(sl.v/rTotal)*360,a1=cumR*Math.PI/180,a2=(cumR+sw)*Math.PI/180;
    const x1=55+44*Math.cos(a1),y1=55+44*Math.sin(a1),x2=55+44*Math.cos(a2),y2=55+44*Math.sin(a2);
    cumR+=sw;
    return {d:"M "+x1+" "+y1+" A 44 44 0 "+(sw>180?1:0)+" 1 "+x2+" "+y2,c:sl.c,v:sl.v,l:sl.l};
  });

  return (
    <div>
      <BriefingCard userRole={userRole} />
      {/* ── PERIOD FILTER BAR ── */}
      <div style={{background:"#fff",border:"1.5px solid var(--bd)",borderRadius:12,padding:"12px 16px",marginBottom:14,display:"flex",flexWrap:"wrap",gap:10,alignItems:"center"}}>
        <div style={{fontSize:11,fontWeight:700,color:"var(--nv)",letterSpacing:".5px",marginRight:4}}>📅 DASHBOARD PERIOD:</div>
        <select value={dMo} onChange={e=>{setDMo(e.target.value);setDYr('');setDFrom('');setDTo('');}}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:130}}>
          <option value="">All Months</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,7)).filter(Boolean))].sort().reverse().map(m=>{
            const [yr,mo]=m.split('-');
            const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];
            return <option key={m} value={m}>{mn} {yr}</option>;
          })}
        </select>
        <select value={dYr} onChange={e=>{setDYr(e.target.value);setDMo('');setDFrom('');setDTo('');}}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:100}}>
          <option value="">All Years</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        <input type="date" value={dFrom} onChange={e=>{setDFrom(e.target.value);setDMo('');setDYr('');}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",fontFamily:"inherit"}}/>
        <span style={{fontSize:11,color:"var(--mu)"}}>to</span>
        <input type="date" value={dTo} onChange={e=>{setDTo(e.target.value);setDMo('');setDYr('');}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",fontFamily:"inherit"}}/>
        {dHasFilter&&<button onClick={()=>{setDMo('');setDYr('');setDFrom('');setDTo('');}}
          style={{padding:"6px 14px",borderRadius:8,border:"1.5px solid var(--rd)",background:"#FEF2F2",color:"var(--rd)",fontSize:11,cursor:"pointer",fontWeight:700}}>✕ Clear</button>}
        {dHasFilter&&<div style={{marginLeft:"auto",background:"linear-gradient(135deg,#4F46E5,#06B6D4)",borderRadius:20,padding:"4px 14px",fontSize:11,fontWeight:700,color:"#fff"}}>
          Showing: {dPeriodLbl} · {fdTrips.length} trips
        </div>}
        {!dHasFilter&&<div style={{marginLeft:"auto",fontSize:11,color:"var(--mu)"}}>Showing all-time data · {trips.length} trips</div>}
      </div>

      {/* KPI CARDS */}
      <div className="kg" style={{marginBottom:16}}>
        {[
          {icon:"💰",label:"Total Receivable",value:pkr(recv),sub:clients.filter(c=>c.balance>0).length+" clients outstanding — click to view",bars:[4200,4800,5000,5173,Math.round(recv/1000)],color:"#2563EB",bg:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",border:"#BFDBFE",pg:"clients"},
          {icon:"🏦",label:"Total Payable",value:pkr(pay),sub:vendors.filter(v=>v.balance>0).length+" vendors pending — click to view",bars:[8200,9100,9800,10200,Math.round(pay/1000)],color:"#DC2626",bg:"linear-gradient(135deg,#FEF2F2,#FEE2E2)",border:"#FECACA",pg:"vendors"},
          {icon:"📈",label:dHasFilter?`Net Profit (${dPeriodLbl})`:"Net Profit",value:pkr(prof),sub:(rev?((prof/rev)*100).toFixed(1):0)+"% margin · "+fdTrips.length+" trips — click to view",bars:monthData.slice(1).map(d=>Math.round(d.prof/1000)),color:"#16A34A",bg:"linear-gradient(135deg,#F0FDF4,#DCFCE7)",border:"#BBF7D0",pg:"trips"},
          {icon:"🚛",label:"Fleet Active",value:onTrip+"/"+fleet.length,sub:fStat("Available")+" available · "+fStat("Maintenance")+" in repair — click to view",bars:[5,4,6,5,onTrip],color:"#D97706",bg:"linear-gradient(135deg,#FFFBEB,#FEF3C7)",border:"#FDE68A",pg:"fleet"},
        ].map((k,i)=>(
          <div key={i} onClick={()=>k.pg&&canAccess(userRole,k.pg)&&go(k.pg)} style={{background:k.bg,border:"1px solid "+k.border,borderRadius:13,padding:"14px 16px",cursor:(k.pg&&canAccess(userRole,k.pg))?"pointer":"default",transition:"transform .15s,box-shadow .15s"}}
            onMouseEnter={e=>{if(k.pg){e.currentTarget.style.transform="translateY(-2px)";e.currentTarget.style.boxShadow="0 6px 20px #0000001a";}}}
            onMouseLeave={e=>{e.currentTarget.style.transform="";e.currentTarget.style.boxShadow="";}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
              <div style={{width:34,height:34,borderRadius:9,background:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,boxShadow:"0 2px 6px #0000000f"}}>{k.icon}</div>
              <Bars data={k.bars} color={k.color}/>
            </div>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:19,fontWeight:900,color:"#1E293B"}}>{k.value}</div>
            <div style={{fontSize:10,fontWeight:700,color:"#64748B",textTransform:"uppercase",letterSpacing:".5px",marginTop:3}}>{k.label}</div>
            <div style={{fontSize:11,color:k.color,fontWeight:600,marginTop:3}}>{k.sub}{k.pg&&<span style={{marginLeft:6,opacity:.7}}>→</span>}</div>
          </div>
        ))}
      </div>

      {/* LINE CHART + TRIP STATUS */}
      <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:13,marginBottom:13}}>
        <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden"}}>
          <div style={{background:"linear-gradient(135deg,#1B2A4A,#243558)",padding:"13px 18px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:13}}>Revenue, Cost &amp; Profit Trend</div>
              <div style={{fontSize:10,color:"#ffffff60",marginTop:1}}>{trendLbl} · last 3 months</div>
            </div>
            <div style={{display:"flex",gap:12}}>
              {[["Revenue","#60A5FA"],["Cost","#FBBF24"],["Profit","#4ADE80"]].map(([l,c])=>(
                <div key={l} style={{display:"flex",alignItems:"center",gap:4}}>
                  <div style={{width:18,height:3,background:c,borderRadius:2}}/>
                  <span style={{fontSize:10,color:"#ffffff70",fontWeight:600}}>{l}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{padding:"14px 16px 6px"}}>
            <svg viewBox={"-30 -8 "+(W+110)+" "+(H+30)} style={{width:"100%",height:"auto",display:"block",overflow:"visible"}}>
              <defs>
                {keys.map((k,i)=>(
                  <linearGradient key={k} id={"dlg"+k} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colors[i]} stopOpacity="0.15"/>
                    <stop offset="100%" stopColor={colors[i]} stopOpacity="0"/>
                  </linearGradient>
                ))}
              </defs>
              {[0,.25,.5,.75,1].map((t,i)=>{
                const v=mn+(mxV-mn)*t,y=cy(v);
                return <g key={i}>
                  <line x1={20} y1={y} x2={W-20} y2={y} stroke="#E8ECF3" strokeWidth="1" strokeDasharray={i===0?"none":"4 3"}/>
                  <text x={14} y={y+4} textAnchor="end" fontSize="8" fill="#94A3B8">{v>=1e6?(v/1e6).toFixed(1)+"M":v>=1000?(v/1000).toFixed(0)+"K":v.toFixed(0)}</text>
                </g>;
              })}
              {keys.map((k,i)=>{
                const pts=monthData.map(d=>d[k]);
                const areaD=mkP(pts)+" L "+cx(monthData.length-1)+" "+H+" L "+cx(0)+" "+H+" Z";
                return <g key={k}>
                  <path d={areaD} fill={"url(#dlg"+k+")"}/>
                  <path d={mkP(pts)} fill="none" stroke={colors[i]} strokeWidth="2.5" strokeLinecap="round"/>
                  {monthData.map((d,j)=>(
                    <circle key={j} cx={cx(j)} cy={cy(d[k])} r={j===lastI?5:3} fill={colors[i]} stroke="#fff" strokeWidth="2"/>
                  ))}
                </g>;
              })}
              {/* Deconflicted end-of-series labels (avoids Oct overlap when Rev≈Cost) */}
              {endLabels.map(lb=>(
                <g key={"endlbl-"+lb.k}>
                  <line x1={lastX+6} y1={lb.rawY} x2={lastX+14} y2={lb.y} stroke={lb.color} strokeWidth="1" strokeOpacity="0.55"/>
                  <rect x={lastX+14} y={lb.y-8} width={Math.max(52, lb.text.length*5.2)} height={12} rx="3" fill="#fff" stroke={lb.color} strokeWidth="1" strokeOpacity="0.35"/>
                  <text x={lastX+18} y={lb.y+1.5} textAnchor="start" fontSize="8.5" fill={lb.color} fontWeight="800">{lb.text}</text>
                </g>
              ))}
              {monthData.map((d,i)=><text key={i} x={cx(i)} y={H+18} textAnchor="middle" fontSize="10" fill="#64748B" fontWeight="600">{d.m}</text>)}
            </svg>
          </div>
          <div style={{display:"grid",gridTemplateColumns:`repeat(${monthData.length},1fr)`,borderTop:"1px solid var(--bd)"}}>
            {monthData.map((d,i)=>(
              <div key={i} style={{textAlign:"center",padding:"8px 4px",borderRight:i<monthData.length-1?"1px solid var(--bd)":undefined,background:i===monthData.length-1?"#F8FAFC":"transparent"}}>
                <div style={{fontSize:10,color:"var(--mu)",fontWeight:700}}>{d.m} {String(d.yr).slice(2)}</div>
                <div style={{fontFamily:"'Sora',sans-serif",fontSize:11,fontWeight:800,color:"var(--nv)",marginTop:1}}>{fmtAmt(d.rev)}</div>
                <div style={{fontSize:10,color:"var(--gn)",fontWeight:700}}>{fmtAmt(d.prof)}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden"}}>
          <div style={{background:"linear-gradient(135deg,#7C3AED,#6D28D9)",padding:"13px 17px"}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:13}}>Trip Status</div>
            <div style={{fontSize:10,color:"#ffffff60",marginTop:1}}>{overview?.tripCount ?? trips.length} total trips</div>
          </div>
          <div style={{padding:"13px 16px"}}>
            {[["Booked","#3B82F6"],["In Transit","#F59E0B"],["Delivered","#22C55E"],["Invoiced","#8B5CF6"],["Paid","#10B981"]].map(([s,c])=>{
              const n = overview?.statusCounts ? (overview.statusCounts[s] || 0) : trips.filter(t=>t.status===s).length;
              const denom = overview?.tripCount ?? trips.length;
              const pct=denom?Math.round(n/denom*100):0;
              return (
                <div key={s} style={{marginBottom:10}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:3,alignItems:"center"}}>
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      <div style={{width:7,height:7,borderRadius:"50%",background:c}}/>
                      <span style={{fontSize:11,fontWeight:600,color:"var(--tx)"}}>{s}</span>
                    </div>
                    <div style={{display:"flex",gap:7,alignItems:"center"}}>
                      <span style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:800,color:"var(--nv)"}}>{n}</span>
                      <span style={{fontSize:10,color:"var(--mu)",width:26,textAlign:"right"}}>{pct}%</span>
                    </div>
                  </div>
                  <div style={{height:5,background:"#F1F5F9",borderRadius:3}}>
                    <div style={{height:"100%",width:pct+"%",background:c,borderRadius:3,opacity:.85}}/>
                  </div>
                </div>
              );
            })}
            <div style={{marginTop:11,padding:"9px 11px",background:"#F5F3FF",borderRadius:8,border:"1px solid #DDD6FE"}}>
              <div style={{fontSize:9,color:"#6D28D9",fontWeight:800,letterSpacing:".4px",textTransform:"uppercase"}}>Monthly Revenue</div>
              <div style={{fontFamily:"'Sora',sans-serif",fontSize:18,fontWeight:900,color:"#4C1D95",marginTop:2}}>{pkr(rev)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* FLEET + TOP CLIENTS + ALERTS */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:13,marginBottom:13}} className="resp-3col">
        <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden"}}>
          <div style={{padding:"12px 16px",borderBottom:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:"var(--nv)"}}>🚛 Fleet Status</div>
            {canAccess(userRole,"fleet")&&<button className="btn b-o b-xs" onClick={()=>go("fleet")}>View →</button>}
          </div>
          <div style={{padding:"13px 16px",display:"flex",alignItems:"center",gap:13}}>
            <svg viewBox="0 0 110 110" style={{width:100,height:100,flexShrink:0}}>
              <circle cx="55" cy="55" r="44" fill="none" stroke="#F0F4F9" strokeWidth="13"/>
              {rArcs.map((a,i)=><path key={i} d={a.d} fill="none" stroke={a.c} strokeWidth="13" strokeLinecap="butt"/>)}
              <text x="55" y="51" textAnchor="middle" fontSize="13" fontWeight="800" fill="#1B2A4A">{Math.round(fStat("On Trip")/fleet.length*100)||0}%</text>
              <text x="55" y="64" textAnchor="middle" fontSize="7" fill="#94A3B8">ON TRIP</text>
            </svg>
            <div style={{flex:1}}>
              {rSlices.map((sl,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
                  <div style={{width:7,height:7,borderRadius:"50%",background:sl.c,flexShrink:0}}/>
                  <span style={{flex:1,fontSize:11,color:"var(--tx)"}}>{sl.l}</span>
                  <span style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:800,color:"var(--nv)"}}>{sl.v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden"}}>
          <div style={{padding:"12px 16px",borderBottom:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:"var(--nv)"}}>🏆 Top Clients</div>
            {canAccess(userRole,"clients")&&<button className="btn b-o b-xs" onClick={()=>go("clients")}>View →</button>}
          </div>
          <div style={{padding:"13px 16px"}}>
            {topC.map(([c,v],i)=>{
              const pct=(v/topC[0][1])*100;
              return (
                <div key={i} style={{marginBottom:9}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:3,alignItems:"center"}}>
                    <div style={{display:"flex",alignItems:"center",gap:5}}>
                      <div style={{width:16,height:16,borderRadius:4,background:CLR[i],display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:9,fontWeight:800,flexShrink:0}}>{i+1}</div>
                      <span style={{fontSize:11,fontWeight:600,color:"var(--tx)"}}>{c.split(",")[0]}</span>
                    </div>
                    <span style={{fontFamily:"'Sora',sans-serif",fontSize:11,fontWeight:800,color:"var(--nv)"}}>{(v/1e6).toFixed(2)}M</span>
                  </div>
                  <div style={{height:5,background:"#F1F5F9",borderRadius:3}}>
                    <div style={{height:"100%",width:pct+"%",background:CLR[i],borderRadius:3,opacity:.8}}/>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden"}}>
          <div style={{padding:"12px 16px",borderBottom:"1px solid var(--bd)"}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:"var(--nv)"}}>⚡ Live Alerts</div>
          </div>
          <div style={{padding:"11px 13px",display:"flex",flexDirection:"column",gap:5}}>
            {[
              ...agentAlerts.map(a => ({ t: a.level === 'err' ? 'err' : 'warn', m: a.message, pg: a.page })),
              {t:"warn",m:(overview?.liveTrips ?? trips.filter(t=>t.status==="In Transit").length)+" trips In Transit",pg:"trips"},
              {t:(overview ? overview.lowMarginCount : lowMarginActiveTrips(fdTrips).length)?"err":"ok",m:(overview ? overview.lowMarginCount : lowMarginActiveTrips(fdTrips).length)?`${overview ? overview.lowMarginCount : lowMarginActiveTrips(fdTrips).length} low-margin trips (<${MARGIN_WARN_PCT}%) — review before invoice`:"No low-margin active trips",pg:"trips"},
              {t:"err",m:clients.filter(c=>c.balance>500000).length+" clients over Rs 500K",pg:"clients"},
              {t:"ok",m:(overview?.statusCounts ? (overview.statusCounts.Paid || 0) : trips.filter(t=>t.status==="Paid").length)+" trips fully Paid"},
              {t:"info",m:fleet.filter(f=>{const d=(new Date(f.ins)-new Date())/86400000;return d<60&&d>0;}).length+" vehicles insurance expiring",pg:"fleet"},
              {t:"warn",m:vendors.filter(v=>v.balance>500000).length+" brokers over Rs 500K",pg:"vendors"},
            ].map((a,i)=>{
              const cfg={warn:{bg:"#FFFBEB",bc:"#F59E0B",ic:"⚠️"},err:{bg:"#FEF2F2",bc:"#DC2626",ic:"🔴"},ok:{bg:"#F0FDF4",bc:"#22C55E",ic:"✅"},info:{bg:"#EFF6FF",bc:"#3B82F6",ic:"ℹ️"}};
              const s=cfg[a.t];
              return (
                <div key={i} onClick={()=>a.pg&&canAccess(userRole,a.pg)&&go(a.pg)} style={{padding:"6px 9px",background:s.bg,borderRadius:7,borderLeft:"3px solid "+s.bc,fontSize:11,cursor:(a.pg&&canAccess(userRole,a.pg))?"pointer":"default",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span>{s.ic} {a.m}</span>
                  {a.pg&&<span style={{color:s.bc,fontWeight:700}}>→</span>}
                </div>
              );
            })}
            <div style={{marginTop:5,padding:"9px 11px",background:"linear-gradient(135deg,#1B2A4A,#243558)",borderRadius:8}}>
              <div style={{fontSize:9,color:"#ffffff50",textTransform:"uppercase",letterSpacing:".5px",marginBottom:4}}>{dHasFilter?`${dPeriodLbl} Summary`:"Overall Summary"}</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                {[["Trips",""+fdTrips.length],["Revenue",(rev/1e6).toFixed(1)+"M"],["Profit",(prof/1e3).toFixed(0)+"K"],["Avg/Trip",fdTrips.length?pkr(Math.round(prof/fdTrips.length)):"—"]].map(([l,v])=>(
                  <div key={l} style={{textAlign:"center"}}>
                    <div style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:900,color:l==="Profit"?"#86EFAC":"#fff"}}>{v}</div>
                    <div style={{fontSize:9,color:"#ffffff50",textTransform:"uppercase"}}>{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK ACTIONS */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:9,marginBottom:13}} className="resp-5col">
        {[
          {em:"➕",l:"New Trip",c:"#1B2A4A",pg:"trips"},
          {em:"👥",l:"Clients",c:"#2563EB",pg:"clients"},
          {em:"🏠",l:"Vendors",c:"#7C3AED",pg:"vendors"},
          {em:"🚛",l:"Fleet",c:"#D97706",pg:"fleet"},
          {em:"📋",l:"Reports",c:"#0D9488",pg:"reports"},
        ].filter(q=>canAccess(userRole,q.pg)).map((q,i)=>(
          <div key={i} onClick={()=>go(q.pg)} style={{background:"#fff",border:"1.5px solid",borderColor:q.c+"33",borderRadius:10,padding:"10px 13px",cursor:"pointer",display:"flex",alignItems:"center",gap:9,transition:"all .2s"}}
            onMouseEnter={e=>{e.currentTarget.style.background=q.c;e.currentTarget.style.transform="translateY(-2px)";}}
            onMouseLeave={e=>{e.currentTarget.style.background="#fff";e.currentTarget.style.transform="none";}}>
            <div style={{width:30,height:30,borderRadius:8,background:q.c+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0}}>{q.em}</div>
            <div style={{fontWeight:700,fontSize:12,color:q.c}}>{q.l}</div>
          </div>
        ))}
      </div>

      {/* MONTHLY BAR CHART */}
      <div style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:13,overflow:"hidden",marginBottom:13}}>
        <div style={{background:"linear-gradient(135deg,#0f2744,#1B2A4A)",padding:"13px 18px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:13}}>Monthly Profit &amp; Expense Analysis</div>
            <div style={{fontSize:10,color:"#ffffff50",marginTop:1}}>{trendLbl} · last 3 months</div>
          </div>
          <div style={{display:"flex",gap:13}}>
            {[["Net Profit","#4ADE80"],["Office Exp.","#FCD34D"]].map(([l,c])=>(
              <div key={l} style={{display:"flex",alignItems:"center",gap:4}}>
                <div style={{width:9,height:9,borderRadius:2,background:c}}/>
                <span style={{fontSize:10,color:"#ffffff60",fontWeight:600}}>{l}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{padding:"18px 20px 10px"}}>
          <div style={{display:"flex",alignItems:"flex-end",gap:10,height:120}}>
            {monthData.map((d,i)=>{
              const isLast=i===monthData.length-1;
              return (
                <div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center"}}>
                  {isLast?<div style={{fontSize:9,fontWeight:800,color:"#16A34A",marginBottom:2}}>{fmtAmt(d.prof)}</div>:<div style={{height:14}}/>}
                  <div style={{display:"flex",alignItems:"flex-end",gap:3,width:"100%",justifyContent:"center"}}>
                    <div style={{width:"44%",height:Math.max((d.prof/mx2)*110,4)+"px",background:isLast?"linear-gradient(180deg,#4ADE80,#16A34A)":"#86EFAC66",borderRadius:"4px 4px 0 0"}} title={d.m+" Profit: "+pkr(d.prof)}/>
                    <div style={{width:"44%",height:Math.max((d.exp/mx2)*110,4)+"px",background:isLast?"linear-gradient(180deg,#FCD34D,#F59E0B)":"#FDE68A66",borderRadius:"4px 4px 0 0"}} title={d.m+" Exp: "+pkr(d.exp)}/>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{display:"flex",gap:10,marginTop:5}}>
            {monthData.map((d,i)=><div key={i} style={{flex:1,textAlign:"center",fontSize:11,color:i===monthData.length-1?"var(--nv)":"var(--mu)",fontWeight:i===monthData.length-1?800:500}}>{d.m}</div>)}
          </div>
        </div>
      </div>

      {/* RECENT TRIPS */}
      <div className="card">
        <div className="ch"><div className="ct">Recent Trips</div><button className="btn b-o b-sm" onClick={()=>go("trips")}>View All →</button></div>
        <div className="tw">
          <table>
            <thead><tr><th>Date</th><th>Vehicle</th><th>Client</th><th>Product</th><th>Route</th><th style={{textAlign:"right"}}>Freight</th><th style={{textAlign:"right"}}>Profit</th><th>Status</th></tr></thead>
            <tbody>
              {[...trips].sort((a,b)=>b.id-a.id).slice(0,6).map(t=>(
                <tr key={t.id}>
                  <td className="c-mu">{t.date}</td>
                  <td className="sf c-nv fw8" style={{letterSpacing:".5px"}}>{t.vehicle}</td>
                  <td>{t.client.split(",")[0]}</td><td>{t.product}</td>
                  <td className="c-mu" style={{maxWidth:140,overflow:"hidden",textOverflow:"ellipsis"}}>{t.route}</td>
                  <td className="c-nv fw7" style={{textAlign:"right"}}>{pkr(t.cFreight)}</td>
                  <td style={{textAlign:"right",fontWeight:700,color:t.profit>=0?"var(--gn)":"var(--rd)"}}>{pkr(t.profit)}</td>
                  <td><Bdg s={t.status} cfg={ST}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};


const TripsPage = ({trips,setTrips,clients,setClients,vendors,setVendors,fleet,staff=[],toast,customVtypes,setCVT,customProducts,setCPR,customDests,setCDST,addOnly=false}) => {
  const [q,sq]=useState(""); const [fCl,sCl]=useState(""); const [fSt,sSt]=useState(""); const [fMo,sFMo]=useState(""); const [fYr,sFYr]=useState(""); const [fFrom,sFFrom]=useState(""); const [fTo,sFTo]=useState("");
  const [fProv,sFProv]=useState("");
  const [modal,sm]=useState(null); const [edit,se]=useState(null); const [del,sd]=useState(null);
  const [showBin,setBin]=useState(false); const [binItems,sBin]=useState([]); const [binLoading,sBL]=useState(false);
  const loadBin=async()=>{sBL(true);try{const r=await API.fetchRecycleBin();sBin(r.data||[]);}catch(e){toast("Error: "+e.message);}finally{sBL(false);}};
  const [pageNo, setPageNo] = useState(0);
  const [remoteTrips, setRemoteTrips] = useState(null);
  const [tripTotal, setTripTotal] = useState(trips.length);
  const [reloadKey, setReloadKey] = useState(0);
  const pageSize = 40;
  const filterKey = [q, fCl, fSt, fMo, fYr, fFrom, fTo, fProv].join("\u0001");
  const prevFilter = useRef(filterKey);
  useEffect(() => {
    let cancel = false;
    const handle = setTimeout(async () => {
      if (prevFilter.current !== filterKey) {
        prevFilter.current = filterKey;
        if (pageNo !== 0) { setPageNo(0); return; }
      }
      try {
        const params = { limit: String(pageSize), offset: String(pageNo * pageSize) };
        if (q) params.q = q;
        if (fSt) params.status = fSt;
        if (fProv) params.province = fProv;
        if (fCl) params.client = fCl;
        if (fFrom) params.from = fFrom;
        if (fTo) params.to = fTo;
        if (fMo) { params.from = `${fMo}-01`; params.to = `${fMo}-31`; }
        else if (fYr) { params.from = `${fYr}-01-01`; params.to = `${fYr}-12-31`; }
        const r = await API.fetchTrips(params);
        if (cancel) return;
        setRemoteTrips(r.data || []);
        setTripTotal(r.total ?? (r.data || []).length);
      } catch {
        if (!cancel) setRemoteTrips(null);
      }
    }, 250);
    return () => { cancel = true; clearTimeout(handle); };
  }, [filterKey, pageNo, reloadKey, q, fSt, fProv, fCl, fFrom, fTo, fMo, fYr]);
  const localList=trips.filter(t=>{
    const txt=(t.vehicle+t.client+t.broker+t.product+(t.builty||"")).toLowerCase().includes(q.toLowerCase());
    const cl=!fCl||t.client===fCl;
    const st=!fSt||t.status===fSt;
    const mo=!fMo||t.date?.slice(0,7)===fMo;
    const yr=!fYr||t.date?.slice(0,4)===fYr;
    const from=!fFrom||t.date>=fFrom;
    const to=!fTo||t.date<=fTo;
    const prov=!fProv||t.province===fProv;
    return txt&&cl&&st&&mo&&yr&&from&&to&&prov;
  });
  const list = remoteTrips || localList;
  const totR=list.reduce((s,t)=>s+(t.cFreight||0),0), totP=list.reduce((s,t)=>s+(t.profit||0),0);

  const refreshParties = async () => {
    try {
      const parties = await API.fetchParties();
      setClients(parties.clients);
      setVendors(parties.vendors);
    } catch { /* keep the balances already on screen */ }
  };
  return (
    <div>
      <div className="fstrip" style={{flexWrap:"wrap",gap:7}}>
        <Srch v={q} oc={sq} ph="Vehicle, client, product, builty…"/>
        <select className="fsel" value={fCl} onChange={e=>sCl(e.target.value)}>
          <option value="">All Clients</option>{[...new Set(trips.map(t=>t.client))].map(c=><option key={c} value={c}>{c.split(",")[0]}</option>)}
        </select>
        <select className="fsel" value={fSt} onChange={e=>sSt(e.target.value)}>
          <option value="">All Status</option>{Object.keys(ST).map(s=><option key={s}>{s}</option>)}
        </select>
        <select className="fsel" value={fMo} onChange={e=>{sFMo(e.target.value);sFYr("");sFFrom("");sFTo("");}}>
          <option value="">All Months</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,7)).filter(Boolean))].sort().reverse().map(m=>{
            const [yr,mo]=m.split("-");
            const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];
            return <option key={m} value={m}>{mn} {yr}</option>;
          })}
        </select>
        <select className="fsel" value={fYr} onChange={e=>{sFYr(e.target.value);sFMo("");sFFrom("");sFTo("");}}>
          <option value="">All Years</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        <input type="date" value={fFrom} onChange={e=>{sFFrom(e.target.value);sFMo("");sFYr("");}}
          style={{padding:"5px 9px",borderRadius:7,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit"}}/>
        <span style={{fontSize:11,color:"var(--mu)"}}>—</span>
        <input type="date" value={fTo} onChange={e=>{sFTo(e.target.value);sFMo("");sFYr("");}}
          style={{padding:"5px 9px",borderRadius:7,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit"}}/>
        {(fCl||fSt||fMo||fYr||fFrom||fTo||fProv)&&<button className="btn b-o" style={{fontSize:11,padding:"4px 10px"}} onClick={()=>{sCl("");sSt("");sFMo("");sFYr("");sFFrom("");sFTo("");sFProv("");}}>✕ Clear</button>}
        <select value={fProv} onChange={e=>sFProv(e.target.value)}
          style={{padding:"5px 10px",borderRadius:7,border:"1.5px solid var(--bd)",fontSize:11,background:"var(--bg)",color:"var(--tx)",cursor:"pointer"}}>
          <option value="">All Provinces</option>
          {["Punjab","Karachi","Sindh","KPK","Balochistan","AJK","Other"].map(p=><option key={p} value={p}>{p}</option>)}
        </select>
        <button className="btn b-p" style={{marginLeft:"auto"}} onClick={()=>{se(null);sm("form");}}>➕ New Trip</button>
        {!addOnly&&<button className="btn b-o" style={{position:"relative"}} onClick={()=>{setBin(true);loadBin();}}>🗑 Recycle Bin{binItems.length>0&&<span style={{position:"absolute",top:-5,right:-5,background:"#DC2626",color:"#fff",borderRadius:"50%",width:16,height:16,fontSize:9,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800}}>{binItems.length}</span>}</button>}
        <button className="btn b-o" onClick={async()=>{
          const params = { all: '1' };
          if (q) params.q = q;
          if (fSt) params.status = fSt;
          if (fProv) params.province = fProv;
          if (fCl) params.client = fCl;
          if (fFrom) params.from = fFrom;
          if (fTo) params.to = fTo;
          const r = await API.fetchTrips(params).catch(()=>({ data: list }));
          const rows = r.data || list;
          downloadCSV([
            ["#","Date","Vehicle","Type","Client","Broker","Builty","BL#","Product","Route","Weight (T)","Co.Freight","V.Freight","Munshiyana","Local/Shift","Profit","Status"],
            ...rows.map(t=>[t.id,t.date,t.vehicle,t.vtype,t.client,t.broker,t.builty||"",t.bl||"",t.product,t.route,t.weight||"",t.cFreight,t.vFreight,t.munshiyana,t.localShift,t.profit,t.status])
          ],"PGT_LogBook_"+today()+".csv");
          toast("Log Book exported to CSV/Excel!");
        }}>⬇ Export</button>
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center",margin:"8px 0",fontSize:12,color:"var(--mu)"}}>
        <span>{tripTotal} trips · page {pageNo + 1} of {Math.max(1, Math.ceil(tripTotal / pageSize))}</span>
        <button className="btn b-o b-xs" disabled={pageNo===0} onClick={()=>setPageNo(p=>Math.max(0,p-1))}>Previous</button>
        <button className="btn b-o b-xs" disabled={(pageNo+1)*pageSize>=tripTotal} onClick={()=>setPageNo(p=>p+1)}>Next</button>
      </div>
      <div className="ss">
        {[["Trips",list.length,""],["Revenue",pkr(totR),"var(--nv)"],["Net Profit",pkr(totP),"var(--gn)"],["In Transit",list.filter(t=>t.status==="In Transit").length,"var(--am)"],["Paid",list.filter(t=>t.status==="Paid").length,"var(--gn)"]].map(([l,v,c],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:c||"var(--nv)"}}>{v}</div></div>
        ))}
      </div>
      <div className="card">
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Type</th><th>Client</th><th>Broker</th><th>Builty</th><th>Product</th><th>Route</th><th>Province</th><th style={{textAlign:"right"}}>Wt(T)</th><th style={{textAlign:"right"}}>Co.Freight</th><th style={{textAlign:"right"}}>V.Freight</th><th style={{textAlign:"right"}}>Munsh.</th><th style={{textAlign:"right"}}>Profit</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {!list.length&&<tr><td colSpan={17} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No trips found</td></tr>}
              {list.map(t=>(
                <tr key={t.id}>
                  <td className="c-mu" style={{fontSize:10}}>{t.id}</td><td className="c-mu">{t.date}</td>
                  <td className="sf c-nv fw8">{t.vehicle}</td>
                  <td><span style={{fontSize:10,background:"var(--bg)",padding:"2px 7px",borderRadius:5,color:"var(--mu)",fontWeight:700}}>{(t.vtype||"").split(" ")[0]}</span></td>
                  <td style={{maxWidth:110,overflow:"hidden",textOverflow:"ellipsis"}}>{t.client.split(",")[0]}</td>
                  <td className="c-mu" style={{maxWidth:90,overflow:"hidden",textOverflow:"ellipsis"}}>{(t.broker||"").split(" ").slice(0,2).join(" ")}</td>
                  <td style={{fontFamily:"monospace",fontSize:11}}>{t.builty||"—"}</td><td>{t.product}</td>
                  <td className="c-mu" style={{maxWidth:130,overflow:"hidden",textOverflow:"ellipsis"}}>{t.route}</td>
                  <td><span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:10,whiteSpace:"nowrap",
                    background:t.province==="Karachi"?"#FEF2F2":t.province==="Punjab"?"#EFF6FF":"#F3F4F6",
                    color:t.province==="Karachi"?"#DC2626":t.province==="Punjab"?"#1D4ED8":"#6B7280"}}>
                    {t.province||"Punjab"}</span></td>
                  <td style={{textAlign:"right"}}>{t.weight||"—"}</td>
                  <td style={{textAlign:"right"}}>
                    <div style={{fontWeight:800,color:"var(--nv)"}}>{pkr(t.cFreight)}</div>
                    <div style={{fontSize:9,color:"#64748B",marginTop:1}}>{t.freightMode==="perTon"?`⚖️ ${t.cRate?.toLocaleString()}/T`:"💰 Lump Sum"}</div>
                  </td>
                  <td style={{textAlign:"right"}}>
                    <div style={{color:"#64748B"}}>{pkr(t.vFreight)}</div>
                    {t.haltingCharges>0&&<div style={{fontSize:9,color:"#B45309",marginTop:1}}>⏱️ Halt: {pkr(t.haltingCharges)}</div>}
                  </td>
                  <td style={{textAlign:"right",color:"#64748B",fontSize:11}}>{pkr(t.munshiyana)}</td>
                  <td style={{textAlign:"right",fontWeight:800,color:t.profit>=0?"var(--gn)":"var(--rd)"}}>
                    <div>{pkr(t.profit)}</div>
                    {isLowMarginTrip(t)&&(
                      <div style={{fontSize:9,color:"#B45309",fontWeight:700,marginTop:1}} title={`Margin ${tripMarginPct(t).toFixed(1)}%`}>⚠ {tripMarginPct(t).toFixed(0)}%</div>
                    )}
                  </td>
                  <td>
                    <select value={t.status} onChange={async e=>{
                      const newStatus=e.target.value;
                      const wasActive=BILLED_STATUSES.includes(t.status);
                      const nowActive=BILLED_STATUSES.includes(newStatus);
                      try{
                        await API.updateTripStatus(t.id,newStatus);
                        setRemoteTrips(prev => prev ? prev.map(x=>x.id===t.id?{...x,status:newStatus}:x) : prev);
                        setTrips(prev => prev.map(x=>x.id===t.id?{...x,status:newStatus}:x));
                        await refreshParties();
                        // Show informative toast
                        if(!wasActive&&nowActive){
                          toast(`✅ ${t.vehicle}: Rs ${(t.cFreight||0).toLocaleString()} added to ${t.client.split(',')[0]} receivable · Rs ${(t.vFreight||0).toLocaleString()} added to ${(t.broker||'').split(' ').slice(0,2).join(' ')} payable`);
                        } else if(wasActive&&!nowActive){
                          toast(`↩️ ${t.vehicle}: Status reversed — balances adjusted`);
                        } else {
                          toast(`Status: ${t.vehicle} → ${newStatus}`);
                        }
                      }catch(err){toast("Error: "+err.message);}
                    }}
                      style={{border:"1px solid var(--bd)",borderRadius:7,padding:"3px 7px",fontSize:11,cursor:"pointer",background:"#fff",fontFamily:"inherit"}}>
                      {Object.keys(ST).map(s=><option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td><div style={{display:"flex",gap:4}}>
                    {!addOnly&&<button className="btn b-o b-xs" onClick={()=>{se(t);sm("form");}}>✏️</button>}
                    {!addOnly&&<button className="btn b-r b-xs" onClick={()=>sd(t.id)}>🗑</button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.length>0&&<div style={{padding:"9px 13px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"flex-end",gap:22,fontSize:13}}>
          <span>Revenue: <strong className="c-nv">{pkr(totR)}</strong></span>
          <span>Profit: <strong className="c-gn">{pkr(totP)}</strong></span>
        </div>}
      </div>
      {modal==="form"&&<TripModal init={edit} clients={clients} vendors={vendors} fleet={fleet} staff={staff} trips={trips} customVtypes={customVtypes} setCVT={setCVT} customProducts={customProducts} setCPR={setCPR} customDests={customDests} setCDST={setCDST} onClose={()=>{sm(null);se(null);}} onSave={async t=>{
        const saveOnce=async(payload)=>{
          if(edit) return API.updateTrip(payload.id,payload);
          return API.createTrip(payload);
        };
        try{
          let r;
          try {
            r = await saveOnce(t);
          } catch(e) {
            if(e.code==='POSSIBLE_DUPLICATE'){
              const ok=window.confirm((e.blockers||[e.message]).join('\n')+'\n\nServer blocked this as a possible duplicate. Save anyway?');
              if(!ok) throw e;
              r = await saveOnce({...t, confirmDuplicate:true});
            } else throw e;
          }
          let updatedTrips;
          if(edit){
            updatedTrips=trips.map(x=>x.id===t.id?(r.data||t):x);
            setTrips(updatedTrips);
            toast("Trip updated!");
          }else{
            const newTrip=r.data||t;
            updatedTrips=[...trips,newTrip];
            setTrips(updatedTrips);
            toast("Trip saved: "+t.vehicle);
          }
          if(r.warnings?.length) toast("⚠ "+r.warnings[0]);
          setReloadKey(k => k + 1);
          await refreshParties();
          if(BILLED_STATUSES.includes(t.status)){
            toast(`💰 Auto-posted: ${t.vehicle} → ${t.client.split(',')[0]} +${pkr(t.cFreight)} receivable, ${(t.broker||'').split(' ')[0]} +${pkr(t.vFreight)} payable`);
          }
        }catch(e){toast("Error: "+e.message);}
      }}/>}
      {del&&<ConfirmDel msg="Move this trip to Recycle Bin? You can restore it later." onYes={async()=>{try{await API.deleteTrip(del);setTrips(p=>p.filter(x=>x.id!==del));setRemoteTrips(p=>p?p.filter(x=>x.id!==del):p);setReloadKey(k=>k+1);await refreshParties();sd(null);toast("Trip moved to Recycle Bin ♻️");sBin(prev=>[...prev,{id:Date.now()}]);loadBin();}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
      {showBin&&(
        <div className="mov"><div className="mod mod-lg">
          <div className="mh" style={{background:"linear-gradient(135deg,#1e293b,#334155)"}}>
            <span className="mt" style={{color:"#fff"}}>♻️ Recycle Bin — Deleted Trips</span>
            <MX onClick={()=>setBin(false)}/>
          </div>
          <div className="mb">
            <div style={{padding:"8px 11px",background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:8,fontSize:12,color:"#B45309",marginBottom:14}}>
              ⚠️ Trips are kept here indefinitely. Restore to bring them back, or permanently delete to clear.
            </div>
            {binLoading&&<div style={{textAlign:"center",padding:30,color:"var(--mu)"}}>Loading…</div>}
            {!binLoading&&!binItems.length&&<div style={{textAlign:"center",padding:30,color:"var(--mu)"}}>✅ Recycle bin is empty — no deleted trips</div>}
            {!binLoading&&binItems.length>0&&(
              <div className="tw"><table>
                <thead><tr><th>#</th><th>Orig ID</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Product</th><th>Route</th><th style={{textAlign:"right"}}>Freight</th><th>Deleted</th><th>Actions</th></tr></thead>
                <tbody>
                  {binItems.map(item=>{
                    const s=JSON.parse(item.snapshot||"{}");
                    const delDate=new Date(item.deletedAt).toLocaleDateString("en-PK");
                    return(<tr key={item.id}>
                      <td style={{fontSize:10,color:"var(--mu)"}}>{item.id}</td>
                      <td style={{fontSize:10,fontFamily:"monospace",color:"var(--mu)"}}>#{s.id}</td>
                      <td>{s.date}</td>
                      <td className="sf c-nv fw8">{s.vehicle}</td>
                      <td>{(s.client||"").split(",")[0]}</td>
                      <td>{s.product}</td>
                      <td style={{fontSize:11,color:"var(--mu)",maxWidth:110,overflow:"hidden",textOverflow:"ellipsis"}}>{s.route}</td>
                      <td style={{textAlign:"right",fontWeight:700}}>{pkr(s.cFreight||0)}</td>
                      <td style={{fontSize:11,color:"var(--mu)"}}>{delDate}</td>
                      <td><div style={{display:"flex",gap:5}}>
                        <button className="btn b-p b-xs" title="Restore trip" onClick={async()=>{try{
                          const r=await API.restoreTrip(item.id);
                          setTrips(p=>[r.data,...p]);
                          setReloadKey(k=>k+1);
                          await refreshParties();
                          sBin(p=>p.filter(x=>x.id!==item.id));
                          toast("✅ Trip restored: "+s.vehicle);
                        }catch(e){toast("Restore failed: "+e.message);}}}>↩ Restore</button>
                        <button className="btn b-r b-xs" title="Permanently delete" onClick={async()=>{if(!confirm("Permanently delete this trip? Cannot be undone."))return;try{
                          await API.wipeDeletedTrip(item.id);
                          sBin(p=>p.filter(x=>x.id!==item.id));
                          toast("Permanently deleted");
                        }catch(e){toast("Error: "+e.message);}}}>✕ Wipe</button>
                      </div></td>
                    </tr>);
                  })}
                </tbody>
              </table></div>
            )}
          </div>
          <div className="mft"><button className="btn b-o" onClick={()=>setBin(false)}>Close</button></div>
        </div></div>
      )}
    </div>
  );
};

const FleetPage = ({fleet,setFleet,trips,toast,addOnly=false}) => {
  const [q,sq]=useState(""); const [fSt,sSt]=useState(""); const [view,sv]=useState("table"); const [fMo,sFMo]=useState(""); const [fYr,sFYr]=useState(""); const [fFrom,sFFrom]=useState(""); const [fTo,sFTo]=useState("");
  const [modal,sm]=useState(null); const [edit,se]=useState(null); const [del,sd]=useState(null);
  // Filter trips by selected period
  const fleetTripsInPeriod=(reg)=>trips.filter(t=>{if(t.vehicle!==reg)return false;if(fFrom&&t.date<fFrom)return false;if(fTo&&t.date>fTo)return false;if(fMo&&t.date?.slice(0,7)!==fMo)return false;if(fYr&&t.date?.slice(0,4)!==fYr)return false;return true;});
  const list=fleet.filter(v=>(v.reg+v.type+v.broker).toLowerCase().includes(q.toLowerCase())&&(!fSt||v.status===fSt));
  const stats={trip:fleet.filter(f=>f.status==="On Trip").length,avail:fleet.filter(f=>f.status==="Available").length,maint:fleet.filter(f=>f.status==="Maintenance").length};
  const insWarn=ins=>{if(!ins)return false;const d=(new Date(ins)-new Date())/86400000;return d<30&&d>0;};
  const [insAlerts, setInsAlerts] = useState([]);
  useEffect(() => { API.fetchInsuranceAlerts().then(r => setInsAlerts(r.data || [])).catch(() => {}); }, []);
  return (
    <div>
      {insAlerts.length > 0 && (
        <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:10,padding:"10px 12px",marginBottom:12,fontSize:12,color:"#92400E"}}>
          Insurance due within 60 days: {insAlerts.map(v => v.reg).join(', ')}
        </div>
      )}
      {/* Fleet filter bar */}
      <div style={{background:"var(--card)",borderRadius:12,padding:"12px 16px",marginBottom:14,border:"1px solid var(--bd)",display:"flex",flexWrap:"wrap",gap:10,alignItems:"center"}}>
        <Srch v={q} oc={sq} ph="Reg, type, broker…"/>
        {/* Status */}
        <select value={fSt} onChange={e=>sSt(e.target.value)}
          style={{padding:"7px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:120}}>
          <option value="">All Status</option>{Object.keys(FST).map(s=><option key={s}>{s}</option>)}
        </select>
        {/* Month */}
        <select value={fMo} onChange={e=>{sFMo(e.target.value);sFYr("");sFFrom?.("");sFTo?.("")}}
          style={{padding:"7px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:130}}>
          <option value="">All Months</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,7)).filter(Boolean))].sort().reverse().map(m=>{
            const [yr,mo]=m.split("-");
            const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];
            return <option key={m} value={m}>{mn} {yr}</option>;
          })}
        </select>
        {/* Year */}
        <select value={fYr} onChange={e=>{sFYr(e.target.value);sFMo("");}}
          style={{padding:"7px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:100}}>
          <option value="">All Years</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        {/* Date range */}
        <input type="date" value={fFrom||""} onChange={e=>{sFFrom(e.target.value);sFMo("");sFYr("");}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit"}}/>
        <span style={{fontSize:11,color:"var(--mu)"}}>to</span>
        <input type="date" value={fTo||""} onChange={e=>{sFTo(e.target.value);sFMo("");sFYr("");}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit"}}/>
        {(fMo||fYr||fSt||fFrom||fTo)&&<button onClick={()=>{sFMo("");sFYr("");sSt("");sFFrom("");sFTo("");}}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--rd)",background:"#FEF2F2",color:"var(--rd)",fontSize:11,cursor:"pointer",fontWeight:700}}>✕ Clear All</button>}
        <div style={{display:"flex",gap:8,marginLeft:"auto"}}>
          <button className="btn b-o b-sm" onClick={()=>sv(v=>v==="table"?"cards":"table")}>{view==="table"?"⊞ Cards":"≡ Table"}</button>
          {!addOnly&&<button className="btn b-p" onClick={()=>{se(null);sm("form");}}>🚛 Add Vehicle</button>}
        </div>
      </div>
      <div className="ss">
        {[["Total",fleet.length],["On Trip",stats.trip,"var(--am)"],["Available",stats.avail,"var(--gn)"],["Maintenance",stats.maint,"var(--rd)"],["Utilization",`${fleet.length?Math.round((stats.trip/fleet.length)*100):0}%`,"var(--nv)"]].map(([l,v,c],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:c||"var(--nv)"}}>{v}</div></div>
        ))}
      </div>
      {view==="table"?(
        <div className="card">
          <div className="tw">
            <table>
              <thead><tr><th>Reg #</th><th>Type</th><th>Year</th><th>Owner</th><th>Broker</th><th>Trips</th><th>Insurance Expiry</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {list.map(v=>{
                  const vTrips=fleetTripsInPeriod(v.reg), warn=insWarn(v.ins);
                  return (<tr key={v.id}>
                    <td className="sf c-nv fw8" style={{letterSpacing:"1px"}}>{v.reg}</td>
                    <td><span style={{fontSize:10,background:"var(--bg)",padding:"2px 8px",borderRadius:5,color:"var(--mu)",fontWeight:700}}>{v.type}</span></td>
                    <td className="c-mu">{v.yr}</td><td>{v.owner}</td><td className="c-mu">{v.broker||"—"}</td>
                    <td style={{textAlign:"center",fontWeight:700}}>{vTrips.length}{(fMo||fYr)&&<div style={{fontSize:9,color:"var(--mu)"}}>{fMo||fYr}</div>}</td>
                    <td style={{color:warn?"var(--rd)":"var(--mu)",fontWeight:warn?700:400}}>
                      {v.ins?<>{v.ins}{warn&&<span style={{fontSize:10,background:"#FEF2F2",color:"var(--rd)",borderRadius:4,padding:"1px 5px",marginLeft:5}}>⚠️ expiring</span>}</>:"—"}
                    </td>
                    <td><Bdg s={v.status} cfg={FST}/></td>
                    <td><div style={{display:"flex",gap:4}}>
                      {!addOnly&&<button className="btn b-o b-xs" onClick={()=>{se(v);sm("form");}}>✏️</button>}
                      {!addOnly&&<button className="btn b-r b-xs" onClick={()=>sd(v.id)}>🗑</button>}
                    </div></td>
                  </tr>);
                })}
                {!list.length&&<tr><td colSpan={9} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No vehicles found</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ):(
        <div className="fgrid">
          {list.map(v=>{
            const vT=trips.filter(t=>t.vehicle===v.reg);
            return (<div key={v.id} className="fcard" onClick={()=>{if(!addOnly){se(v);sm("form");}}}>  
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                <div><div className="sf fw8" style={{fontSize:17,color:"var(--nv)",letterSpacing:"1px"}}>{v.reg}</div>
                <div style={{fontSize:11,color:"var(--mu)",marginTop:1,textTransform:"uppercase",letterSpacing:".4px"}}>{v.type} · {v.yr}</div></div>
                <Bdg s={v.status} cfg={FST}/>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,padding:"10px 0",borderTop:"1px solid var(--bd)"}} className="resp-3col">
                {[["Trips",vT.length],["Revenue",pkr(vT.reduce((s,t)=>s+(t.cFreight||0),0))],["Profit",pkr(vT.reduce((s,t)=>s+(t.profit||0),0))]].map(([l,val],i)=>(
                  <div key={i} style={{textAlign:"center"}}>
                    <div className="sf fw8" style={{fontSize:12,color:"var(--nv)"}}>{val}</div>
                    <div style={{fontSize:10,color:"var(--mu)",textTransform:"uppercase"}}>{l}</div>
                  </div>
                ))}
              </div>
              <div style={{marginTop:8,fontSize:12,color:"var(--mu)"}}>Broker: {v.broker||"—"}</div>
              {v.ins&&<div style={{fontSize:11,color:insWarn(v.ins)?"var(--rd)":"var(--mu)",marginTop:3}}>🛡 {v.ins}</div>}
            </div>);
          })}
          <div className="fcard" style={{border:"2px dashed var(--bd)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:8,cursor:"pointer",minHeight:150}} onClick={()=>{se(null);sm("form");}}>
            <div style={{fontSize:32}}>+</div><div style={{fontSize:13,color:"var(--mu)",fontWeight:600}}>Add Vehicle</div>
          </div>
        </div>
      )}
      {modal==="form"&&<FleetModal init={edit} onClose={()=>{sm(null);se(null);}} onSave={async v=>{try{if(edit){const r=await API.updateVehicle(v.id,v);setFleet(p=>p.map(x=>x.id===v.id?(r.data||v):x));toast("Vehicle updated: "+v.reg);}else{const r=await API.createVehicle(v);setFleet(p=>[...p,r.data||v]);toast("Vehicle added: "+v.reg);}}catch(e){toast("Error: "+e.message);}}}/>}
      {del&&<ConfirmDel msg="Remove this vehicle from fleet?" onYes={async()=>{try{await API.deleteVehicle(del);setFleet(p=>p.filter(x=>x.id!==del));sd(null);toast("Vehicle removed");}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
    </div>
  );
};

const ClientsPage = ({clients,setClients,trips,toast,addOnly=false,customBanks=[],setCustomBanks=()=>{}}) => {
  const [q,sq]=useState(""); const [ledger,sL]=useState(null); const [payP,sP]=useState(null); const [editPay,sEP]=useState(null);
  const [editC,sEC]=useState(null); const [showForm,sf]=useState(false); const [del,sd]=useState(null);
  const [view,setView]=useState("list"); // list | heat
  const [statement, setStatement] = useState(null);
  const [heatTrips, setHeatTrips] = useState(null);
  useEffect(() => {
    if (view !== "heat") return;
    let live = true;
    API.fetchTrips({ all: "1" }).then(r => { if (live) setHeatTrips(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, [view]);
  const openLedger = async (party) => {
    sL(party);
    setStatement(null);
    try {
      const r = await API.fetchClientStatement(party.id);
      setStatement(r.data || []);
    } catch {
      setStatement(buildClientLedger(party, trips, party._payments || []));
    }
  };
  const list=clients.filter(c=>c.name.toLowerCase().includes(q.toLowerCase()));
  const total=clients.reduce((s,c)=>s+(Number(c.balance)||0),0);
  const heatRows=buildClientCreditHeat(clients, heatTrips || trips).filter(r=>!q||r.name.toLowerCase().includes(q.toLowerCase()));
  const bandStyle={
    clear:{bg:"#F8FAFC",fg:"#64748B",l:"Clear"},
    ok:{bg:"#F0FDF4",fg:"#166534",l:"On Time"},
    watch:{bg:"#FFFBEB",fg:"#B45309",l:"Watch"},
    late:{bg:"#FFF7ED",fg:"#C2410C",l:"Late"},
    critical:{bg:"#FEF2F2",fg:"#DC2626",l:"Critical"},
  };
  const handlePay=async(party,pd)=>{
    try {
      await API.createPayment({
        partyType:'client', clientId:party.id,
        date:pd.date, amount:pd.amount,
        bank:pd.bank||'', method:pd.method||'Online Transfer', ref:pd.ref||''
      });
      const parties = await API.fetchParties();
      setClients(parties.clients);
      toast(`✅ Rs ${pd.amount.toLocaleString()} received from ${party.name}`);
    } catch(e) {
      toast(`❌ Payment not saved: ${e.message}. Please try again.`);
    }
  };
  const getLedger=(party)=>buildClientLedger(party,trips,party._payments||[]);
  const ClientForm=({init,onClose,onSave})=>{
    const isE=!!init?.id;
    const[f,sf2]=useState(()=>({
      name:"",contact:"",phone:"",email:"",address:"",balance:0,ob:0,creditDays:30,
      isGSTClient:false,gstPct:"16",gstDeduct20:false,
      ...(init||{}),
      ntnCnic:init?.ntnCnic||"",
      buyerRegistrationType:init?.buyerRegistrationType||"",
      buyerProvince:init?.buyerProvince||"",
      serviceCodeId:init?.serviceCodeId||"",
    }));
    const[services,setServices]=useState([]);
    useEffect(()=>{ API.fetchFbrServices().then(r=>setServices(r.data||[])).catch(()=>{}); },[]);
    return(<div className="mov"><div className="mod">
      <div className="mh"><span className="mt">{isE?"✏️ Edit Client":"➕ Add Client"}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Company Name *</label><input className="fc" value={f.name} onChange={e=>sf2(p=>({...p,name:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Contact Person</label><input className="fc" value={f.contact} onChange={e=>sf2(p=>({...p,contact:e.target.value}))}/></div>
        </div>
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Phone</label><input className="fc" value={f.phone} onChange={e=>sf2(p=>({...p,phone:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Email</label><input className="fc" type="email" value={f.email||""} onChange={e=>sf2(p=>({...p,email:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">City / Address</label><input className="fc" value={f.address||""} onChange={e=>sf2(p=>({...p,address:e.target.value}))}/></div>
        </div>
        <div className="fg fg3">
          <div className="fgp"><label className="flab">Opening Balance</label><input className="fc" type="number" value={f.ob} onChange={e=>sf2(p=>({...p,ob:parseFloat(e.target.value)||0}))}/></div>
          <div className="fgp"><label className="flab">Current Balance</label><input className="fc" type="number" value={f.balance} onChange={e=>sf2(p=>({...p,balance:parseFloat(e.target.value)||0}))}/></div>
          <div className="fgp"><label className="flab">Credit Days</label><input className="fc" type="number" value={f.creditDays} onChange={e=>sf2(p=>({...p,creditDays:parseInt(e.target.value)||30}))}/></div>
        </div>
        {/* GST Settings — clearly separated card */}
        <div style={{marginTop:14,borderRadius:10,border:`2px solid ${f.isGSTClient?"#1D4ED8":"#E2E8F0"}`,overflow:"hidden",transition:"all .2s"}}>
          <div style={{background:f.isGSTClient?"#1B2A4A":"var(--bg)",padding:"10px 14px",display:"flex",alignItems:"center",gap:10,cursor:"pointer"}}
            onClick={()=>sf2(p=>({...p,isGSTClient:!p.isGSTClient}))}>
            <div style={{width:20,height:20,borderRadius:4,background:f.isGSTClient?"var(--am)":"#fff",border:`2px solid ${f.isGSTClient?"var(--am)":"#CBD5E1"}`,
              display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all .15s"}}>
              {f.isGSTClient&&<span style={{color:"#fff",fontSize:13,fontWeight:900,lineHeight:1}}>✓</span>}
            </div>
            <div style={{flex:1}}>
              <div style={{fontSize:12,fontWeight:800,color:f.isGSTClient?"#fff":"var(--nv)"}}>GST Client</div>
              <div style={{fontSize:10,color:f.isGSTClient?"#94A3B8":"var(--mu)"}}>
                {f.isGSTClient?"GST will be applied on all invoices for this client":"Click to enable GST invoicing for this client"}
              </div>
            </div>
            {f.isGSTClient&&<span style={{fontSize:11,background:"var(--am)",color:"#1B2A4A",padding:"3px 10px",borderRadius:20,fontWeight:800}}>
              GST {f.gstPct||"16"}%{f.gstDeduct20?" (−20%)":""}
            </span>}
          </div>
          {f.isGSTClient&&(
            <div style={{padding:"12px 14px",background:"#EFF6FF",borderTop:"1px solid #BFDBFE"}}>
              <div className="fg fg3">
                <div className="fgp">
                  <label className="flab">GST Rate *</label>
                  <select className="fc" value={f.gstPct||"16"} onChange={e=>sf2(p=>({...p,gstPct:e.target.value}))}
                    onClick={e=>e.stopPropagation()}>
                    <option value="15">15% — Standard</option>
                    <option value="16">16% — Enhanced</option>
                  </select>
                </div>
                <div className="fgp" style={{display:"flex",flexDirection:"column",justifyContent:"flex-end"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",background:"#fff",borderRadius:7,border:"1px solid #BFDBFE",cursor:"pointer"}}
                    onClick={e=>{e.stopPropagation();sf2(p=>({...p,gstDeduct20:!p.gstDeduct20}));}}>
                    <div style={{width:16,height:16,borderRadius:3,background:f.gstDeduct20?"#1D4ED8":"#fff",border:`2px solid ${f.gstDeduct20?"#1D4ED8":"#CBD5E1"}`,
                      display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                      {f.gstDeduct20&&<span style={{color:"#fff",fontSize:11,fontWeight:900}}>✓</span>}
                    </div>
                    <div>
                      <div style={{fontSize:11,fontWeight:700,color:"#1e40af"}}>Deduct 20% from GST</div>
                      <div style={{fontSize:9,color:"var(--mu)"}}>Reduces GST by 20% before adding</div>
                    </div>
                  </div>
                </div>
                <div className="fgp" style={{display:"flex",flexDirection:"column",justifyContent:"center"}}>
                  <div style={{background:"#fff",borderRadius:7,padding:"8px 10px",border:"1px solid #BFDBFE",fontSize:10}}>
                    <div style={{color:"var(--mu)",marginBottom:2}}>Example on Rs 100,000</div>
                    <div style={{color:"#166534"}}>+GST: +{pkr(Math.round(100000*(parseFloat(f.gstPct)||16)/100*(f.gstDeduct20?.8:1)))}</div>
                    <div style={{color:"#DC2626"}}>−Tax 6%: −{pkr(Math.round((100000+Math.round(100000*(parseFloat(f.gstPct)||16)/100*(f.gstDeduct20?.8:1)))*0.06))}</div>
                  </div>
                </div>
              </div>
              <div className="fg fg2" style={{marginTop:12}}>
                <div className="fgp">
                  <label className="flab">FBR registration</label>
                  <select className="fc" value={f.buyerRegistrationType||""} onChange={e=>sf2(p=>({...p,buyerRegistrationType:e.target.value}))}>
                    <option value="">Not set</option>
                    <option value="Registered">Registered</option>
                    <option value="Unregistered">Unregistered</option>
                  </select>
                </div>
                <div className="fgp">
                  <label className="flab">Buyer NTN / CNIC</label>
                  <input className="fc" value={f.ntnCnic||""} placeholder="7, 9, or 13 digits" onChange={e=>sf2(p=>({...p,ntnCnic:e.target.value}))}/>
                </div>
                <div className="fgp">
                  <label className="flab">Buyer province</label>
                  <select className="fc" value={f.buyerProvince||""} onChange={e=>sf2(p=>({...p,buyerProvince:e.target.value}))}>
                    <option value="">Select province…</option>
                    {PROVINCES.map(p=><option key={p}>{p}</option>)}
                  </select>
                </div>
                <div className="fgp">
                  <label className="flab">Service / HS code</label>
                  <select className="fc" value={String(f.serviceCodeId||"")} onChange={e=>sf2(p=>({...p,serviceCodeId:e.target.value}))}>
                    <option value="">Default service</option>
                    {services.map(s=><option key={s.id} value={s.id}>{s.name} · {s.hsCode}</option>)}
                  </select>
                </div>
              </div>
              <div style={{fontSize:10,color:"#1e40af",marginTop:8}}>Province is the FBR province, not the trip city. Karachi is Sindh. NTN is required for a registered buyer.</div>
            </div>
          )}
        </div>
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){alert("Name required");return;} onSave({...f,ob:f.ob||0,id:isE?f.id:uid()});onClose();}}>✓ Save</button></div>
    </div></div>);
  };
  return (
    <div>
      <div className="fstrip">
        <Srch v={q} oc={sq} ph="Search client name…"/>
        <div style={{display:"flex",gap:4,background:"var(--bg)",borderRadius:8,padding:3,border:"1px solid var(--bd)"}}>
          {[["list","📋 List"],["heat","🔥 Credit Heat"]].map(([k,l])=>(
            <button key={k} type="button" onClick={()=>setView(k)}
              style={{padding:"5px 12px",borderRadius:6,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"inherit",
                background:view===k?"#1B2A4A":"transparent",color:view===k?"#fff":"var(--mu)"}}>{l}</button>
          ))}
        </div>
        <button className="btn b-p" style={{marginLeft:"auto"}} onClick={()=>{sEC(null);sf(true);}}>➕ Add Client</button>
        <button className="btn b-o" onClick={()=>{
          printHTML(`<div class="hdr"><div><div style="font-size:10px;opacity:.75">PARTIES BALANCE REPORT</div><div style="font-size:18px;font-weight:900">${CO.name}</div><div style="font-size:11px;opacity:.75">${CO.address} · NTN: ${CO.ntn}</div></div><div class="bal"><div style="font-size:11px;opacity:.75">TOTAL RECEIVABLE</div><div class="bv">${pkr(total)}</div></div></div>
          <table><thead><tr><th>#</th><th>Client Name</th><th>Contact</th><th>Phone</th><th>Credit Days</th><th class="r">Opening Bal.</th><th class="r">Outstanding Balance</th></tr></thead><tbody>
          ${list.map((c,i)=>`<tr><td>${i+1}</td><td><strong>${c.name}</strong></td><td>${c.contact}</td><td>${c.phone||""}</td><td>${c.creditDays}</td><td class="r">${pkr(c.ob)}</td><td class="r"><strong>${pkr(c.balance)}</strong></td></tr>`).join("")}
          <tr class="tot"><td colspan="6" class="r">TOTAL RECEIVABLE</td><td class="r" style="color:#F59E0B">${pkr(total)}</td></tr></tbody></table>`,
          "Parties Balance Report",'landscape');
          toast("Report opened for printing!");
        }}>🖨 Print Report</button>
        <button className="btn b-o" onClick={()=>{
          downloadCSV([["Sr#","Client Name","Contact","Phone","Credit Days","Opening Balance","Outstanding Balance"],...list.map((c,i)=>[i+1,c.name,c.contact,c.phone||"",c.creditDays,c.ob,c.balance])],"PGT_Parties_Balance.csv");
          toast("Parties report exported!");
        }}>⬇ Export CSV</button>
      </div>
      <div className="ss">
        {[["Clients",clients.length],["With Balance",clients.filter(c=>c.balance>0).length],["Total Receivable",pkr(total)],
          ["Critical",heatRows.filter(r=>r.band==="critical").length],
          ["Late / Watch",heatRows.filter(r=>r.band==="late"||r.band==="watch").length],
        ].map(([l,v],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:i===2?"var(--nv)":i>=3?"#DC2626":undefined}}>{v}</div></div>
        ))}
      </div>
      {view==="heat" ? (
        <div className="card">
          <div className="ch" style={{background:"linear-gradient(135deg,#7C2D12,#B45309)",borderRadius:"13px 13px 0 0"}}>
            <div>
              <div className="ct sf" style={{color:"#fff",fontSize:14}}>CLIENT CREDIT HEAT MAP</div>
              <div style={{fontSize:11,color:"#fff8"}}>Balance × aging vs credit days — click a row to open ledger</div>
            </div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {Object.entries(bandStyle).map(([k,s])=>(
                <span key={k} style={{fontSize:10,fontWeight:700,padding:"3px 8px",borderRadius:20,background:s.bg,color:s.fg}}>{s.l}</span>
              ))}
            </div>
          </div>
          <div className="tw">
            <table>
              <thead><tr><th>#</th><th>Client</th><th>Band</th><th style={{textAlign:"right"}}>Outstanding</th><th style={{textAlign:"right"}}>Days Out</th><th style={{textAlign:"right"}}>Overdue</th><th style={{textAlign:"right"}}>Credit Days</th><th style={{textAlign:"right"}}>Trips</th><th>Heat</th><th>Actions</th></tr></thead>
              <tbody>
                {!heatRows.length&&<tr><td colSpan={10} style={{textAlign:"center",padding:28,color:"var(--mu)"}}>No clients</td></tr>}
                {heatRows.map((r,i)=>{
                  const bs=bandStyle[r.band]||bandStyle.ok;
                  const client=clients.find(c=>c.id===r.id);
                  return (
                    <tr key={r.id} style={{background:bs.bg,cursor:"pointer"}} onClick={()=>client&&openLedger(client)}>
                      <td className="c-mu">{i+1}</td>
                      <td className="c-nv fw7">{r.name}</td>
                      <td><span style={{fontSize:10,fontWeight:800,padding:"2px 8px",borderRadius:10,background:"#fff",color:bs.fg,border:`1px solid ${bs.fg}33`}}>{bs.l}</span></td>
                      <td style={{textAlign:"right",fontWeight:800,color:r.balance>0?"var(--nv)":"var(--mu)"}}>{r.balance?pkr(r.balance):"—"}</td>
                      <td style={{textAlign:"right"}}>{r.balance>0?r.daysOut:"—"}</td>
                      <td style={{textAlign:"right",fontWeight:700,color:r.overdueBy>0?"#DC2626":"var(--mu)"}}>{r.balance>0?r.overdueBy:"—"}</td>
                      <td style={{textAlign:"right"}}>{r.creditDays}</td>
                      <td style={{textAlign:"right"}}>{r.tripVol}</td>
                      <td style={{minWidth:90}}>
                        <div style={{height:8,background:"#E2E8F0",borderRadius:4,overflow:"hidden"}}>
                          <div style={{height:"100%",width:Math.max(4,r.heatScore)+"%",background:r.band==="critical"?"#DC2626":r.band==="late"?"#EA580C":r.band==="watch"?"#F59E0B":"#22C55E",borderRadius:4}}/>
                        </div>
                      </td>
                      <td onClick={e=>e.stopPropagation()}>
                        <div style={{display:"flex",gap:4}}>
                          <button className="btn b-o b-xs" onClick={()=>client&&openLedger(client)}>📒</button>
                          {r.balance>0&&(()=>{
                            const wa=buildWhatsAppReminder(client||r,{balance:r.balance,companyName:CO.name,companyPhone:CO.phone,
                              unpaidTrips:(heatTrips||trips).filter(t=>t.client===r.name&&BILLED_STATUSES.includes(t.status)&&t.status!=='Paid')});
                            return wa.url?<a href={wa.url} target="_blank" rel="noreferrer" className="btn b-g b-xs" style={{textDecoration:"none"}} onClick={()=>{ if(client?.id) API.logReminder(client.id, wa.message).catch(()=>{}); toast("WhatsApp reminder opened and logged"); }}>💬</a>:null;
                          })()}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <div className="card">
        <div className="ch" style={{background:"var(--nv)",borderRadius:"13px 13px 0 0"}}>
          <div><div className="ct sf" style={{color:"#fff",fontSize:14}}>PARTIES BALANCE REPORT</div><div style={{fontSize:11,color:"#fff8"}}>{CO.name} · NTN: {CO.ntn}</div></div>
          <div style={{textAlign:"right"}}><div style={{fontSize:10,color:"#fff8"}}>TOTAL RECEIVABLE</div><div className="sf fw8" style={{fontSize:20,color:"var(--am2)"}}>{pkr(total)}</div></div>
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Client Name</th><th>Contact</th><th>Phone</th><th style={{textAlign:"right"}}>Trips</th><th style={{textAlign:"right"}}>Opening Bal.</th><th style={{textAlign:"right"}}>Outstanding</th><th>Actions</th></tr></thead>
            <tbody>
              {list.map((c,i)=>(
                <tr key={c.id}>
                  <td className="c-mu">{i+1}</td><td className="c-nv fw7">{c.name}</td><td>{c.contact}</td>
                  <td style={{fontFamily:"monospace",fontSize:11,color:"var(--mu)"}}>{c.phone||"—"}</td>
                  <td style={{textAlign:"right",fontWeight:700}}>{c.tripCount ?? "—"}</td>
                  <td style={{textAlign:"right",color:"var(--mu)"}}>{pkr(c.ob)}</td>
                  <td style={{textAlign:"right"}}><span className="sf fw8" style={{fontSize:15,color:(Number(c.balance)||0)>0?"var(--nv)":(Number(c.balance)||0)<0?"var(--rd)":"var(--mu)"}}>{(Number(c.balance)||0)===0?"—":pkr(c.balance)}</span></td>
                  <td><div style={{display:"flex",gap:4,alignItems:"center"}}>
                    {c.isGSTClient&&<span style={{fontSize:9,background:"#1D4ED8",color:"#fff",padding:"2px 6px",borderRadius:10,fontWeight:700,flexShrink:0}}>GST {c.gstPct||16}%</span>}
                    <button className="btn b-o b-xs" onClick={()=>openLedger(c)}>📒 Ledger</button>
                    {!addOnly&&<button className="btn b-am b-xs" onClick={()=>sP(c)}>💳 Pay</button>}
                    {!addOnly&&<button className="btn b-o b-xs" onClick={()=>{sEC(c);sf(true);}}>✏️</button>}
                    {!addOnly&&<button className="btn b-r b-xs" onClick={()=>sd(c.id)}>🗑</button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{padding:"9px 13px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"flex-end"}}>
          <span className="sf fw8 c-nv">Total: {pkr(total)}</span>
        </div>
      </div>
      )}
      {ledger&&<LedgerModal party={ledger} entries={statement ?? getLedger(ledger)} type="client" trips={trips} toast={toast} onClose={()=>{sL(null);setStatement(null);}} onPayment={p=>{sL(null);sP(p);}} canPay={!addOnly} onEditPayment={!addOnly?ep=>{const pid=ep.id.replace("p-","");const pm=(ledger?._payments||[]).find(p=>String(p.id)===pid)||{...ep,amount:ep.credit,id:pid};sL(null);sEP({...pm,_forParty:ledger});}:null}/>}
      {payP&&<PaymentModal party={payP} type="client" onClose={()=>sP(null)} onSave={pd=>handlePay(payP,pd)} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
      {editPay&&<PaymentModal
        party={editPay._forParty||editPay}
        type="client"
        initPayment={editPay}
        customBanks={customBanks}
        setCustomBanks={setCustomBanks}
        onClose={()=>{ sEP(null); if(editPay._forParty) sL(editPay._forParty); }}
        onSave={async pd=>{
          try {
            await API.updatePayment(pd.id,{date:pd.date,amount:pd.amount,bank:pd.bank,method:pd.method,ref:pd.ref});
            const parties = await API.fetchParties();
            setClients(parties.clients);
            const freshClient = parties.clients.find(c => c.id === editPay._forParty?.id) || null;
            sEP(null);
            if(freshClient) setTimeout(()=>sL(freshClient),50);
            toast('✅ Payment updated');
          } catch(e) { toast('Payment not saved: '+e.message); }
        }}/>}
      {showForm&&<ClientForm init={editC} onClose={()=>{sf(false);sEC(null);}} onSave={async c=>{try{if(editC){const r=await API.updateClient(c.id,c);setClients(p=>p.map(x=>x.id===c.id?(r.data||c):x));toast("Client updated");}else{const r=await API.createClient(c);setClients(p=>[...p,r.data||c]);toast("Client added: "+c.name);}}catch(e){toast("Error: "+e.message);}}}/>}
      {del&&<ConfirmDel msg="Delete this client?" onYes={async()=>{try{await API.deleteClient(del);setClients(p=>p.filter(x=>x.id!==del));sd(null);toast("Client deleted");}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
    </div>
  );
};

const VendorsPage = ({vendors,setVendors,trips,toast,addOnly=false,customBanks=[],setCustomBanks=()=>{}}) => {
  const [q,sq]=useState(""); const [fTy,sTy]=useState(""); const [ledger,sL]=useState(null);
  const [payP,sP]=useState(null); const [editPay,sEP]=useState(null); const [editV,sEV]=useState(null); const [showForm,sf]=useState(false); const [del,sd]=useState(null);
  const [statement, setStatement] = useState(null);
  const list=vendors.filter(v=>(v.name+(v.type||"")).toLowerCase().includes(q.toLowerCase())&&(!fTy||v.type===fTy));
  const getBalance=(v)=>Number(v.balance)||0;
  const total=vendors.reduce((s,v)=>s+getBalance(v),0);
  const getLedger=(party)=>buildVendorLedger(party, trips||[], party._payments||[]);
  const openLedger = async (party) => {
    sL(party);
    setStatement(null);
    try {
      const r = await API.fetchVendorStatement(party.id);
      setStatement(r.data || []);
    } catch {
      setStatement(buildVendorLedger(party, trips || [], party._payments || []));
    }
  };
  const handlePay=async(party,pd)=>{
    try {
      await API.createPayment({
        partyType:'vendor', vendorId:party.id,
        date:pd.date, amount:pd.amount,
        bank:pd.bank||'', method:pd.method||'Online Transfer', ref:pd.ref||''
      });
      const parties = await API.fetchParties();
      setVendors(parties.vendors);
      toast(`✅ Rs ${pd.amount.toLocaleString()} paid to ${party.name}`);
    } catch(e) {
      toast(`❌ Payment not saved: ${e.message}. Please try again.`);
    }
  };
  const VForm=({init,onClose,onSave})=>{
    const isE=!!init?.id;
    // OB is independent — only use what was explicitly saved as ob (NOT the dynamic balance field)
    const[f,sf2]=useState(init?{...init,ob:init.ob||0}:{name:"",phone:"",bank:"",type:"broker",ob:0});
    return(<div className="mov"><div className="mod">
      <div className="mh"><span className="mt">{isE?"✏️ Edit Vendor":"➕ Add Vendor"}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Name *</label><input className="fc" value={f.name} onChange={e=>sf2(p=>({...p,name:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Type</label>
            <select className="fc" value={f.type} onChange={e=>sf2(p=>({...p,type:e.target.value}))}>{["broker","transporter","local","other"].map(t=><option key={t}>{t}</option>)}</select></div>
        </div>
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Phone</label><input className="fc" value={f.phone} onChange={e=>sf2(p=>({...p,phone:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Bank</label><input className="fc" value={f.bank} onChange={e=>sf2(p=>({...p,bank:e.target.value}))}/></div>
        </div>
        <div className="fgp"><label className="flab">Opening Balance (Rs)</label><input className="fc" type="number" placeholder="0" value={f.ob||0} onChange={e=>sf2(p=>({...p,ob:parseFloat(e.target.value)||0}))}/><div style={{fontSize:9,color:"var(--mu)",marginTop:2}}>Amount already owed to vendor before using this system</div></div>
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){alert("Name required");return;} onSave({...f,ob:f.ob||0,id:isE?f.id:uid()});onClose();}}>✓ Save</button></div>
    </div></div>);
  };
  return (
    <div>
      <div className="fstrip">
        <Srch v={q} oc={sq} ph="Search broker/vendor…"/>
        <select className="fsel" value={fTy} onChange={e=>sTy(e.target.value)}>
          <option value="">All Types</option>{["broker","transporter","local"].map(t=><option key={t}>{t}</option>)}
        </select>
        <button className="btn b-p" style={{marginLeft:"auto"}} onClick={()=>{sEV(null);sf(true);}}>➕ Add Vendor</button>
        <button className="btn b-o" onClick={()=>{
          printHTML(`<div class="hdr" style="background:linear-gradient(135deg,#4C1D95,#6D28D9)"><div><div style="font-size:10px;opacity:.75">BROKERS / VENDOR PAYABLE REPORT</div><div style="font-size:18px;font-weight:900">${CO.name}</div></div><div class="bal"><div style="font-size:11px;opacity:.75">TOTAL PAYABLE</div><div class="bv">${pkr(total)}</div></div></div>
          <table><thead><tr><th>#</th><th>Broker/Vendor</th><th>Type</th><th>Phone</th><th>Bank</th><th class="r">Opening Bal.</th><th class="r">Payable Balance</th></tr></thead><tbody>
          ${list.map((v,i)=>`<tr><td>${i+1}</td><td><strong>${v.name}</strong></td><td>${v.type}</td><td>${v.phone||""}</td><td>${v.bank||""}</td><td class="r" style="color:#B45309">${(v.ob||0)>0?pkr(v.ob):'—'}</td><td class="r rd"><strong>${pkr(v.balance)}</strong></td></tr>`).join("")}
          <tr class="tot"><td colspan="5" class="r">TOTAL</td><td class="r" style="color:#B45309">${pkr(list.reduce((s,v)=>s+(v.ob||0),0))}</td><td class="r" style="color:#F59E0B">${pkr(total)}</td></tr></tbody></table>`,
          "Brokers Payable Report",'landscape');
          toast("Report opened for printing!");
        }}>🖨 Print Report</button>
        <button className="btn b-o" onClick={()=>{
          downloadCSV([["#","Broker/Vendor","Type","Phone","Bank","Opening Balance","Payable Balance"],...list.map((v,i)=>[i+1,v.name,v.type,v.phone||"",v.bank||"",v.ob||0,v.balance])],"PGT_Brokers_Payable.csv");
          toast("Brokers report exported!");
        }}>⬇ Export CSV</button>
      </div>
      <div className="ss">
        {[["Vendors",vendors.length],["With Opening Bal.",vendors.filter(v=>(v.ob||0)>0).length],["Total Opening Bal.",pkr(vendors.reduce((s,v)=>s+(v.ob||0),0))],["Total Payable",pkr(total)]].map(([l,v],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:i===2?"#B45309":i===3?"var(--rd)":undefined}}>{v}</div></div>
        ))}
      </div>
      <div className="card">
        <div className="ch" style={{background:"linear-gradient(135deg,#4C1D95,#6D28D9)",borderRadius:"13px 13px 0 0"}}>
          <div><div className="ct sf" style={{color:"#fff",fontSize:14}}>BROKERS / VENDOR PAYABLE REPORT</div><div style={{fontSize:11,color:"#fff8"}}>{CO.name}</div></div>
          <div style={{textAlign:"right"}}><div style={{fontSize:10,color:"#fff8"}}>TOTAL PAYABLE</div><div className="sf fw8" style={{fontSize:20,color:"#FDE68A"}}>{pkr(total)}</div></div>
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Broker / Vendor</th><th>Type</th><th>Phone</th><th>Bank</th><th style={{textAlign:"right"}}>Opening Bal.</th><th style={{textAlign:"right"}}>Payable Balance</th><th>Actions</th></tr></thead>
            <tbody>
              {list.map((v,i)=>(
                <tr key={v.id}>
                  <td className="c-mu">{i+1}</td>
                  <td className="fw7" style={{color:"#6D28D9"}}>{v.name}</td>
                  <td><span style={{fontSize:10,background:"#F5F3FF",padding:"2px 7px",borderRadius:5,color:"#6D28D9",fontWeight:700}}>{v.type}</span></td>
                  <td style={{fontFamily:"monospace",fontSize:11,color:"var(--mu)"}}>{v.phone||"—"}</td>
                  <td className="c-mu">{v.bank||"—"}</td>
                  <td style={{textAlign:"right"}}><span className="sf fw7" style={{fontSize:13,color:(v.ob||0)>0?"#B45309":"var(--mu)"}}>{(v.ob||0)===0?"—":pkr(v.ob||0)}</span></td>
                  <td style={{textAlign:"right"}}><span className="sf fw8" style={{fontSize:15,color:getBalance(v)>0?"var(--rd)":"var(--mu)"}}>{getBalance(v)===0?"—":pkr(getBalance(v))}</span></td>
                  <td><div style={{display:"flex",gap:4}}>
                    <button className="btn b-o b-xs" onClick={()=>openLedger(v)}>📒 Ledger</button>
                    {!addOnly&&<button className="btn b-pu b-xs" onClick={()=>sP(v)}>💳 Pay</button>}
                    {!addOnly&&<button className="btn b-o b-xs" onClick={()=>{sEV(v);sf(true);}}>✏️</button>}
                    {!addOnly&&<button className="btn b-r b-xs" onClick={()=>sd(v.id)}>🗑</button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{padding:"9px 13px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"flex-end"}}>
          <span className="sf fw8" style={{color:"var(--rd)"}}>Total: {pkr(total)}</span>
        </div>
      </div>
      {ledger&&<LedgerModal party={ledger} entries={statement ?? getLedger(ledger)} type="vendor" onClose={()=>{sL(null);setStatement(null);}} onPayment={p=>{sL(null);sP(p);}} canPay={!addOnly} onEditPayment={!addOnly?ep=>{const pid=ep.id.replace("p-","");const pm=(ledger?._payments||[]).find(p=>String(p.id)===pid)||{...ep,amount:ep.credit,id:pid};sL(null);sEP({...pm,_forParty:ledger});}:null}/>}
      {payP&&<PaymentModal party={payP} type="vendor" onClose={()=>sP(null)} onSave={pd=>handlePay(payP,pd)} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
      {editPay&&<PaymentModal
        party={editPay._forParty||editPay}
        type="vendor"
        initPayment={editPay}
        customBanks={customBanks}
        setCustomBanks={setCustomBanks}
        onClose={()=>{ sEP(null); if(editPay._forParty) sL(editPay._forParty); }}
        onSave={async pd=>{
          try {
            await API.updatePayment(pd.id,{date:pd.date,amount:pd.amount,bank:pd.bank,method:pd.method,ref:pd.ref});
            const parties = await API.fetchParties();
            setVendors(parties.vendors);
            const freshVendor = parties.vendors.find(v => v.id === editPay._forParty?.id) || null;
            sEP(null);
            if(freshVendor) setTimeout(()=>sL(freshVendor),50);
            toast('✅ Payment updated');
          } catch(e) { toast('Payment not saved: '+e.message); }
        }}/>}
      {showForm&&<VForm init={editV} onClose={()=>{sf(false);sEV(null);}} onSave={async v=>{try{if(editV){const r=await API.updateVendor(v.id,v);setVendors(p=>p.map(x=>x.id===v.id?(r.data||v):x));toast("Vendor updated");}else{const r=await API.createVendor(v);setVendors(p=>[...p,r.data||v]);toast("Vendor added");}}catch(e){toast("Error: "+e.message);}}}/>}
      {del&&<ConfirmDel msg="Delete this vendor?" onYes={async()=>{try{await API.deleteVendor(del);setVendors(p=>p.filter(x=>x.id!==del));sd(null);toast("Vendor deleted");}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
    </div>
  );
};

const ExpensesPage = ({expenses,setExpenses,trips=[],clients=[],vendors=[],staff=[],payroll=[],toast,addOnly=false}) => {
  const [tab,setTab]=useState("cashflow");
  const [dirModal,setDirModal]=useState(null); // which head is open for new entry
  const [dirForm,setDirForm]=useState({date:today(),amount:"",desc:"",method:"Cash",bank:""});

  // Director / Special Fund heads — each maps to a category in expenses
  const DIR_HEADS = [
    {id:"dir_faiz",   label:"Faiz Ahmed Faiz",       role:"Director",            color:"#4F46E5", bg:"#EFF6FF", icon:"👤"},
    {id:"dir_awais",  label:"Muhammad Awais Ch",      role:"Director / CEO",      color:"#7C3AED", bg:"#F5F3FF", icon:"👤"},
    {id:"dir_home",   label:"Home / Utility Bills",   role:"Household Expenses",  color:"#0E7490", bg:"#ECFEFF", icon:"🏠"},
    {id:"dir_charity",label:"Charity / Zakat",        role:"Charitable Funds",    color:"#166534", bg:"#F0FDF4", icon:"🤲"},
    {id:"dir_medical",label:"Mehar Yasin Medical Camp",role:"Free Medical Camp for Poor", color:"#B91C1C", bg:"#FEF2F2", icon:"🏥"},
  ];
  const headCategory = {
    dir_faiz:    "Drawing - Faiz Ahmed Faiz",
    dir_awais:   "Drawing - Muhammad Awais Ch",
    dir_home:    "Home / Utility Bills",
    dir_charity: "Charity / Zakat",
    dir_medical: "Mehar Yasin Medical Camp",
  };
  const [modal,sm]=useState(false);
  const [fMo,sFMo]=useState(today().slice(0,7));
  const [fYr,sFYr]=useState(today().slice(0,4));
  const [fFrom,sFFrom]=useState("");
  const [fTo,sFTo]=useState("");
  const [viewMode,setVM]=useState("month"); // "month"|"year"|"all"|"custom"
  const [f,sf]=useState({date:today(),cat:"Guest & Mess",desc:"",amt:"",type:"out",bank:""});

  const CATS=[
    // Office Expenses
    "Guest & Mess","Stationery","Courier","Travelling","Computer","Office Rent","Salaries","Utilities","Fuel","Bank Charges",
    // Director's Drawing
    "Drawing - Faiz Ahmed Faiz","Drawing - Muhammad Awais Ch",
    // Personal / Household
    "Home / Utility Bills","Charity / Zakat",
    // Other
    "Other","Cash Received","Bank Withdrawal","Bank Deposit"
  ];
  const se=(updater)=>setExpenses(typeof updater==="function"?updater(expenses):updater);

  // ── Date filter helper
  const inPeriod = (dateStr) => {
    if(!dateStr) return false;
    if(viewMode==="all") return true;
    if(viewMode==="custom") {
      if(fFrom && dateStr < fFrom) return false;
      if(fTo   && dateStr > fTo  ) return false;
      return true;
    }
    if(viewMode==="year") return dateStr.slice(0,4)===fYr;
    return dateStr.slice(0,7)===fMo;
  };

  // ── All cash events merged from all sources
  const allEvents = [];

  // 1. Manual expenses register entries
  expenses.filter(e=>inPeriod(e.date)).forEach(e=>{
    allEvents.push({
      date:e.date, id:'exp-'+e.id,
      category:e.cat,
      description:e.desc,
      type:e.type==="in"?"in":"out",
      amount:e.amt,
      source:"Expenses Register",
      sourceColor:"#64748B"
    });
  });

  // 2. Client payments received
  clients.forEach(c=>{
    (c._payments||[]).filter(p=>inPeriod(p.date)).forEach(p=>{
      allEvents.push({
        date:p.date, id:'cp-'+p.id,
        category:"Client Receipt",
        description:`Received from ${c.name}${p.bank?' via '+p.bank:''}${p.ref?' ('+p.ref+')':''}`,
        type:"in",
        amount:p.amount,
        source:"Client Payments",
        sourceColor:"#166534"
      });
    });
  });

  // 3. Vendor payments made
  vendors.forEach(v=>{
    (v._payments||[]).filter(p=>inPeriod(p.date)).forEach(p=>{
      allEvents.push({
        date:p.date, id:'vp-'+p.id,
        category:"Vendor Payment",
        description:`Paid to ${v.name}${p.bank?' via '+p.bank:''}${p.ref?' ('+p.ref+')':''}`,
        type:"out",
        amount:p.amount,
        source:"Vendor Payments",
        sourceColor:"#DC2626"
      });
    });
  });

  // 4. Payroll runs
  payroll.filter(r=>inPeriod(r.date)).forEach(r=>{
    allEvents.push({
      date:r.date, id:'pr-'+r.id,
      category:"Salaries",
      description:`Payroll — ${r.month} · ${staff.length} staff · Net Rs ${(r.net||0).toLocaleString()}`,
      type:"out",
      amount:r.paid||r.net||0,
      source:"Payroll",
      sourceColor:"#7C3AED"
    });
  });

  // Sort by date desc
  allEvents.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));

  // Running balance (asc order)
  const eventsAsc = [...allEvents].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  let run=0;
  const eventsWithBal = eventsAsc.map(e=>{run+=e.type==="in"?e.amount:-e.amount;return{...e,runBal:run};});
  const eventsDisp = [...eventsWithBal].reverse(); // show newest first

  const totIn  = allEvents.filter(e=>e.type==="in").reduce((s,e)=>s+e.amount,0);
  const totOut = allEvents.filter(e=>e.type==="out").reduce((s,e)=>s+e.amount,0);
  const netFlow= totIn - totOut;

  // Category breakdown for out
  const catBreakdown = {};
  allEvents.filter(e=>e.type==="out").forEach(e=>{
    catBreakdown[e.category]=(catBreakdown[e.category]||0)+e.amount;
  });
  const catList = Object.entries(catBreakdown).sort((a,b)=>b[1]-a[1]);

  // Unique months/years for dropdowns
  const allDates = [...expenses.map(e=>e.date), ...clients.flatMap(c=>(c._payments||[]).map(p=>p.date)),
    ...vendors.flatMap(v=>(v._payments||[]).map(p=>p.date)), ...payroll.map(r=>r.date)].filter(Boolean);
  const months = [...new Set(allDates.map(d=>d.slice(0,7)))].sort().reverse();
  const years  = [...new Set(allDates.map(d=>d.slice(0,4)))].sort().reverse();

  // ── expense register only (tab 2)
  const expFiltered = expenses.filter(e=>inPeriod(e.date));
  let runExp=0;
  const expWithBal = [...expFiltered].sort((a,b)=>a.date.localeCompare(b.date)).map(e=>{runExp+=e.type==="in"?e.amt:-e.amt;return{...e,runBal:runExp};}).reverse();

  const PERIOD_LABEL = viewMode==="all" ? "All Time"
    : viewMode==="custom" ? `${fFrom||"Start"} to ${fTo||"End"}`
    : viewMode==="year" ? `Year ${fYr}`
    : (()=>{const[yr,mo]=(fMo||today().slice(0,7)).split("-");return ["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)]+" "+yr;})();

  return (
    <div>
      {/* ── HEADER ── */}
      <div style={{background:"linear-gradient(135deg,#0f1c34,#1B2A4A)",borderRadius:13,padding:"18px 22px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:12}}>
        <div>
          <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:16,marginBottom:3}}>💵 Cash Flow Management</div>
          <div style={{fontSize:11,color:"#94A3B8"}}>{CO.name} · Period: {PERIOD_LABEL}</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          {["month","year","all","custom"].map(m=>(
            <button key={m} onClick={()=>setVM(m)}
              style={{padding:"5px 12px",borderRadius:7,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,
                background:viewMode===m?"var(--am)":"#ffffff22",color:viewMode===m?"#1B2A4A":"#fff"}}>
              {m==="month"?"Monthly":m==="year"?"Yearly":m==="all"?"All Time":"Date Range"}
            </button>
          ))}
          {viewMode==="month"&&<select value={fMo} onChange={e=>sFMo(e.target.value)}
            style={{padding:"5px 10px",borderRadius:7,border:"none",fontSize:11,background:"#ffffff22",color:"#fff",cursor:"pointer"}}>
            {months.map(m=>{const[yr,mo]=m.split("-");const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];return<option key={m} value={m} style={{color:"#1B2A4A"}}>{mn} {yr}</option>;})}
          </select>}
          {viewMode==="year"&&<select value={fYr} onChange={e=>sFYr(e.target.value)}
            style={{padding:"5px 10px",borderRadius:7,border:"none",fontSize:11,background:"#ffffff22",color:"#fff",cursor:"pointer"}}>
            {years.map(y=><option key={y} value={y} style={{color:"#1B2A4A"}}>{y}</option>)}
          </select>}
          {viewMode==="custom"&&<>
            <input type="date" value={fFrom} onChange={e=>sFFrom(e.target.value)}
              style={{padding:"4px 8px",borderRadius:7,border:"none",fontSize:11,background:"#ffffff22",color:"#fff",cursor:"pointer",colorScheme:"dark"}}/>
            <span style={{color:"#94A3B8",fontSize:11}}>to</span>
            <input type="date" value={fTo} onChange={e=>sFTo(e.target.value)}
              style={{padding:"4px 8px",borderRadius:7,border:"none",fontSize:11,background:"#ffffff22",color:"#fff",cursor:"pointer",colorScheme:"dark"}}/>
          </>}
          {!addOnly&&<button className="btn" onClick={()=>sm(true)}
            style={{background:"var(--am)",color:"#1B2A4A",border:"none",padding:"7px 14px",borderRadius:8,fontWeight:700,fontSize:12,cursor:"pointer"}}>
            ➕ New Entry
          </button>}
        </div>
      </div>

      {/* ── KPI CARDS ── */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:16}} className="cf-kpi">
        {[
          {l:"Total Inflow",v:pkr(totIn),c:"#166534",bg:"linear-gradient(135deg,#F0FDF4,#DCFCE7)",ic:"📥"},
          {l:"Total Outflow",v:pkr(totOut),c:"#DC2626",bg:"linear-gradient(135deg,#FEF2F2,#FECACA)",ic:"📤"},
          {l:"Net Cash Flow",v:pkr(netFlow),c:netFlow>=0?"#1B2A4A":"#DC2626",bg:netFlow>=0?"linear-gradient(135deg,#EFF6FF,#DBEAFE)":"linear-gradient(135deg,#FEF2F2,#FECACA)",ic:netFlow>=0?"💰":"⚠️"},
          {l:"Transactions",v:allEvents.length,c:"#B45309",bg:"linear-gradient(135deg,#FFFBEB,#FEF3C7)",ic:"📋"},
        ].map((k,i)=>(
          <div key={i} style={{background:k.bg,borderRadius:12,padding:"14px 16px",borderLeft:`4px solid ${k.c}`,display:"flex",alignItems:"center",gap:12,boxShadow:"0 1px 4px #0001"}}>
            <div style={{fontSize:22}}>{k.ic}</div>
            <div>
              <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:17,color:k.c,lineHeight:1}}>{typeof k.v==="number"?k.v:k.v}</div>
              <div style={{fontSize:10,fontWeight:700,color:"#64748B",marginTop:4,textTransform:"uppercase",letterSpacing:".4px"}}>{k.l}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── TABS ── */}
      <div style={{display:"flex",gap:0,marginBottom:14,borderBottom:"2px solid var(--bd)"}}>
        {[["cashflow","💵 Daily Cash Flow"],["directors","👤 Directors & Funds"],["breakdown","📊 Breakdown"],["register","📒 Expense Register"]].map(([id,lbl])=>(
          <button key={id} onClick={()=>setTab(id)} style={{padding:"8px 18px",border:"none",background:"none",cursor:"pointer",
            fontWeight:tab===id?700:500,fontSize:12,color:tab===id?"var(--nv)":"var(--mu)",
            borderBottom:tab===id?"3px solid var(--nv)":"3px solid transparent",marginBottom:-2}}>
            {lbl}
          </button>
        ))}
      </div>

      {/* ── TAB: CASH FLOW ── */}
      {tab==="cashflow"&&(
        <div className="card">
          <div className="ch" style={{background:"var(--nv)",borderRadius:"13px 13px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{color:"#fff"}}>
              <div className="ct sf" style={{color:"#fff",fontSize:13}}>ALL CASH MOVEMENTS — {PERIOD_LABEL}</div>
              <div style={{fontSize:10,color:"#94A3B8",marginTop:2}}>Client receipts · Vendor payments · Office expenses · Payroll</div>
            </div>
            <button className="btn b-o" style={{color:"#fff",borderColor:"#ffffff44",fontSize:11}} onClick={()=>{
              printHTML(`${buildLH(`CASH FLOW STATEMENT — ${PERIOD_LABEL}`,[{l:"Net Flow",v:pkr(netFlow)},{l:"Inflow",v:pkr(totIn)},{l:"Outflow",v:pkr(totOut)}])}
              <table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Source</th><th class="r">Inflow</th><th class="r">Outflow</th><th class="r">Balance</th></tr></thead><tbody>
              ${eventsDisp.map(e=>`<tr><td>${e.date}</td><td>${e.category}</td><td>${e.description}</td><td style="font-size:9px;color:#64748B">${e.source}</td><td class="r gn">${e.type==="in"?pkr(e.amount):""}</td><td class="r rd">${e.type==="out"?pkr(e.amount):""}</td><td class="r" style="font-weight:700;color:${e.runBal>=0?"#1B2A4A":"#DC2626"}">${pkr(e.runBal)}</td></tr>`).join("")}
              <tr class="tot"><td colspan="4">TOTALS</td><td class="r gn">${pkr(totIn)}</td><td class="r rd">${pkr(totOut)}</td><td class="r" style="color:${netFlow>=0?"#166534":"#DC2626"};font-size:14px">${pkr(netFlow)}</td></tr>
              </tbody></table>`, `Cash Flow — ${PERIOD_LABEL}`, "landscape");
              toast("Cash flow report opened!");
            }}>🖨 Print</button>
          </div>
          <div className="tw">
            <table>
              <thead><tr>
                <th>Date</th><th>Category</th><th>Description</th>
                <th style={{textAlign:"center",fontSize:10}}>Source</th>
                <th style={{textAlign:"right"}}>Inflow</th>
                <th style={{textAlign:"right"}}>Outflow</th>
                <th style={{textAlign:"right"}}>Period Balance</th>
              </tr></thead>
              <tbody>
                {!eventsDisp.length&&<tr><td colSpan={7} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No transactions in this period</td></tr>}
                {eventsDisp.map((e,i)=>(
                  <tr key={e.id} style={{background:i%2===0?"transparent":"var(--bg)"}}>
                    <td style={{fontSize:11,color:"var(--mu)",whiteSpace:"nowrap"}}>{e.date}</td>
                    <td><span style={{fontSize:10,background:`${e.sourceColor}18`,color:e.sourceColor,padding:"2px 8px",borderRadius:5,fontWeight:700,whiteSpace:"nowrap"}}>{e.category}</span></td>
                    <td style={{fontSize:12,maxWidth:260,overflow:"hidden",textOverflow:"ellipsis"}}>{e.description}</td>
                    <td style={{textAlign:"center"}}><span style={{fontSize:9,color:"#94A3B8",padding:"1px 6px",background:"var(--bg)",borderRadius:4,border:"1px solid var(--bd)"}}>{e.source}</span></td>
                    <td style={{textAlign:"right",color:"var(--gn)",fontWeight:700}}>{e.type==="in"?pkr(e.amount):"—"}</td>
                    <td style={{textAlign:"right",color:"var(--rd)",fontWeight:700}}>{e.type==="out"?pkr(e.amount):"—"}</td>
                    <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:e.runBal>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.runBal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{padding:"9px 16px",borderTop:"1px solid var(--bd)",display:"flex",gap:20,fontSize:12,flexWrap:"wrap",alignItems:"center"}}>
            <span>📥 Inflow: <strong style={{color:"var(--gn)"}}>{pkr(totIn)}</strong></span>
            <span>📤 Outflow: <strong style={{color:"var(--rd)"}}>{pkr(totOut)}</strong></span>
            <span style={{fontSize:10,color:"var(--mu)",flexShrink:0}}>ℹ️ Period Balance = cumulative net within selected period only</span>
            <span style={{marginLeft:"auto"}}>Net: <strong style={{color:netFlow>=0?"var(--nv)":"var(--rd)",fontSize:14}}>{pkr(netFlow)}</strong></span>
          </div>
        </div>
      )}

      {/* ── TAB: DIRECTORS & SPECIAL FUNDS ── */}
      {tab==="directors"&&(
        <div>
          {/* Summary row */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:18}} className="cf-kpi">
            {DIR_HEADS.map(h=>{
              const entries=expenses.filter(e=>e.cat===headCategory[h.id]);
              const total=entries.reduce((s,e)=>s+(e.amt||0),0);
              const thisMonth=entries.filter(e=>e.date?.slice(0,7)===today().slice(0,7)).reduce((s,e)=>s+(e.amt||0),0);
              return(
                <div key={h.id} style={{background:h.bg,borderRadius:13,padding:"16px 18px",borderLeft:`4px solid ${h.color}`,boxShadow:"0 2px 8px #0001"}}>
                  <div style={{fontSize:22,marginBottom:6}}>{h.icon}</div>
                  <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:18,color:h.color}}>{pkr(total)}</div>
                  <div style={{fontSize:11,fontWeight:700,color:"#64748B",marginTop:2}}>{h.label}</div>
                  <div style={{fontSize:10,color:"#94A3B8",marginTop:2}}>{h.role}</div>
                  <div style={{fontSize:10,color:h.color,marginTop:4,fontWeight:600}}>This month: {pkr(thisMonth)}</div>
                </div>
              );
            })}
          </div>

          {/* Individual ledgers */}
          {DIR_HEADS.map(h=>{
            const cat = headCategory[h.id];
            const entries = [...expenses.filter(e=>e.cat===cat)].sort((a,b)=>a.date.localeCompare(b.date));
            let run=0;
            const rows=entries.map(e=>{run+=e.amt||0;return{...e,runBal:run};}).reverse();
            const total=entries.reduce((s,e)=>s+(e.amt||0),0);
            const count=entries.length;
            return(
              <div key={h.id} className="card" style={{marginBottom:18}}>
                {/* Card header */}
                <div style={{background:`linear-gradient(135deg,#0f1c34,#1B2A4A)`,borderRadius:"13px 13px 0 0",padding:"14px 20px",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
                  <div style={{display:"flex",alignItems:"center",gap:12}}>
                    <div style={{width:44,height:44,borderRadius:11,background:h.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>{h.icon}</div>
                    <div>
                      <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:15}}>{h.label}</div>
                      <div style={{fontSize:11,color:"#94A3B8",marginTop:1}}>{h.role} · {count} entries</div>
                    </div>
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:16}}>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:20,color:"#F59E0B"}}>{pkr(total)}</div>
                      <div style={{fontSize:10,color:"#94A3B8"}}>Total Disbursed</div>
                    </div>
                    {!addOnly&&<button onClick={()=>{setDirModal(h.id);setDirForm({date:today(),amount:"",desc:"",method:"Cash",bank:""}); }}
                      style={{padding:"8px 16px",borderRadius:9,background:h.color,border:"none",color:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",whiteSpace:"nowrap"}}>
                      ➕ Add Entry
                    </button>}
                  </div>
                </div>

                {/* Ledger table */}
                <div className="tw">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Date</th>
                        <th>Description / Narration</th>
                        <th style={{textAlign:"right"}}>Amount (Rs)</th>
                        <th>Payment Method</th>
                        <th style={{textAlign:"right"}}>Running Total</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!rows.length&&<tr><td colSpan={7} style={{textAlign:"center",padding:24,color:"var(--mu)"}}>No entries yet — click ➕ Add Entry to record a disbursement</td></tr>}
                      {rows.map((e,i)=>(
                        <tr key={e.id}>
                          <td style={{fontSize:10,color:"var(--mu)"}}>{rows.length-i}</td>
                          <td style={{fontSize:11,color:"var(--mu)",whiteSpace:"nowrap"}}>{e.date}</td>
                          <td style={{fontWeight:500}}>{e.desc||"—"}</td>
                          <td style={{textAlign:"right",fontWeight:800,color:"#DC2626",fontSize:14}}>{pkr(e.amt)}</td>
                          <td><span style={{fontSize:10,background:"var(--bg)",padding:"2px 9px",borderRadius:5,fontWeight:600,color:"var(--mu)"}}>{e.bank||"Cash"}</span></td>
                          <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:h.color}}>{pkr(e.runBal)}</td>
                          <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{
                            try{await API.deleteExpense(e.id);setExpenses(p=>p.filter(x=>x.id!==e.id));toast("Entry deleted");}catch(err){toast("Error: "+err.message);}
                          }}>🗑</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Footer summary */}
                {rows.length>0&&<div style={{padding:"10px 18px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",fontSize:12,flexWrap:"wrap",gap:8}}>
                  <span style={{color:"var(--mu)"}}>Entries: <strong>{count}</strong></span>
                  <span style={{color:"var(--mu)"}}>This Month: <strong style={{color:h.color}}>{pkr(entries.filter(e=>e.date?.slice(0,7)===today().slice(0,7)).reduce((s,e)=>s+(e.amt||0),0))}</strong></span>
                  <span>Total Disbursed: <strong style={{color:"#DC2626",fontSize:14}}>{pkr(total)}</strong></span>
                </div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ── TAB: BREAKDOWN ── */}
      {tab==="breakdown"&&(
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
          <div className="card">
            <div className="ch"><div className="ct">💸 Outflow by Category</div></div>
            <div style={{padding:"0 0 8px"}}>
              {catList.length===0&&<div style={{padding:24,textAlign:"center",color:"var(--mu)"}}>No expenses in this period</div>}
              {catList.map(([cat,amt],i)=>(
                <div key={cat} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 16px",borderBottom:"1px solid var(--bd)"}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12,fontWeight:600,color:"var(--nv)",marginBottom:3}}>{cat}</div>
                    <div style={{height:6,borderRadius:3,background:"var(--bd)",overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:3,background:`hsl(${200+i*25},70%,45%)`,width:`${totOut>0?Math.round(amt/totOut*100):0}%`}}/>
                    </div>
                  </div>
                  <div style={{textAlign:"right",minWidth:90}}>
                    <div style={{fontWeight:800,color:"var(--rd)",fontSize:13}}>{pkr(amt)}</div>
                    <div style={{fontSize:10,color:"var(--mu)"}}>{totOut>0?Math.round(amt/totOut*100):0}%</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="ch"><div className="ct">📊 Inflow by Source</div></div>
            <div style={{padding:"0 0 8px"}}>
              {[
                {l:"Client Receipts",   v:allEvents.filter(e=>e.category==="Client Receipt").reduce((s,e)=>s+e.amount,0),  c:"#166534"},
                {l:"Cash Received",     v:expenses.filter(e=>inPeriod(e.date)&&e.type==="in").reduce((s,e)=>s+e.amt,0),   c:"#1D4ED8"},
              ].filter(s=>s.v>0).map((s,i)=>(
                <div key={s.l} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 16px",borderBottom:"1px solid var(--bd)"}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12,fontWeight:600,color:"var(--nv)",marginBottom:3}}>{s.l}</div>
                    <div style={{height:6,borderRadius:3,background:"var(--bd)",overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:3,background:s.c,width:`${totIn>0?Math.round(s.v/totIn*100):0}%`}}/>
                    </div>
                  </div>
                  <div style={{textAlign:"right",minWidth:90}}>
                    <div style={{fontWeight:800,color:s.c,fontSize:13}}>{pkr(s.v)}</div>
                    <div style={{fontSize:10,color:"var(--mu)"}}>{totIn>0?Math.round(s.v/totIn*100):0}%</div>
                  </div>
                </div>
              ))}
              <div style={{padding:"12px 16px",background:"var(--bg)",margin:"8px 12px",borderRadius:8}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,fontSize:12}}><span>Total Inflow</span><strong style={{color:"var(--gn)"}}>{pkr(totIn)}</strong></div>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,fontSize:12}}><span>Total Outflow</span><strong style={{color:"var(--rd)"}}>{pkr(totOut)}</strong></div>
                <div style={{display:"flex",justifyContent:"space-between",fontSize:13,paddingTop:6,borderTop:"1px solid var(--bd)"}}><span style={{fontWeight:700}}>Net Flow</span><strong style={{color:netFlow>=0?"var(--nv)":"var(--rd)",fontSize:15}}>{pkr(netFlow)}</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: EXPENSE REGISTER ── */}
      {tab==="register"&&(
        <div className="card">
          <div className="ch" style={{background:"var(--nv)",borderRadius:"13px 13px 0 0"}}>
            <div className="ct sf" style={{color:"#fff",fontSize:13}}>OFFICE EXPENSE REGISTER — {PERIOD_LABEL}</div>
          </div>
          <div className="tw">
            <table>
              <thead><tr><th>#</th><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th style={{textAlign:"right"}}>Received</th><th style={{textAlign:"right"}}>Paid</th><th style={{textAlign:"right"}}>Balance</th><th>Actions</th></tr></thead>
              <tbody>
                {!expWithBal.length&&<tr><td colSpan={9} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No entries in this period</td></tr>}
                {expWithBal.map((e,i)=>(
                  <tr key={e.id}>
                    <td className="c-mu">{i+1}</td>
                    <td className="c-mu">{e.date}</td>
                    <td><span style={{fontSize:10,padding:"2px 7px",borderRadius:5,fontWeight:700,background:e.type==="in"?"#F0FDF4":"#FEF2F2",color:e.type==="in"?"#166534":"#DC2626"}}>{e.type==="in"?"IN":"OUT"}</span></td>
                    <td><span style={{fontSize:10,background:"var(--bg)",padding:"2px 8px",borderRadius:5,color:"var(--mu)",fontWeight:700}}>{e.cat}</span></td>
                    <td>{e.desc}</td>
                    <td style={{textAlign:"right",color:"var(--gn)",fontWeight:700}}>{e.type==="in"?pkr(e.amt):"—"}</td>
                    <td style={{textAlign:"right",color:"var(--rd)",fontWeight:700}}>{e.type==="out"?pkr(e.amt):"—"}</td>
                    <td style={{textAlign:"right",fontWeight:800,color:e.runBal>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.runBal)}</td>
                    <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{try{await API.deleteExpense(e.id);se(p=>p.filter(x=>x.id!==e.id));toast("Entry deleted");}catch(err){toast("Error: "+err.message);}}}>🗑</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── DIRECTOR / FUND ENTRY MODAL ── */}
      {dirModal&&(()=>{
        const h=DIR_HEADS.find(x=>x.id===dirModal);
        if(!h) return null;
        return(
          <div className="mov"><div className="mod mod-sm">
            <div className="mh">
              <span className="mt">{h.icon} Add Entry — {h.label}</span>
              <MX onClick={()=>setDirModal(null)}/>
            </div>
            <div className="mb">
              {/* Info banner */}
              <div style={{background:h.bg,border:`1px solid ${h.color}30`,borderRadius:9,padding:"10px 14px",marginBottom:16,display:"flex",gap:10,alignItems:"center"}}>
                <div style={{fontSize:20}}>{h.icon}</div>
                <div>
                  <div style={{fontWeight:700,color:h.color,fontSize:13}}>{h.label}</div>
                  <div style={{fontSize:11,color:"#64748B"}}>{h.role} — recorded as cash outflow</div>
                </div>
              </div>
              <div className="fg fg2 mb14">
                <div className="fgp"><label className="flab">Date *</label>
                  <input className="fc" type="date" value={dirForm.date} onChange={e=>setDirForm(p=>({...p,date:e.target.value}))}/>
                </div>
                <div className="fgp"><label className="flab">Amount (Rs) *</label>
                  <input className="fc" type="number" placeholder="e.g. 50000" value={dirForm.amount} onChange={e=>setDirForm(p=>({...p,amount:e.target.value}))}/>
                </div>
              </div>
              <div className="fgp mb14"><label className="flab">Description / Narration *</label>
                <input className="fc" placeholder={h.id==="dir_faiz"||h.id==="dir_awais"?"e.g. Monthly drawing April 2026":h.id==="dir_charity"?"e.g. Zakat payment to XYZ":"e.g. Electricity bill March 2026"} value={dirForm.desc} onChange={e=>setDirForm(p=>({...p,desc:e.target.value}))}/>
              </div>
              <div className="fg fg2 mb14">
                <div className="fgp"><label className="flab">Payment Method</label>
                  <select className="fc" value={dirForm.method} onChange={e=>setDirForm(p=>({...p,method:e.target.value}))}>
                    <option>Cash</option>
                    <option>Bank Transfer</option>
                    <option>Cheque</option>
                    <option>Online Transfer</option>
                  </select>
                </div>
                <div className="fgp"><label className="flab">Bank / Account</label>
                  <input className="fc" list="bank-opts-list" placeholder="e.g. HBL, Cash" value={dirForm.bank} onChange={e=>setDirForm(p=>({...p,bank:e.target.value}))}/>
                </div>
              </div>
            </div>
            <div className="mft">
              <button className="btn b-o" onClick={()=>setDirModal(null)}>Cancel</button>
              <button className="btn b-p" style={{background:h.color}} onClick={async()=>{
                const amt=parseFloat(dirForm.amount);
                if(!amt||amt<=0){alert("Enter a valid amount");return;}
                if(!dirForm.desc.trim()){alert("Enter a description");return;}
                try{
                  const r=await API.createExpense({
                    date:dirForm.date, cat:headCategory[dirModal],
                    desc:dirForm.desc, amt, type:"out", bank:dirForm.bank||dirForm.method
                  });
                  setExpenses(p=>[...p, r.data||{id:uid(),date:dirForm.date,cat:headCategory[dirModal],desc:dirForm.desc,amt,type:"out",bank:dirForm.bank||dirForm.method}]);
                  setDirModal(null);
                  toast(`✅ ${h.label}: ${pkr(amt)} recorded`);
                }catch(e){toast("Error: "+e.message);}
              }}>✓ Save Entry</button>
            </div>
          </div></div>
        );
      })()}

      {/* ── NEW ENTRY MODAL ── */}
      {modal&&<div className="mov"><div className="mod mod-sm">
        <div className="mh"><span className="mt">➕ New Cash Entry</span><MX onClick={()=>sm(false)}/></div>
        <div className="mb">
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab">Date</label><input className="fc" type="date" value={f.date} onChange={e=>sf(p=>({...p,date:e.target.value}))}/></div>
            <div className="fgp"><label className="flab">Type</label>
              <select className="fc" value={f.type} onChange={e=>sf(p=>({...p,type:e.target.value}))}>
                <option value="out">💸 Payment / Expense (Out)</option>
                <option value="in">💰 Cash Received (In)</option>
              </select>
            </div>
          </div>
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab">Category</label>
              <select className="fc" value={f.cat} onChange={e=>sf(p=>({...p,cat:e.target.value}))}>
                <optgroup label="── Office Expenses ──">
                  <option>Guest &amp; Mess</option>
                  <option>Stationery</option>
                  <option>Courier</option>
                  <option>Travelling</option>
                  <option>Computer</option>
                  <option>Office Rent</option>
                  <option>Salaries</option>
                  <option>Utilities</option>
                  <option>Fuel</option>
                  <option>Bank Charges</option>
                </optgroup>
                <optgroup label="── Director's Drawing ──">
                  <option>Drawing - Faiz Ahmed Faiz</option>
                  <option>Drawing - Muhammad Awais Ch</option>
                </optgroup>
                <optgroup label="── Personal / Household ──">
                  <option>Home / Utility Bills</option>
                  <option>Charity / Zakat</option>
                  <option>Mehar Yasin Medical Camp</option>
                </optgroup>
                <optgroup label="── Other ──">
                  <option>Other</option>
                  <option>Cash Received</option>
                  <option>Bank Withdrawal</option>
                  <option>Bank Deposit</option>
                </optgroup>
              </select>
            </div>
            <div className="fgp"><label className="flab">Amount (Rs)</label>
              <input className="fc" type="number" placeholder="0" value={f.amt} onChange={e=>sf(p=>({...p,amt:e.target.value}))}/>
            </div>
          </div>
          <div className="fgp mb14"><label className="flab">Description / Narration</label>
            <input className="fc" placeholder="e.g. Office rent March 2026" value={f.desc} onChange={e=>sf(p=>({...p,desc:e.target.value}))}/>
          </div>
          <div className="fgp"><label className="flab">Bank / Account (optional)</label>
            <input className="fc" list="bank-opts-list" placeholder="e.g. Faysal Bank, Cash" value={f.bank||""} onChange={e=>sf(p=>({...p,bank:e.target.value}))}/>
          </div>
        </div>
        <div className="mft">
          <button className="btn b-o" onClick={()=>sm(false)}>Cancel</button>
          <button className="btn b-p" onClick={async()=>{
            if(!parseFloat(f.amt)){alert("Enter amount");return;}
            try{
              const r=await API.createExpense({...f,amt:parseFloat(f.amt)||0});
              se(p=>[...p,r.data||{...f,id:uid(),amt:parseFloat(f.amt)}]);
              sm(false);sf(p=>({...p,amt:"",desc:"",bank:""}));
              toast("Entry saved");
            }catch(e){toast("Error: "+e.message);}
          }}>✓ Save Entry</button>
        </div>
      </div></div>}
    </div>
  );
};

// ─── STAFF & PAYROLL PAGE ──────────────────────────────────
const StaffPage = ({staff,setStaff:ss,payroll,setPayroll,toast,addOnly=false,userRole="Super Admin"}) => {
  const [history,sh]=[payroll,setPayroll];
  const [tab,st]=useState("staff");
  const [q,sq]=useState("");
  const [modal,sm]=useState(null);
  const [editS,sES]=useState(null);
  const [del,sd]=useState(null);
  const [advModal,sAM]=useState(null);
  const [payrollModal,sPM]=useState(false);
  const [advHistory,sAH]=useState([]);  // individual advance records
  const [advStaff,sAS]=useState(null);  // staff member whose advances to view
  const [showAdvDetail,sAD]=useState(false);
  const loadAdvances=async(sid)=>{try{const r=await API.fetchAdvances(sid);sAH(r.data||[]);}catch(e){toast("Error: "+e.message);}};

  const totalSalary=staff.reduce((s,e)=>s+e.salary,0);
  const totalAdv=staff.reduce((s,e)=>s+e.advance,0);
  const totalDed=staff.reduce((s,e)=>s+e.deduction,0);
  const highAdv=staff.filter(e=>e.advance>e.salary).length;
  const list=staff.filter(e=>(e.name+e.pos+e.id).toLowerCase().includes(q.toLowerCase()));

  const StaffForm=({init,onClose,onSave})=>{
    const isE=!!init;
    // Emp ID is allocated by the server on create (max EMP### + 1) — never use length+1
    const[f,sf2]=useState(init||{id:"(auto)",name:"",pos:"",dept:"Operations",phone:"",salary:0,advance:0,deduction:0,status:"Active",joinDate:today(),bank:"",acc:""});
    return(<div className="mov"><div className="mod">
      <div className="mh"><span className="mt">{isE?"✏️ Edit Staff Member":"👤 Add Staff Member"}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Employee ID</label>
            <input className="fc" value={isE?f.id:"Auto (EMP001…)"} readOnly style={{background:"var(--bg)",color:"var(--mu)"}}/>
            {!isE&&<div style={{fontSize:9,color:"var(--mu)",marginTop:3}}>Assigned automatically when you save — safe after deletes / 20+ staff</div>}
          </div>
          <div className="fgp" style={{gridColumn:"span 2"}}><label className="flab">Full Name *</label><input className="fc" placeholder="Muhammad Ali" value={f.name} onChange={e=>sf2(p=>({...p,name:e.target.value}))}/></div>
        </div>
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Position / Designation</label>
            <input className="fc" list="pos-list" placeholder="Select or type custom…" value={f.pos||""} onChange={e=>sf2(p=>({...p,pos:e.target.value}))}/>
            <datalist id="pos-list">
              {POSITIONS.map(p=><option key={p} value={p}/>)}
            </datalist>
          </div>
          <div className="fgp"><label className="flab">Department</label>
            <select className="fc" value={f.dept} onChange={e=>sf2(p=>({...p,dept:e.target.value}))}>{DEPTS.map(d=><option key={d}>{d}</option>)}</select>
          </div>
          <div className="fgp"><label className="flab">Phone</label><input className="fc" placeholder="0300-XXXXXXX" value={f.phone} onChange={e=>sf2(p=>({...p,phone:e.target.value}))}/></div>
        </div>
        <div className="sec mb14">
          <div className="sec-t">💰 Salary & Payroll</div>
          <div className="fg fg3">
            <div className="fgp"><label className="flab">Gross Salary (Rs)</label><input className="fc" type="number" placeholder="45000" value={f.salary} onChange={e=>sf2(p=>({...p,salary:parseFloat(e.target.value)||0}))}/></div>
            <div className="fgp"><label className="flab">Advance Balance</label><input className="fc" type="number" value={f.advance} onChange={e=>sf2(p=>({...p,advance:parseFloat(e.target.value)||0}))}/></div>
            <div className="fgp"><label className="flab">Monthly Deduction</label><input className="fc" type="number" placeholder="5000" value={f.deduction} onChange={e=>sf2(p=>({...p,deduction:parseFloat(e.target.value)||0}))}/></div>
          </div>
        </div>
        <div className="fg fg2 mb14">
          <div className="fgp"><label className="flab">Bank Name</label><input className="fc" placeholder="Meezan Bank" value={f.bank} onChange={e=>sf2(p=>({...p,bank:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Account Number</label><input className="fc" placeholder="0012345678901" value={f.acc} onChange={e=>sf2(p=>({...p,acc:e.target.value}))}/></div>
        </div>
        <div className="fg fg2">
          <div className="fgp"><label className="flab">Join Date</label><input className="fc" type="date" value={f.joinDate} onChange={e=>sf2(p=>({...p,joinDate:e.target.value}))}/></div>
          <div className="fgp"><label className="flab">Status</label>
            <select className="fc" value={f.status} onChange={e=>sf2(p=>({...p,status:e.target.value}))}>
              {["Active","Inactive","On Leave"].map(s=><option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){alert("Name required");return;} onSave(f);onClose();}}>✓ {isE?"Update":"Add Staff"}</button>
      </div>
    </div></div>);
  };

  const AdvModal=({emp,onClose,onSave})=>{
    const[f,sf2]=useState({date:today(),amount:"",note:"Salary advance",type:"advance"});
    const amt=parseFloat(f.amount)||0;
    const isRepay=f.type==="repayment";
    return(<div className="mov"><div className="mod mod-sm">
      <div className="mh"><span className="mt">💵 Record Advance / Repayment — {emp.name}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div style={{background:"var(--bg)",borderRadius:9,padding:"11px 14px",marginBottom:14}}>
          <div style={{fontWeight:700}}>{emp.name} <span style={{fontSize:11,color:"var(--mu)"}}>{emp.id}</span></div>
          <div style={{fontSize:12,color:"var(--mu)",marginTop:2}}>Gross Salary: <strong>{pkr(emp.salary)}</strong> · Current Advance Balance: <strong style={{color:emp.advance>emp.salary?"var(--rd)":"var(--am)"}}>{pkr(emp.advance)}</strong></div>
        </div>
        <div style={{display:"flex",gap:0,marginBottom:12,borderRadius:7,overflow:"hidden",border:"1.5px solid #E2E8F0"}}>
          {[["advance","💵 Give Advance","#D97706"],["repayment","↩ Repayment","#166534"]].map(([t,l,c])=>(
            <button key={t} type="button" onClick={()=>sf2(p=>({...p,type:t}))} style={{flex:1,padding:"7px 0",fontSize:11,fontWeight:700,cursor:"pointer",border:"none",
              background:f.type===t?c:"#F8FAFC",color:f.type===t?"#fff":"#64748B"}}>{l}</button>
          ))}
        </div>
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Date</label><input className="fc" type="date" value={f.date} onChange={e=>sf2(p=>({...p,date:e.target.value}))}/></div>
          <div className="fgp" style={{gridColumn:"span 2"}}><label className="flab">Amount (Rs) *</label><input className="fc" type="number" placeholder="10000" value={f.amount} onChange={e=>sf2(p=>({...p,amount:e.target.value}))}/></div>
        </div>
        <div className="fgp"><label className="flab">Note / Description</label><input className="fc" value={f.note} onChange={e=>sf2(p=>({...p,note:e.target.value}))}/></div>
        {amt>0&&<div style={{marginTop:11,padding:"9px 13px",background:isRepay?"#F0FDF4":"#FFFBEB",border:`1px solid ${isRepay?"#86EFAC":"#FDE68A"}`,borderRadius:8,fontSize:13}}>
          {isRepay?"✅ Repayment — New balance: ":"💵 New advance total: "}<strong style={{color:isRepay?"#166534":"var(--am)"}}>{pkr(Math.max(0,emp.advance+(isRepay?-amt:amt)))}</strong>
          {!isRepay&&emp.advance+amt>emp.salary&&<span style={{color:"var(--rd)",fontSize:11,marginLeft:8}}>⚠️ Exceeds monthly salary!</span>}
        </div>}
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-am" onClick={()=>{if(!amt){alert("Enter amount");return;} onSave(f);onClose();}}>{isRepay?"↩ Record Repayment":"💵 Record Advance"}</button>
      </div>
    </div></div>);
  };

  const ProcessPayroll=({onClose})=>{
    const month=new Date().toLocaleString("en",{month:"long",year:"numeric"});
    const rows=staff.filter(e=>e.status==="Active").map(e=>{
      const gross=e.salary||0;
      const other=e.deduction||0;
      const advBal=e.advance||0;
      const maxAdv=Math.max(0,gross-other);
      const advanceDeducted=Math.min(advBal,maxAdv);
      const netPay=Math.max(0,gross-other-advanceDeducted);
      return {...e,gross,other,advanceDeducted,netPay};
    });
    const gross=rows.reduce((s,e)=>s+e.gross,0);
    const advTot=rows.reduce((s,e)=>s+e.advanceDeducted,0);
    const otherTot=rows.reduce((s,e)=>s+e.other,0);
    const net=rows.reduce((s,e)=>s+e.netPay,0);
    return(<div className="mov"><div className="mod mod-lg">
      <div className="mh"><span className="mt">⚙️ Process Payroll — {month}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="ss mb14">
          {[["Staff",""+rows.length],["Gross Payroll",pkr(gross),"var(--nv)"],["Advance Ded.",pkr(advTot),"var(--am)"],["Net Payroll",pkr(net),"var(--gn)"]].map(([l,v,c],i)=>(
            <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:c||"var(--nv)"}}>{v}</div></div>
          ))}
        </div>
        <div style={{fontSize:11,color:"var(--mu)",marginBottom:10,background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:8,padding:"8px 11px"}}>
          Advances are deducted from net pay and cleared on confirm. A Salaries expense is posted to Cash Flow automatically.
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>Emp ID</th><th>Name</th><th>Position</th><th style={{textAlign:"right"}}>Gross Salary</th><th style={{textAlign:"right"}}>Advance Ded.</th><th style={{textAlign:"right"}}>Other Ded.</th><th style={{textAlign:"right"}}>Net Pay</th><th>Bank</th></tr></thead>
            <tbody>
              {rows.map(e=>(
                <tr key={e.id}>
                  <td style={{fontFamily:"monospace",fontSize:11,color:"var(--mu)"}}>{e.id}</td>
                  <td className="fw7">{e.name}</td><td className="c-mu">{e.pos}</td>
                  <td className="c-nv fw7" style={{textAlign:"right"}}>{pkr(e.gross)}</td>
                  <td style={{textAlign:"right",color:"var(--am)",fontWeight:700}}>{e.advanceDeducted?pkr(e.advanceDeducted):"—"}</td>
                  <td style={{textAlign:"right",color:"var(--mu)"}}>{e.other?pkr(e.other):"—"}</td>
                  <td style={{textAlign:"right",fontWeight:800,color:"var(--gn)"}}>{pkr(e.netPay)}</td>
                  <td className="c-mu" style={{fontSize:11}}>{e.bank||"Cash"}</td>
                </tr>
              ))}
              <tr style={{background:"var(--nv)",color:"#fff"}}>
                <td colSpan={3} style={{padding:"10px 13px",fontWeight:700,color:"#fff"}}>TOTAL</td>
                <td style={{textAlign:"right",fontWeight:800,color:"#F59E0B",padding:"10px 13px"}}>{pkr(gross)}</td>
                <td style={{textAlign:"right",color:"#FCA5A5",fontWeight:700,padding:"10px 13px"}}>{pkr(advTot)}</td>
                <td style={{textAlign:"right",color:"#FCA5A5",padding:"10px 13px"}}>{pkr(otherTot)}</td>
                <td style={{textAlign:"right",fontWeight:800,color:"#86EFAC",padding:"10px 13px"}}>{pkr(net)}</td>
                <td style={{padding:"10px 13px"}}/>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="mft">
        <button className="btn b-o b-sm" onClick={()=>{
          printHTML(`<table><thead><tr><th>Emp ID</th><th>Name</th><th>Position</th><th class="r">Gross</th><th class="r">Advance Ded.</th><th class="r">Other Ded.</th><th class="r">Net Pay</th><th>Bank</th></tr></thead><tbody>
          ${rows.map(e=>`<tr><td>${e.id}</td><td><strong>${e.name}</strong></td><td>${e.pos||""}</td><td class="r">${pkr(e.gross)}</td><td class="r am">${e.advanceDeducted?pkr(e.advanceDeducted):"—"}</td><td class="r">${e.other?pkr(e.other):"—"}</td><td class="r gn"><strong>${pkr(e.netPay)}</strong></td><td>${e.bank||"Cash"}</td></tr>`).join("")}
          <tr class="tot"><td colspan="3">TOTAL</td><td class="r">${pkr(gross)}</td><td class="r">${pkr(advTot)}</td><td class="r">${pkr(otherTot)}</td><td class="r">${pkr(net)}</td><td/></tr></tbody></table>`,
          `Payroll Sheet — ${month}`,'landscape');
          toast("Payroll sheet opened for printing!");
        }}>🖨 Print Payroll Sheet</button>
        <button className="btn b-o b-sm" onClick={()=>{
          downloadCSV([["Emp ID","Name","Position","Gross Salary","Advance Deduction","Other Deduction","Net Pay","Bank","Account"],...rows.map(e=>[e.id,e.name,e.pos,e.gross,e.advanceDeducted,e.other,e.netPay,e.bank||"",e.acc||""])],"PGT_Payroll_"+month.replace(/ /g,"_")+".csv");
          toast("Payroll exported to Excel!");
        }}>⬇ Export Excel</button>
        <button className="btn b-g" onClick={async()=>{
          try {
            const r = await API.processPayroll({month,date:today()});
            const run = r?.data || {id:uid(),month,date:today(),gross,advances:advTot,net,paid:net,status:"Paid"};
            sh(p=>[run,...p]);
            // Refresh staff so advance balances reflect payroll deductions
            ss(prev => prev.map(e => {
              const row = rows.find(r => r.id === e.id);
              if (!row || !row.advanceDeducted) return e;
              return {...e, advance: Math.max(0, (e.advance||0) - row.advanceDeducted)};
            }));
            toast("✅ Payroll processed: "+pkr(run.net ?? net)+" for "+month+" — advances cleared & cash posted");
          } catch(e) {
            toast("Error: "+e.message);
            return;
          }
          onClose();
        }}>✓ Confirm & Process Payroll</button>
      </div>
    </div></div>);
  };

  return (
    <div>
      <div className="kg">
        {[
          {em:"👥",l:"Total Staff",v:staff.length,d:`${staff.filter(e=>e.status==="Active").length} active`,ib:"#BFDBFE",kb:"#EFF6FF"},
          {em:"💵",l:"Total Advances",v:pkr(totalAdv),d:`${highAdv} exceed monthly salary`,ib:"#FED7AA",kb:"#FFF7ED"},
          {em:"💰",l:"Monthly Payroll",v:pkr(totalSalary),d:`Net: ${pkr(totalSalary-totalDed)}`,ib:"#BBF7D0",kb:"#F0FDF4"},
          {em:"⚠️",l:"High Advances",v:highAdv,d:"Above salary limit",ib:"#FECACA",kb:"#FEF2F2"},
        ].map((k,i)=>(
          <div key={i} className="kc" style={{background:k.kb}}>
            <div className="ki" style={{background:k.ib}}>{k.em}</div>
            <div className="kv">{k.v}</div><div className="kl">{k.l}</div><div className="kd">{k.d}</div>
          </div>
        ))}
      </div>

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <div className="tabs" style={{marginBottom:0,borderBottom:"none"}}>
          <button className={`tab ${tab==="staff"?"on":""}`} onClick={()=>st("staff")}>👥 Staff Management</button>
          <button className={`tab ${tab==="history"?"on":""}`} onClick={()=>st("history")}>📋 Payroll History</button>
        </div>
        <div style={{display:"flex",gap:8}}>
          {tab==="staff"&&<><Srch v={q} oc={sq} ph="Search by name, ID, position…"/>{!addOnly&&<button className="btn b-o" onClick={()=>{sES(null);sm("staff");}}>➕ Add Staff</button>}</>}
          {!addOnly&&<button className="btn b-am" onClick={()=>sPM(true)}>⚙️ Process Payroll</button>}
        </div>
      </div>

      {tab==="staff"&&(
        <div className="card">
          <div className="tw">
            <table>
              <thead><tr><th>Employee</th><th>Position</th><th>Dept</th><th style={{textAlign:"right"}}>Gross Salary</th><th style={{textAlign:"right"}}>Advance Balance</th><th style={{textAlign:"right"}}>Monthly Deduction</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {list.map(e=>{
                  const highA=e.advance>e.salary;
                  return(<tr key={e.id}>
                    <td>
                      <div style={{display:"flex",alignItems:"center",gap:9}}>
                        {highA&&<span style={{fontSize:13}}>⚠️</span>}
                        <div>
                          <div style={{fontWeight:700,fontSize:13}}>{e.name}</div>
                          <div style={{fontSize:11,color:"var(--mu)",fontFamily:"monospace"}}>{e.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>{e.pos}</td>
                    <td><span style={{fontSize:10,background:"var(--bg)",padding:"2px 8px",borderRadius:5,fontWeight:700,color:"var(--mu)"}}>{e.dept}</span></td>
                    <td style={{textAlign:"right",fontWeight:700,color:"var(--nv)"}}>{pkr(e.salary)}</td>
                    <td style={{textAlign:"right"}}>
                      <span className={highA?"adv-warn":"adv-ok"}>{pkr(e.advance)}</span>
                    </td>
                    <td style={{textAlign:"right",fontWeight:600,color:e.deduction?"var(--rd)":"var(--mu)"}}>{e.deduction?pkr(e.deduction):"—"}</td>
                    <td><span style={{fontSize:11,background:e.status==="Active"?"#F0FDF4":"#FEF2F2",color:e.status==="Active"?"var(--gn)":"var(--rd)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{e.status}</span></td>
                    <td><div style={{display:"flex",gap:4}}>
                      {!addOnly&&<button className="btn b-o b-xs" title="View Details" onClick={()=>{sES(e);sm("staff");}}>📄</button>}
                      {!addOnly&&<button className="btn b-am b-xs" title="Record Advance" onClick={()=>sAM(e)}>💵</button>}
                      <button className="btn b-o b-xs" title="Advance History" onClick={()=>{sAS(e);loadAdvances(e.id);sAD(true);}}>📒</button>
                      {!addOnly&&<button className="btn b-r b-xs" title="Delete" onClick={()=>sd(e.id)}>✕</button>}
                    </div></td>
                  </tr>);
                })}
                {!list.length&&<tr><td colSpan={8} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No staff found</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{padding:"9px 13px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",fontSize:12,color:"var(--mu)"}}>
            <span>{staff.filter(e=>e.status==="Active").length} active · {staff.filter(e=>e.status!=="Active").length} inactive</span>
            <span>Monthly Payroll: <strong style={{color:"var(--nv)"}}>{pkr(totalSalary)}</strong> · Net (after deductions): <strong style={{color:"var(--gn)"}}>{pkr(totalSalary-totalDed)}</strong></span>
          </div>
        </div>
      )}

      {tab==="history"&&(
        <div className="card">
          <div className="ch"><div className="ct">Payroll History</div><button className="btn b-o b-sm" onClick={()=>{
            downloadCSV([["Month","Date Processed","Gross","Deductions","Net","Staff Paid","Status"],...history.map(h=>[h.month,h.date,h.gross,h.advances,h.net,h.paid,h.status])],"PGT_Payroll_History.csv");
            toast("Payroll history exported!");
          }}>⬇ Export CSV</button></div>
          <div className="tw">
            <table>
              <thead><tr><th>Month</th><th>Date Processed</th><th style={{textAlign:"right"}}>Gross Payroll</th><th style={{textAlign:"right"}}>Deductions</th><th style={{textAlign:"right"}}>Net Paid</th><th style={{textAlign:"right"}}>Staff</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {history.map(h=>(
                  <tr key={h.id}>
                    <td className="fw7" style={{color:"var(--nv)"}}>{h.month}</td>
                    <td className="c-mu">{h.date}</td>
                    <td className="c-nv fw7" style={{textAlign:"right"}}>{pkr(h.gross)}</td>
                    <td style={{textAlign:"right",color:"var(--rd)"}}>{pkr(h.advances)}</td>
                    <td style={{textAlign:"right",fontWeight:800,color:"var(--gn)"}}>{pkr(h.net)}</td>
                    <td style={{textAlign:"right"}}>{h.paid}</td>
                    <td><span style={{fontSize:11,background:"#F0FDF4",color:"var(--gn)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{h.status}</span></td>
                    <td><button className="btn b-o b-xs" onClick={()=>{
                      printHTML(`<p style="font-size:13px;margin-bottom:12px">Month: <strong>${h.month}</strong> · Date: ${h.date} · Staff Paid: ${h.paid}</p>
                      <table><thead><tr><th>Description</th><th class="r">Amount</th></tr></thead><tbody>
                      <tr><td>Gross Payroll</td><td class="r">${pkr(h.gross)}</td></tr>
                      <tr><td>Advance Deductions / Deductions</td><td class="r rd">(${pkr(h.advances)})</td></tr>
                      <tr class="tot"><td>NET PAYROLL PAID</td><td class="r gn">${pkr(h.net)}</td></tr></tbody></table>
                      <h3 style="color:#1B2A4A;margin:18px 0 8px;font-size:13px">Staff Advance Balances at Time of Payroll</h3>
                      <table><thead><tr><th>ID</th><th>Name</th><th class="r">Gross</th><th class="r">Advance Bal.</th><th class="r">Deduction</th><th class="r">Net Pay</th></tr></thead><tbody>
                      ${staff.filter(e=>e.status==='Active').map(e=>`<tr><td style="font-family:monospace;font-size:10px">${e.id}</td><td>${e.name}</td><td class="r">${pkr(e.salary)}</td><td class="r" style="color:${(e.advance||0)>0?'#D97706':'#64748B'}">${pkr(e.advance||0)}</td><td class="r" style="color:#DC2626">${e.deduction?'('+pkr(e.deduction)+')':'—'}</td><td class="r" style="color:#166534;font-weight:700">${pkr((e.salary||0)-(e.deduction||0))}</td></tr>`).join('')}
                      </tbody></table>`,
                      `Payroll Summary — ${h.month}`);
                    }}>🖨 Print</button></td>
                  </tr>
                ))}
                {!history.length&&<tr><td colSpan={8} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No payroll history</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal==="staff"&&<StaffForm init={editS} onClose={()=>{sm(null);sES(null);}} onSave={async s=>{try{if(editS){const r=await API.updateStaff(s.id,s);ss(p=>p.map(x=>x.id===s.id?(r.data||s):x));toast("Staff updated: "+s.name);}else{const {id:_ignore,...payload}=s;const r=await API.createStaff(payload);const saved=r.data||s;ss(p=>[...p,saved]);toast("Staff added: "+saved.name+" ("+saved.id+")");}}catch(e){toast("Error: "+e.message);}}}/>}
      {advModal&&<AdvModal emp={advModal} onClose={()=>sAM(null)} onSave={async rec=>{try{
  const r=await API.createAdvance({staffId:advModal.id,date:rec.date,amount:parseFloat(rec.amount),note:rec.note,type:rec.type});
  const delta=rec.type==="repayment"?-Math.abs(parseFloat(rec.amount)):Math.abs(parseFloat(rec.amount));
  ss(p=>p.map(e=>e.id===advModal.id?{...e,advance:Math.max(0,e.advance+delta)}:e));
  toast(rec.type==="repayment"?`↩ Repayment of ${pkr(parseFloat(rec.amount))} recorded for ${advModal.name}`:`💵 ${pkr(parseFloat(rec.amount))} advance recorded for ${advModal.name}`);
}catch(e){toast("Error: "+e.message);}}}/>}
      {payrollModal&&<ProcessPayroll onClose={()=>sPM(false)}/>}
      {del&&<ConfirmDel msg="Remove this staff member?" onYes={async()=>{try{await API.deleteStaff(del);ss(p=>p.filter(x=>x.id!==del));sd(null);toast("Staff removed");}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
      {showAdvDetail&&advStaff&&(
        <div className="mov"><div className="mod mod-lg">
          <div className="mh" style={{background:"linear-gradient(135deg,#D97706,#b45309)"}}>
            <span className="mt" style={{color:"#fff"}}>📒 Advance Ledger — {advStaff.name}</span>
            <MX onClick={()=>{sAD(false);sAS(null);sAH([]);}}/>
          </div>
          <div className="mb">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <div style={{background:"var(--bg)",borderRadius:8,padding:"8px 13px",fontSize:12}}>
                <span>Employee: <strong>{advStaff.name}</strong> · ID: <span style={{fontFamily:"monospace"}}>{advStaff.id}</span></span>
                <span style={{marginLeft:16}}>Salary: <strong>{pkr(advStaff.salary)}</strong></span>
                <span style={{marginLeft:16}}>Current Balance: <strong style={{color:advStaff.advance>advStaff.salary?"var(--rd)":"var(--am)"}}>{pkr(advStaff.advance)}</strong></span>
              </div>
              {!addOnly&&<button className="btn b-am b-sm" onClick={()=>sAM(advStaff)}>+ New Entry</button>}
            </div>
            <div className="tw"><table>
              <thead><tr><th>#</th><th>Date</th><th>Type</th><th>Note</th><th style={{textAlign:"right"}}>Amount</th><th>Actions</th></tr></thead>
              <tbody>
                {advHistory.map((rec,i)=>(
                  <tr key={rec.id}>
                    <td style={{fontSize:10,color:"var(--mu)"}}>{i+1}</td>
                    <td>{rec.date}</td>
                    <td><span style={{fontSize:11,fontWeight:700,background:rec.type==="repayment"?"#F0FDF4":"#FFFBEB",color:rec.type==="repayment"?"#166534":"#B45309",padding:"2px 8px",borderRadius:20}}>{rec.type==="repayment"?"↩ Repayment":"💵 Advance"}</span></td>
                    <td style={{color:"var(--mu)"}}>{rec.note||"—"}</td>
                    <td style={{textAlign:"right",fontWeight:700,color:rec.type==="repayment"?"var(--gn)":"var(--am)"}}>{rec.type==="repayment"?"-":""}{pkr(rec.amount)}</td>
                    <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{if(!confirm("Remove this record?"))return;try{
                      await API.deleteAdvance(rec.id);
                      sAH(p=>p.filter(x=>x.id!==rec.id));
                      const delta=rec.type==="repayment"?Math.abs(rec.amount):-Math.abs(rec.amount);
                      ss(p=>p.map(e=>e.id===advStaff.id?{...e,advance:Math.max(0,e.advance+delta)}:e));
                      toast("Record removed");
                    }catch(e){toast("Error: "+e.message);}}}>✕</button>}</td>
                  </tr>
                ))}
                {!advHistory.length&&<tr><td colSpan={6} style={{textAlign:"center",padding:24,color:"var(--mu)"}}>No advance records found</td></tr>}
              </tbody>
            </table></div>
          </div>
          <div className="mft"><button className="btn b-o" onClick={()=>{sAD(false);sAS(null);sAH([]);}}>Close</button></div>
        </div></div>
      )}
    </div>
  );
};

// ─── REPORTS PAGE ──────────────────────────────────────────────

function buildLH(title, kpis=[]) {
  return `<div class="lh">
    <div class="lh-top">
      <div class="lh-logo">
        <div class="lh-icon">🚛</div>
        <div class="lh-co"><div class="lh-name">${CO.name}</div><div class="lh-sub">NTN: ${CO.ntn} &nbsp;·&nbsp; ${CO.phone} &nbsp;·&nbsp; ${CO.email}</div></div>
      </div>
      ${kpis.length?`<div class="lh-kpi">${kpis.map(k=>`<div class="kpi-b"><div class="kpi-l">${k.l}</div><div class="kpi-v">${k.v}</div></div>`).join('')}</div>`:''}
    </div>
    <div class="lh-bar"><span class="lh-rtitle">${title}</span><span class="lh-rdate">Generated: ${fmtDate(today())}</span></div>
    <div class="lh-addr"><span>📍 ${CO.address}</span><span style="margin-left:18px">🏦 ${CO.bankName} &nbsp;·&nbsp; Acct: <strong>${CO.bankAccount}</strong> &nbsp;·&nbsp; ${CO.bankNum}</span></div>
  </div>`;
}

const ReportsPage = ({trips: recentTrips,clients,vendors,fleet,staff,expenses,payroll,toast}) => {
  const [trips, setReportTrips] = useState(recentTrips);
  useEffect(() => {
    let live = true;
    API.fetchTrips({ all: '1' }).then(r => { if (live) setReportTrips(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const [downloading,setDownloading] = useState(false);
  const [selClient,setSelClient]     = useState('');
  const [selVendor,setSelVendor]     = useState('');
  // ── Date / Period filters ──
  const [rProv,setRProv]= useState(''); // Province filter
  const [rMo,setRMo]   = useState('');  // YYYY-MM
  const [rYr,setRYr]   = useState('');  // YYYY
  const [rFrom,setRFrom]= useState(''); // YYYY-MM-DD
  const [rTo,setRTo]   = useState('');  // YYYY-MM-DD

  // filtered trips — used by ALL report functions
  const fTrips = trips.filter(t=>{
    if(rFrom  && t.date < rFrom) return false;
    if(rTo    && t.date > rTo  ) return false;
    if(rMo    && t.date?.slice(0,7) !== rMo) return false;
    if(rYr    && t.date?.slice(0,4) !== rYr) return false;
    if(rProv  && (t.province||'Punjab') !== rProv) return false;
    return true;
  });
  const hasFilter = !!(rMo||rYr||rFrom||rTo||rProv);
  const PERIOD_LBL = (rProv?rProv+' · ':'') + (rFrom&&rTo ? `${rFrom} → ${rTo}`
    : rMo ? (()=>{const[y,m]=rMo.split('-');return ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m]+' '+y;})()
    : rYr ? `Year ${rYr}` : 'All Time');

  const totRecv  = clients.reduce((s,c)=>s+(c.balance||0),0);
  const totPay   = vendors.reduce((s,v)=>s+(v.balance||0),0);
  const totRev   = fTrips.reduce((s,t)=>s+(t.cFreight||0),0);
  const totProf  = fTrips.reduce((s,t)=>s+(t.profit||0),0);
  const live     = fTrips.filter(t=>t.status==='In Transit').length;

  const doFullExcel = async () => {
    setDownloading(true);
    try {
      const fn = downloadFullExcel({trips,clients,vendors,fleet,staff,expenses:expenses||[],payroll:payroll||[]});
      toast('📥 Full Excel downloaded: '+fn);
    } catch(e) {
      toast('❌ Excel export error: '+e.message);
      console.error('Excel error:', e);
    } finally {
      setDownloading(false);
    }
  };

  // ── PRINT FUNCTIONS ─────────────────────────────────────────

  const printPartiesBalance = () => {
    const body = `
      ${buildLH('PARTIES BALANCE REPORT — RECEIVABLE ACCOUNTS',[
        {l:'Total Receivable',v:pkr(totRecv)},
        {l:'Active Clients',v:clients.filter(c=>c.balance>0).length},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${clients.length}</div><div class="kpil">Total Clients</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(totRecv)}</div><div class="kpil">Total Receivable</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${clients.filter(c=>c.balance>0).length}</div><div class="kpil">With Balance</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${clients.filter(c=>c.creditDays>45).length}</div><div class="kpil">Long-Term Credit</div></div>
      </div>
      <div class="tw"><table><thead><tr><th>#</th><th>Client Name</th><th>Contact</th><th>Phone</th><th>Credit Days</th><th class="r">Opening Bal.</th><th class="r">Total Trips</th><th class="r">Total Billed</th><th class="r">Outstanding</th></tr></thead><tbody>
      ${clients.map((c,i)=>{const ct=fTrips.filter(t=>t.client===c.name);const cb=ct.reduce((s,t)=>s+(t.cFreight||0),0);return`<tr><td>${i+1}</td><td class="nv">${c.name}</td><td>${c.contact||'—'}</td><td style="font-family:monospace;font-size:10px">${c.phone||'—'}</td><td style="text-align:center">${c.creditDays}</td><td class="r">${pkr(c.ob)}</td><td class="r">${ct.length}</td><td class="r nv">${pkr(cb)}</td><td class="r"><strong style="color:${c.balance>0?'#1B2A4A':c.balance<0?'#DC2626':'#64748B'};font-size:13px">${pkr(c.balance)}</strong></td></tr>`;}).join('')}
      <tr class="tot"><td colspan="8" class="r">TOTAL RECEIVABLE</td><td class="r am">${pkr(totRecv)}</td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Parties Balance Report','landscape');
    toast('Parties report opened!');
  };

  const printBrokersPayable = () => {
    const body = `
      ${buildLH('BROKERS & VENDORS — PAYABLE ACCOUNTS',[
        {l:'Total Payable',v:pkr(totPay)},
        {l:'Active Vendors',v:vendors.filter(v=>v.balance>0).length},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${vendors.length}</div><div class="kpil">Total Vendors</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(totPay)}</div><div class="kpil">Total Payable</div></div>
        <div class="kpic"><div class="kpiv">${vendors.filter(v=>v.type==='broker').length}</div><div class="kpil">Brokers</div></div>
        <div class="kpic"><div class="kpiv">${vendors.filter(v=>v.type==='transporter').length}</div><div class="kpil">Transporters</div></div>
      </div>
      <div class="tw"><table><thead><tr><th>#</th><th>Vendor / Broker</th><th>Type</th><th>Phone</th><th>Bank</th><th class="r">Trips Assigned</th><th class="r">Total Paid</th><th class="r">Outstanding Payable</th></tr></thead><tbody>
      ${vendors.map((v,i)=>{const vt=fTrips.filter(t=>t.broker===v.name);const vf=vt.reduce((s,t)=>s+(t.vFreight||0),0);return`<tr><td>${i+1}</td><td class="nv">${v.name}</td><td>${v.type||'broker'}</td><td style="font-family:monospace;font-size:10px">${v.phone||'—'}</td><td>${v.bank||'—'}</td><td class="r">${vt.length}</td><td class="r">${pkr(vf)}</td><td class="r"><strong class="rd" style="font-size:13px">${pkr(v.balance)}</strong></td></tr>`;}).join('')}
      <tr class="tot"><td colspan="7" class="r">TOTAL PAYABLE</td><td class="r am">${pkr(totPay)}</td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Brokers Payable Report','landscape');
    toast('Brokers report opened!');
  };

  const printLogBook = () => {
    const body = `
      ${buildLH('LOG BOOK — COMPLETE TRIP REGISTER',[
        {l:'Total Revenue',v:pkr(totRev)},
        {l:'Net Profit',v:pkr(totProf)},
        {l:'Live Trips',v:live},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${fTrips.length}</div><div class="kpil">Total Trips</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(totRev)}</div><div class="kpil">Total Revenue</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(totProf)}</div><div class="kpil">Net Profit</div></div>
        <div class="kpic"><div class="kpiv">${totRev>0?((totProf/totRev)*100).toFixed(1):0}%</div><div class="kpil">Profit Margin</div></div>
      </div>
      <div style="background:#FEF3C7;border:1px solid #FDE68A;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:10px;color:#92400E">
        ℹ️ <strong>Halting Charges</strong> are paid by vehicle owners — not deducted from PGT profit. &nbsp;|&nbsp;
        <strong>Profit Formula:</strong> Client Freight + Weight Station − Vendor Freight + Munshiyana  (Local/Shift &amp; Halting = pass-through)
      </div>
      <div class="tw"><table><thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Broker</th><th>Builty</th><th>Product</th><th>Route</th><th>Province</th><th class="r">Wt(T)</th><th class="r">Mode</th><th class="r">Co.Freight</th><th class="r">V.Freight</th><th class="r">Munsh.</th><th class="r">L/Shift</th><th class="r">Halting⚠</th><th class="r">Profit</th><th>Status</th></tr></thead><tbody>
      ${trips.map((t,i)=>`<tr><td style="color:#94A3B8;font-size:10px">${i+1}</td><td style="color:#64748B;font-size:10px">${t.date}</td><td class="nv">${t.vehicle}</td><td style="max-width:100px;overflow:hidden;text-overflow:ellipsis">${t.client.split(',')[0]}</td><td style="font-size:10px;color:#64748B;max-width:70px;overflow:hidden;text-overflow:ellipsis">${(t.broker||'').split(' ').slice(0,2).join(' ')}</td><td style="font-family:monospace;font-size:10px">${t.builty||'—'}</td><td>${t.product}</td><td style="font-size:10px;color:#64748B;max-width:110px;overflow:hidden;text-overflow:ellipsis">${t.route}</td><td style="text-align:center"><span style="font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:8px;background:${t.province==='Karachi'?'#FEF2F2':t.province==='Punjab'?'#EFF6FF':'#F3F4F6'};color:${t.province==='Karachi'?'#DC2626':t.province==='Punjab'?'#1D4ED8':'#6B7280'}">${t.province||'Punjab'}</span></td><td class="r">${t.weight||'—'}</td><td style="font-size:9px;color:#1D4ED8;text-align:center">${t.freightMode==='perTon'?'Per Ton':'Lump Sum'}</td><td class="r nv">${pkr(t.cFreight)}</td><td class="r" style="color:#64748B">${pkr(t.vFreight)}</td><td class="r" style="color:#166534">${pkr(t.munshiyana)}</td><td class="r" style="color:#64748B">${pkr(t.localShift)}</td><td class="r" style="color:#B45309;font-size:10px">${(t.haltingCharges||0)>0?pkr(t.haltingCharges):'—'}</td><td class="r ${(t.profit||0)>=0?'gn':'rd'}">${pkr(t.profit)}</td><td><span style="background:${(({Booked:'#EFF6FF',Paid:'#ECFDF5','In Transit':'#FFFBEB',Delivered:'#F0FDF4',Invoiced:'#F5F3FF'})[t.status]||'#F1F5F9')};color:${(({Booked:'#1D4ED8',Paid:'#065F46','In Transit':'#B45309',Delivered:'#15803D',Invoiced:'#6D28D9'})[t.status]||'#64748B')};padding:2px 7px;border-radius:20px;font-size:9.5px;font-weight:700">${t.status}</span></td></tr>`).join('')}
      <tr class="tot"><td colspan="11" class="r">TOTALS</td><td class="r am">${pkr(totRev)}</td><td colspan="3"></td><td class="r" style="color:#FDE68A">${pkr(fTrips.reduce((s,t)=>s+(t.haltingCharges||0),0))}</td><td class="r gn">${pkr(totProf)}</td><td></td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Log Book','landscape');
    toast('Log Book opened!');
  };

  const printClientLedger = () => {
    const cl = clients.find(c=>c.name===selClient)||clients[0];
    if(!cl){toast('Select a client first');return;}
    const clTrips = fTrips.filter(t=>t.client===cl.name);
    const body = `
      ${buildLH(`ACCOUNT LEDGER — ${cl.name.toUpperCase()}`,[
        {l:'Outstanding',v:pkr(cl.balance)},
        {l:'Credit Days',v:cl.creditDays},
        {l:'Total Trips',v:clTrips.length},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${clTrips.length}</div><div class="kpil">Total Trips</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(cl.ob)}</div><div class="kpil">Opening Balance</div></div>
        <div class="kpic" style="border-color:#1B2A4A"><div class="kpiv">${pkr(clTrips.reduce((s,t)=>s+(t.cFreight||0),0))}</div><div class="kpil">Total Billed</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(cl.balance)}</div><div class="kpil">Outstanding</div></div>
      </div>
      <div class="led-hdr">
        <div>
          <div class="led-party">📒 ${cl.name}</div>
          <div style="font-size:10px;color:#94A3B8;margin-top:3px">${cl.phone||''} ${cl.contact?'· '+cl.contact:''}</div>
        </div>
        <div class="led-bal"><div class="led-bl">Outstanding Balance</div><div class="led-bv">${pkr(cl.balance)}</div></div>
      </div>
      <div class="tw"><table><thead><tr><th>Date</th><th>Voucher #</th><th>Description</th><th class="r">Debit (Rs)</th><th class="r">Credit (Rs)</th><th class="r">Running Balance</th></tr></thead><tbody>
      ${(()=>{
        // Build real ledger from trips + payments (no hardcoded data)
        let runBal = cl.ob||0;
        const rows = [];
        if(cl.ob>0) rows.push({date:'',vno:'OB',desc:'Opening Balance',debit:cl.ob,credit:0,balance:runBal});
        // All billed trips sorted by date
        clTrips.filter(t=>['Delivered','Invoiced','Paid'].includes(t.status))
          .sort((a,b)=>a.date.localeCompare(b.date))
          .forEach(t=>{
            const halt  = (t.clientHalting||0);
            const wsc   = t.weightStationCharges||0;
            const baseAmt = (t.cFreight||0) + halt + wsc;
            const isGST  = t.isGSTInvoice||false;
            const totalDebit = isGST && t.invoiceTotal ? t.invoiceTotal : baseAmt;
            runBal += totalDebit;
            let descParts = [t.vehicle, t.product, t.route];
            if(wsc>0) descParts.push(`WSC: ${pkr(wsc)}`);
            if(halt>0) descParts.push(`Halt: ${pkr(halt)}`);
            let gstBreakdown = '';
            if(isGST && t.invoiceTotal){
              const tInv = (baseAmt||0)+(t.gstAmount||0);
              gstBreakdown = ` | SubTotal: ${pkr(baseAmt)} + GST(${t.gstPct}%): +${pkr(t.gstAmount||0)} = Total: ${pkr(tInv)} − Tax(6%): −${pkr(t.incomeTax||0)}${t.gstDeduction>0?' − GSTDed(20%): −'+pkr(t.gstDeduction):''} = Net: ${pkr(t.invoiceTotal)}`;
            }
            rows.push({date:t.date, vno:'INV-'+(t.builty||t.id),
              desc:descParts.join(' · ')+gstBreakdown+' ['+t.status+']',
              debit:totalDebit, freightOnly:t.cFreight||0, halting:halt, wsc,
              isGST, gstAmount:t.gstAmount||0, incomeTax:t.incomeTax||0,
              invoiceTotal:t.invoiceTotal||0, baseAmt,
              credit:0, balance:runBal});
          });
        // Manual payments
        (cl._payments||[]).sort((a,b)=>a.date.localeCompare(b.date))
          .forEach(p=>{runBal-=p.amount||0;rows.push({date:p.date,vno:'REC-'+p.id,desc:'Payment received · '+(p.method||'Bank Transfer')+(p.ref?' ('+p.ref+')':''),debit:0,credit:p.amount,balance:runBal});});
        return rows;
      })()
      .map(l=>`<tr><td>${l.date||'—'}</td><td style="font-family:monospace;font-size:10px">${l.vno}</td><td>${l.desc}</td><td class="r ${l.debit>0?'nv':''}">${l.debit>0?pkr(l.debit):'—'}${l.isGST&&l.invoiceTotal>0?`<div style="font-size:8px;margin-top:2px;padding:2px 4px;background:#EFF6FF;border-radius:3px"><span style="color:#64748B">Base: ${pkr(l.baseAmt)}</span> <span style="color:#166534">+GST: +${pkr(l.gstAmount)}</span> <span style="color:#DC2626">−Tax: −${pkr(l.incomeTax)}</span></div>`:(l.halting>0||l.wsc>0)?`<div style="font-size:8px;color:#64748B;margin-top:1px">Freight: ${pkr(l.freightOnly)}${l.wsc>0?' + WSC: '+pkr(l.wsc):''}${l.halting>0?' + Halt: '+pkr(l.halting):''}</div>`:''}</td><td class="r ${l.credit>0?'gn':''}">${l.credit>0?pkr(l.credit):'—'}</td><td class="r" style="font-family:'Sora',sans-serif;font-weight:700;color:#1B2A4A">${pkr(l.balance)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5" class="r">CLOSING BALANCE</td><td class="r am" style="font-size:14px">${pkr(cl.balance)}</td></tr></tbody></table></div>
      <div style="margin-top:12px;padding:9px 13px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:7px;font-size:10px;color:#1e40af">
        🏦 <strong>Payment to PGT:</strong> ${CO.bankName} &nbsp;·&nbsp; Account: <strong>${CO.bankAccount}</strong> &nbsp;·&nbsp; Acc# <strong>${CO.bankNum}</strong>
      </div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,`Ledger — ${cl.name}`,'landscape');
    toast('Client ledger opened!');
  };

  const printVendorLedger = () => {
    const vn = vendors.find(v=>v.name===selVendor)||vendors[0];
    if(!vn){toast('Select a vendor first');return;}
    // Use ALL trips for full ledger — payments must match full billing history
    const entries    = buildVendorLedger(vn, trips, vn._payments||[]);
    const vTrips     = trips.filter(t=>t.broker===vn.name);
    const totFreight = vTrips.reduce((s,t)=>s+(t.vFreight||0),0);
    const totHalting = vTrips.reduce((s,t)=>s+(t.vendorHalting||0),0);
    const totVWSC    = vTrips.reduce((s,t)=>s+(t.vendorWeightStation||0),0);
    const totMu      = vTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
    const totPaid    = (vn._payments||[]).reduce((s,p)=>s+(p.amount||0),0);
    const totDebit   = totFreight + totHalting + totVWSC - totMu;
    const body = `
      ${buildLH(`VENDOR LEDGER — ${vn.name.toUpperCase()}`,[
        {l:'Total Payable',v:pkr(totDebit)},
        {l:'Total Paid',v:pkr(totPaid)},
        {l:'Balance Due',v:pkr(vn.balance)},
        {l:'Trips',v:vTrips.length},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${vTrips.length}</div><div class="kpil">Total Trips</div></div>
        <div class="kpic" style="border-color:#B45309"><div class="kpiv" style="color:#B45309">${pkr(totDebit)}</div><div class="kpil">Total Payable</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(totPaid)}</div><div class="kpil">Total Paid</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(vn.balance)}</div><div class="kpil">Balance Due</div></div>
      </div>
      <div class="led-hdr">
        <div>
          <div class="led-party">🏠 ${vn.name}</div>
          <div style="font-size:10px;color:#94A3B8;margin-top:3px">${vn.phone||''} ${vn.bank?'· Bank: '+vn.bank:''}</div>
        </div>
        <div class="led-bal"><div class="led-bl">Balance Due</div><div class="led-bv" style="color:#FCA5A5">${pkr(vn.balance)}</div></div>
      </div>
      <div class="tw"><table>
        <thead><tr>
          <th>#</th><th>Date</th><th>Voucher No.</th><th>Description</th>
          <th class="r" style="color:#DC2626">Debit (Payable)</th>
          <th class="r" style="color:#166534">Credit (Paid)</th>
          <th class="r">Balance</th>
        </tr></thead>
        <tbody>
        ${entries.map((e,i)=>{
          const isPay=e.id.startsWith('p-');
          return '<tr style="background:'+(isPay?'#F0FDF4':'#FFFFFF')+'">'
           +'<td style="font-size:10px;color:#94A3B8">'+(i+1)+'</td>'
           +'<td style="font-size:11px;white-space:nowrap">'+e.date+'</td>'
           +'<td style="font-family:monospace;font-size:10px;color:#6B7280">'+e.vno+'</td>'
           +'<td style="font-size:10px">'+e.desc+'</td>'
           +'<td class="r" style="color:#DC2626;font-weight:'+(isPay?400:700)+'">'+(e.debit>0?pkr(e.debit):'—')+'</td>'
           +'<td class="r" style="color:#166534;font-weight:'+(isPay?700:400)+'">'+(e.credit>0?'<strong>'+pkr(e.credit)+'</strong>':'—')+'</td>'
           +'<td class="r" style="font-weight:800;color:'+(e.balance>0?'#DC2626':e.balance<0?'#166534':'#64748B')+'">'+pkr(e.balance)+'</td>'
           +'</tr>';
        }).join('')}
        <tr class="tot">
          <td colspan="4" class="r">TOTALS</td>
          <td class="r" style="color:#DC2626">${pkr(totDebit)}</td>
          <td class="r" style="color:#166534">${pkr(totPaid)}</td>
          <td class="r am" style="font-size:14px;color:${vn.balance>0?'#DC2626':'#166534'}">${pkr(vn.balance)}</td>
        </tr>
        </tbody>
      </table></div>
      <div style="margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:12px 16px;font-size:11px">
          <strong style="color:#166534">✅ Payments Made (${(vn._payments||[]).length})</strong><br/>
          ${(vn._payments||[]).length===0
            ?'<span style="color:#94A3B8">No payments recorded yet</span>'
            :(vn._payments||[]).sort((a,b)=>a.date.localeCompare(b.date)).map(p=>
              '<div style="margin-top:5px;padding:4px 0;border-bottom:1px solid #D1FAE5">'
              +'<span style="font-weight:700">'+p.date+'</span> · '+pkr(p.amount)
              +' · '+(p.method||'Bank Transfer')+' · '+(p.bank||'')+(p.ref?' · Ref: '+p.ref:'')
              +'</div>'
            ).join('')}
        </div>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:12px 16px;font-size:11px">
          <strong>Summary</strong><br/>
          Total Trips: ${vTrips.length} · Total Freight: ${pkr(totFreight)}<br/>
          Total Payable: ${pkr(totDebit)} · Total Paid: ${pkr(totPaid)}<br/>
          <div style="margin-top:8px;font-size:13px;font-weight:800;color:${vn.balance>0?'#DC2626':'#166534'}">
            ${vn.balance>0?'⚠️ Balance Due: '+pkr(vn.balance):'✅ Account Fully Settled'}
          </div>
        </div>
      </div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,`Vendor Ledger — ${vn.name}`,'landscape');
    toast('Vendor ledger opened!');
  };

  const printVendorPaymentSlip = () => {
    const vn = vendors.find(v=>v.name===selVendor)||vendors[0];
    if(!vn){toast('Select a vendor first');return;}
    const vTrips = fTrips.filter(t=>t.broker===vn.name && ['Delivered','Invoiced','Paid'].includes(t.status));
    const totFreight = vTrips.reduce((s,t)=>s+(t.vFreight||0),0);
    const totHalting = vTrips.reduce((s,t)=>s+((t.vendorHalting||0)),0);
    const totMu      = vTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
    const totVWSC    = vTrips.reduce((s,t)=>s+(t.vendorWeightStation||0),0);
    const netPayable = totFreight + totHalting + totVWSC - totMu;
    const body = `
      ${buildLH(`VENDOR PAYMENT ADVICE — ${vn.name.toUpperCase()}`,[
        {l:'Net Payable',v:pkr(netPayable)},
        {l:'Date',v:fmtDate(today())},
      ])}
      <div style="display:flex;justify-content:space-between;margin:14px 0;gap:12px">
        <div style="flex:1;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:13px">
          <div style="font-size:9px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">FROM</div>
          <div style="font-weight:800;font-size:13px;color:#1B2A4A">${CO.name}</div>
          <div style="font-size:10px;color:#64748B;margin-top:3px">${CO.address}</div>
          <div style="font-size:10px;color:#64748B">NTN: ${CO.ntn} &nbsp;·&nbsp; 📞 ${CO.phone}</div>
        </div>
        <div style="flex:1;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:13px">
          <div style="font-size:9px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">PAY TO</div>
          <div style="font-weight:800;font-size:13px;color:#4C1D95">${vn.name}</div>
          <div style="font-size:10px;color:#64748B;margin-top:3px">📞 ${vn.phone||'—'}</div>
          <div style="font-size:10px;color:#64748B">Bank: ${vn.bank||'—'}</div>
          <div style="font-size:10px;color:#64748B">Type: ${vn.type||'broker'}</div>
        </div>
        <div style="flex:1;background:#1B2A4A;border-radius:9px;padding:13px;text-align:right">
          <div style="font-size:9px;font-weight:800;color:#94A3B8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">NET PAYABLE</div>
          <div style="font-family:'Sora',sans-serif;font-size:24px;font-weight:800;color:#F59E0B">${pkr(netPayable)}</div>
          <div style="font-size:10px;color:#94A3B8;margin-top:4px">Trips: ${vTrips.length}</div>
        </div>
      </div>
      <div class="tw"><table><thead><tr>
        <th>#</th><th>Date</th><th>Vehicle</th><th>Builty #</th><th>Product</th><th>Route</th>
        <th class="r">V. Freight</th><th class="r">+ Halting</th><th class="r">+ Wt.Station</th><th class="r">− Munshiyana</th><th class="r">Net Payable</th>
      </tr></thead><tbody>
      ${vTrips.map((t,i)=>{
        const halt = (t.vendorHalting||0);
        const mu   = t.munshiyana||0;
        const net  = (t.vFreight||0) + halt - mu;
        return `<tr>
          <td>${i+1}</td><td>${t.date}</td><td class="nv">${t.vehicle}</td>
          <td style="font-family:monospace;font-size:10px">${t.builty||'—'}</td>
          <td>${t.product}</td><td style="font-size:10px;color:#64748B">${t.route}</td>
          <td class="r rd">${pkr(t.vFreight)}</td>
          <td class="r" style="color:#1D4ED8">${halt>0?'+'+pkr(halt):'—'}</td>
          <td class="r" style="color:#B45309">${mu>0?'−'+pkr(mu):'—'}</td>
          <td class="r" style="font-weight:800;color:#1B2A4A">${pkr(net)}</td>
        </tr>`;
      }).join('')}
      <tr class="tot">
        <td colspan="6" class="r">TOTALS</td>
        <td class="r am">${pkr(totFreight)}</td>
        <td class="r" style="color:#1D4ED8">${totHalting>0?'+'+pkr(totHalting):'—'}</td>
        <td class="r" style="color:#B45309">${totMu>0?'−'+pkr(totMu):'—'}</td>
        <td class="r am" style="font-size:14px">${pkr(netPayable)}</td>
      </tr></tbody></table></div>
      <div style="margin-top:14px;max-width:320px;margin-left:auto;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:14px 18px">
        <div style="font-size:10px;font-weight:800;color:#1B2A4A;margin-bottom:8px;text-transform:uppercase">Payment Summary</div>
        <div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:11px"><span>Vendor Freight</span><span style="font-weight:700">${pkr(totFreight)}</span></div>
        ${totHalting>0?`<div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:11px"><span style="color:#1D4ED8">+ Halting Charges</span><span style="font-weight:700;color:#1D4ED8">+${pkr(totHalting)}</span></div>`:''}
        ${totMu>0?`<div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:11px"><span style="color:#B45309">− Munshiyana</span><span style="font-weight:700;color:#B45309">−${pkr(totMu)}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:8px 10px;background:#1B2A4A;color:#F59E0B;border-radius:7px"><span>NET PAYABLE</span><span>${pkr(netPayable)}</span></div>
      </div>
      <div class="sig-row"><div class="sig"><div class="sig-line">Prepared By</div></div><div class="sig"><div class="sig-line">Authorised By — Finance</div></div><div class="sig"><div class="sig-line">Received By (Vendor)</div></div></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,`Payment Advice — ${vn.name}`,'landscape');
    toast('Vendor payment advice opened!');
  };

  const printPnL = () => {
    const rev=totRev, vc=fTrips.reduce((s,t)=>s+(t.vFreight||0),0);
    const mu=fTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
    const ls=fTrips.reduce((s,t)=>s+(t.localShift||0),0);
    const halt=fTrips.reduce((s,t)=>s+(t.haltingCharges||0),0);
    const wscTotal=fTrips.reduce((s,t)=>s+(t.weightStationCharges||0),0);
    // Profit = Client Freight + Weight Station - Vendor Freight + Munshiyana
    // Local/Shift and Halting are pass-through (client→PGT→vendor, net=0)
    const gross=rev+wscTotal-vc+mu, sal=staff.reduce((s,e)=>s+(e.salary||0),0), net=gross-sal;
    const body = `
      ${buildLH('PROFIT & LOSS STATEMENT',[
        {l:'Gross Revenue',v:pkr(rev)},
        {l:'Net Profit',v:pkr(net)},
        {l:'Margin',v:(rev>0?((net/rev)*100).toFixed(1):0)+'%'},
      ])}
      <div class="kpig">
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(rev)}</div><div class="kpil">Total Revenue</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(vc-mu+ls)}</div><div class="kpil">Net Direct Costs</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(gross)}</div><div class="kpil">Gross Profit</div></div>
        <div class="kpic" style="border-color:#1B2A4A"><div class="kpiv">${pkr(net)}</div><div class="kpil">Net Profit</div></div>
      </div>
      <div style="background:#FEF3C7;border:1px solid #FDE68A;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:10px;color:#92400E">
        ⏱️ <strong>Halting Charges: ${pkr(halt)}</strong> — Paid by vehicle owners, NOT deducted from PGT profit &nbsp;|&nbsp;
        📐 <strong>Formula:</strong> Client Freight + Weight Station − Vendor Freight + Munshiyana = Net Profit &nbsp;|&nbsp; Local/Shift &amp; Halting are pass-through (collected from client, paid to vendor)
      </div>
      <div class="sec-h">📥 INCOME</div>
      <table><thead><tr><th>Description</th><th class="r">Amount (Rs)</th><th class="r">%</th></tr></thead><tbody>
      <tr><td>Client Freight (${fTrips.length} trips)</td><td class="r nv">${pkr(rev)}</td><td class="r">100%</td></tr>
      <tr class="tot"><td>TOTAL INCOME</td><td class="r am">${pkr(rev)}</td><td class="r">100%</td></tr></tbody></table>
      <div class="sec-h">📤 DIRECT COSTS (Vendor Payments)</div>
      <table><thead><tr><th>Description</th><th class="r">Amount (Rs)</th><th class="r">% of Revenue</th></tr></thead><tbody>
      <tr><td>Vendor / Broker Freight (gross)</td><td class="r rd">(${pkr(vc)})</td><td class="r">${rev>0?((vc/rev)*100).toFixed(1):0}%</td></tr>
      <tr><td style="color:#166534">✅ Munshiyana recovered (deducted from vendor)</td><td class="r gn">+${pkr(mu)}</td><td class="r gn">+${rev>0?((mu/rev)*100).toFixed(1):0}%</td></tr>
      <tr><td>Local & Shifting Charges</td><td class="r rd">(${pkr(ls)})</td><td class="r">${rev>0?((ls/rev)*100).toFixed(1):0}%</td></tr>
      <tr style="background:#FEF3C7"><td style="color:#B45309">⏱️ Halting Charges (vehicle owner cost — not PGT)</td><td class="r" style="color:#B45309">${pkr(halt)}</td><td class="r" style="color:#B45309">excluded</td></tr>
      <tr class="tot"><td>GROSS PROFIT</td><td class="r gn">${pkr(gross)}</td><td class="r gn">${rev>0?((gross/rev)*100).toFixed(1):0}%</td></tr></tbody></table>
      <div class="sec-h">📤 INDIRECT COSTS</div>
      <table><thead><tr><th>Description</th><th class="r">Amount (Rs)</th></tr></thead><tbody>
      <tr><td>Staff Salaries (${staff.length} employees)</td><td class="r rd">(${pkr(sal)})</td></tr>
      <tr class="tot" style="background:#0f1c34"><td>NET PROFIT</td><td class="r" style="color:#F59E0B;font-size:15px">${pkr(net)} <span style="font-size:10px;opacity:.8">(${rev>0?((net/rev)*100).toFixed(1):0}% margin)</span></td></tr></tbody></table>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'P&L Statement','landscape');
    toast('P&L statement opened!');
  };

  const printFleet = () => {
    const body = `
      ${buildLH('FLEET STATUS REPORT',[
        {l:'Total Vehicles',v:fleet.length},
        {l:'On Trip',v:fleet.filter(f=>f.status==='On Trip').length},
        {l:'Available',v:fleet.filter(f=>f.status==='Available').length},
      ])}
      <div class="kpig">
        ${[['Total',fleet.length,'#1B2A4A'],['Available',fleet.filter(f=>f.status==='Available').length,'#166534'],['On Trip',fleet.filter(f=>f.status==='On Trip').length,'#D97706'],['Maintenance',fleet.filter(f=>f.status==='Maintenance').length,'#DC2626']].map(([l,v,c])=>`<div class="kpic" style="border-color:${c}"><div class="kpiv" style="color:${c}">${v}</div><div class="kpil">${l}</div></div>`).join('')}
      </div>
      <div class="tw"><table><thead><tr><th>#</th><th>Reg #</th><th>Type</th><th>Year</th><th>Owner</th><th>Broker</th><th class="r">Trips</th><th>Insurance Expiry</th><th>Status</th><th>Notes</th></tr></thead><tbody>
      ${fleet.map((v,i)=>{const vt=fTrips.filter(t=>t.vehicle===v.reg);const insDate=v.ins?new Date(v.ins):null;const insWarn=insDate&&insDate<new Date(Date.now()+60*86400000);return`<tr><td>${i+1}</td><td class="nv">${v.reg}</td><td>${v.type}</td><td>${v.yr||'—'}</td><td>${v.owner}</td><td>${v.broker||'—'}</td><td class="r">${vt.length}</td><td ${insWarn?'class="am"':''}>${v.ins||'—'}${insWarn?' ⚠':''}</td><td><span style="font-weight:700;color:${v.status==='On Trip'?'#B45309':v.status==='Available'?'#166534':v.status==='Maintenance'?'#DC2626':'#64748B'}">${v.status}</span></td><td style="font-size:10px;color:#64748B">${v.notes||''}</td></tr>`}).join('')}
      </tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Fleet Status Report','landscape');
    toast('Fleet report opened!');
  };

  const printStaff = () => {
    const gross=staff.reduce((s,e)=>s+(e.salary||0),0), ded=staff.reduce((s,e)=>s+(e.deduction||0),0), adv=staff.reduce((s,e)=>s+(e.advance||0),0);
    const body = `
      ${buildLH('STAFF & PAYROLL REPORT',[
        {l:'Active Staff',v:staff.filter(e=>e.status==='Active').length},
        {l:'Gross Payroll',v:pkr(gross)},
        {l:'Net Payroll',v:pkr(gross-ded)},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${staff.filter(e=>e.status==='Active').length}</div><div class="kpil">Active Staff</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(gross)}</div><div class="kpil">Monthly Gross</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(adv)}</div><div class="kpil">Total Advances</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(gross-ded)}</div><div class="kpil">Net Payroll</div></div>
      </div>
      <div class="tw"><table><thead><tr><th>ID</th><th>Name</th><th>Position</th><th>Dept</th><th>Phone</th><th class="r">Gross</th><th class="r">Advance Bal.</th><th class="r">Deduction</th><th class="r">Net Pay</th><th>Bank</th><th>Status</th></tr></thead><tbody>
      ${staff.map((e,i)=>`<tr><td style="font-family:monospace;font-size:10px">${e.id}</td><td class="nv">${e.name}</td><td style="font-size:10px">${e.pos||'—'}</td><td style="font-size:10px">${e.dept||'—'}</td><td style="font-family:monospace;font-size:10px">${e.phone||'—'}</td><td class="r nv">${pkr(e.salary)}</td><td class="r ${(e.advance||0)>(e.salary||0)?'rd':'am'}">${pkr(e.advance)}</td><td class="r" style="color:#64748B">${e.deduction?pkr(e.deduction):'—'}</td><td class="r gn">${pkr((e.salary||0)-(e.deduction||0))}</td><td style="font-size:10px">${e.bank||'—'}</td><td style="font-weight:700;color:${e.status==='Active'?'#166534':'#DC2626'}">${e.status}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5" class="r">TOTALS</td><td class="r am">${pkr(gross)}</td><td class="r">${pkr(adv)}</td><td class="r">${pkr(ded)}</td><td class="r gn">${pkr(gross-ded)}</td><td colspan="2"></td></tr></tbody></table></div>
      <h3 style="color:#1B2A4A;margin:20px 0 8px;font-size:13px">Individual Advance Balances</h3>
      <div class="tw"><table><thead><tr><th>ID</th><th>Name</th><th>Position</th><th class="r" style="color:#B45309">Advance Balance</th><th>Note</th></tr></thead><tbody>
      ${staff.filter(e=>(e.advance||0)>0).map(e=>`<tr><td style="font-family:monospace;font-size:10px">${e.id}</td><td class="nv">${e.name}</td><td style="font-size:10px">${e.pos||'—'}</td><td class="r" style="color:${(e.advance||0)>(e.salary||0)?'#DC2626':'#D97706'};font-weight:700">${pkr(e.advance)} ${(e.advance||0)>(e.salary||0)?'⚠️ Exceeds salary':''}</td><td style="font-size:10px;color:#64748B">Outstanding advance — use Advance Ledger for full transaction history</td></tr>`).join('')}
      ${staff.filter(e=>(e.advance||0)>0).length===0?'<tr><td colspan="5" style="text-align:center;padding:14px;color:#64748B">No outstanding advances</td></tr>':''}
      </tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Staff & Payroll Report','landscape');
    toast('Staff report opened!');
  };

  const printExpenses = () => {
    const exp = expenses||[];
    const totIn=exp.filter(e=>e.type==='in').reduce((s,e)=>s+(e.amt||0),0);
    const totOut=exp.filter(e=>e.type==='out').reduce((s,e)=>s+(e.amt||0),0);
    const body = `
      ${buildLH('OFFICE EXPENSES — CASH REGISTER',[
        {l:'Cash In',v:pkr(totIn)},
        {l:'Cash Out',v:pkr(totOut)},
        {l:'Net Balance',v:pkr(totIn-totOut)},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${exp.length}</div><div class="kpil">Total Entries</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(totIn)}</div><div class="kpil">Total Cash In</div></div>
        <div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(totOut)}</div><div class="kpil">Total Cash Out</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(totIn-totOut)}</div><div class="kpil">Closing Balance</div></div>
      </div>
      <div class="tw"><table><thead><tr><th>#</th><th>Date</th><th>Office</th><th>Category</th><th>Description</th><th class="r">Cash In</th><th class="r">Cash Out</th><th class="r">Running Balance</th></tr></thead><tbody>
      ${exp.map((e,i)=>`<tr><td style="color:#94A3B8;font-size:10px">${i+1}</td><td>${e.date}</td><td style="font-weight:700">${e.office||'SWL'}</td><td>${e.cat}</td><td style="color:#64748B">${e.desc}</td><td class="r gn">${e.type==='in'?pkr(e.amt):'—'}</td><td class="r rd">${e.type==='out'?pkr(e.amt):'—'}</td><td class="r nv">${pkr(e.balance||0)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5" class="r">TOTALS</td><td class="r gn">${pkr(totIn)}</td><td class="r rd">${pkr(totOut)}</td><td class="r am">${pkr(totIn-totOut)}</td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Office Expenses Report','landscape');
    toast('Expenses report opened!');
  };

  const printInvoice = async () => {
    const cl = clients.find(c=>c.name===selClient)||clients[0];
    if(!cl){toast('Select a client first');return;}
    const clTrips = fTrips.filter(t=>t.client===cl.name&&t.status==='Invoiced');
    let fbrRows = [];
    let sellerProfile = null;
    try {
      const [inv, sel] = await Promise.all([
        API.fetchInvoices().catch(() => ({ data: [] })),
        API.fetchFbrSeller().catch(() => null),
      ]);
      const ids = new Set(clTrips.map(t => t.id));
      fbrRows = (inv.data || []).filter(r => r.fbrInvoiceNo && ids.has(r.tripId));
      sellerProfile = sel?.data || null;
    } catch { /* the invoice still prints without the FBR block */ }
    const billFrom = {
      name: sellerProfile?.businessName || CO.name,
      ntn: sellerProfile?.ntnCnic || CO.ntn,
      address: sellerProfile?.address || CO.address,
      phone: sellerProfile?.phone || CO.phone,
      email: sellerProfile?.email || CO.email,
      province: sellerProfile?.province || '',
    };

    // Determine if this is a GST invoice — any trip has isGSTInvoice flag
    const isGST   = clTrips.some(t=>t.isGSTInvoice);
    const gstPct  = isGST ? (clTrips.find(t=>t.isGSTInvoice)?.gstPct||16) : 0;
    const ded20   = isGST && clTrips.find(t=>t.isGSTInvoice)?.gstDeduct20;

    // Per-trip totals
    const baseFrt  = clTrips.reduce((s,t)=>s+(t.cFreight||0),0);
    const totalWSC = clTrips.reduce((s,t)=>s+(t.weightStationCharges||0),0);
    const totalCH  = clTrips.reduce((s,t)=>s+((t.clientHalting||0)),0);
    const baseTotal = baseFrt + totalWSC + totalCH;   // subtotal before GST

    // GST calculations on baseTotal
    const gstRaw       = isGST ? Math.round(baseTotal * parseFloat(gstPct) / 100) : 0; // Step 2: full GST
    const totalInvoice = isGST ? baseTotal + gstRaw : baseTotal;                        // Step 3: total incl GST
    const incomeTx     = isGST ? Math.round(totalInvoice * 0.06) : 0;                  // Step 4: 6% on total
    const gstDed20     = isGST && ded20 ? Math.round(gstRaw * 0.20) : 0;               // Step 5: 20% of GST separately
    const grandTotal   = totalInvoice - incomeTx - gstDed20;                            // Step 6: net receivable

    // Has any extra charges?
    const hasExtras = totalWSC > 0 || totalCH > 0;

    // Columns differ for GST vs non-GST
    const gstColSpan = isGST ? 10 : (hasExtras ? 10 : 9);

    const body = `
      ${buildLH(`${isGST?'GST ':''}INVOICE — ${cl.name.toUpperCase()}`,[
        {l:isGST?'Invoice (incl. GST)':'Invoice Total',v:pkr(grandTotal)},
        {l:'Date',v:fmtDate(today())},
      ])}
      ${isGST?`<div style="background:linear-gradient(135deg,#1D4ED8,#2563EB);color:#fff;padding:6px 16px;font-size:10px;font-weight:700;letter-spacing:.5px">
        🧾 GST INVOICE &nbsp;·&nbsp; GST: ${gstPct}%${ded20?' (20% deduction applied)':''} &nbsp;·&nbsp; Income Tax Deducted: 6%
      </div>`:''}
      <div style="display:flex;justify-content:space-between;margin:14px 0;gap:12px">
        <div style="flex:1;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:13px">
          <div style="font-size:9px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">BILL FROM</div>
          <div style="font-weight:800;font-size:13px;color:#1B2A4A">${billFrom.name}</div>
          <div style="font-size:10px;color:#64748B;margin-top:3px">${billFrom.address}${billFrom.province ? ` · ${billFrom.province}` : ''}</div>
          <div style="font-size:10px;color:#64748B">📞 ${billFrom.phone} &nbsp;·&nbsp; ✉ ${billFrom.email}</div>
          <div style="font-size:10px;color:#64748B">NTN / CNIC: ${billFrom.ntn}</div>
        </div>
        <div style="flex:1;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:13px">
          <div style="font-size:9px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">BILL TO</div>
          <div style="font-weight:800;font-size:13px;color:#1B2A4A">${cl.name}</div>
          <div style="font-size:10px;color:#64748B;margin-top:3px">Contact: ${cl.contact||'—'}</div>
          <div style="font-size:10px;color:#64748B">📞 ${cl.phone||'—'}</div>
          <div style="font-size:10px;color:#64748B">${cl.address||''}${cl.buyerProvince ? ` · ${cl.buyerProvince}` : ''}</div>
          <div style="font-size:10px;color:#64748B">NTN / CNIC: ${cl.ntnCnic||'—'} · ${cl.buyerRegistrationType||'registration not set'}</div>
        </div>
        <div style="flex:1;background:#1B2A4A;border-radius:9px;padding:13px;text-align:right">
          <div style="font-size:9px;font-weight:800;color:#94A3B8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">${isGST?'NET RECEIVABLE':'INVOICE TOTAL'}</div>
          <div style="font-family:'Sora',sans-serif;font-size:24px;font-weight:800;color:#F59E0B">${pkr(grandTotal)}</div>
          <div style="font-size:10px;color:#94A3B8;margin-top:4px">Invoiced Trips: ${clTrips.length}</div>
          ${isGST?`<div style="font-size:10px;color:#94A3B8">SubTotal: ${pkr(baseTotal)} + GST: ${pkr(gstRaw)} = Total: ${pkr(totalInvoice)}</div>`:''}
          <div style="font-size:10px;color:#94A3B8">Outstanding: ${pkr(cl.balance)}</div>
        </div>
      </div>

      <div class="tw"><table><thead><tr>
        <th>#</th><th>Date</th><th>Vehicle</th><th>Builty #</th><th>BL #</th><th>Product</th><th>Route</th><th class="r">Weight (T)</th>
        ${totalWSC>0?'<th class="r">Wt.Station</th>':''}
        ${totalCH>0?'<th class="r">Halting</th>':''}
        <th class="r">Freight</th>
        ${isGST?`<th class="r">Sub Total</th><th class="r">GST (${gstPct}%)</th><th class="r">Total (incl.GST)</th><th class="r">Inc.Tax 6%</th>${ded20?'<th class="r">GST Ded 20%</th>':''}<th class="r" style="color:#166534">Net Receivable</th>`:''}
      </tr></thead><tbody>
      ${clTrips.length?clTrips.map((t,i)=>{
        const tWsc    = t.weightStationCharges||0;
        const tCH     = (t.clientHalting||0);
        const tSub    = (t.cFreight||0) + tCH;                                          // Step 1: sub total = freight + halting
        const tGstFull= t.isGSTInvoice ? Math.round(tSub*parseFloat(t.gstPct||16)/100) : 0; // Step 2: full GST on sub total
        const tTotal  = tSub + tGstFull;                                                 // Step 3: total incl GST
        const tTax    = t.isGSTInvoice ? Math.round(tTotal*0.06) : 0;                  // Step 4: 6% on total
        const tGstDed = t.isGSTInvoice && t.gstDeduct20 ? Math.round(tGstFull*0.20) : 0; // Step 5: 20% of GST
        const tNet    = tTotal - tTax - tGstDed;                                         // Step 6: net receivable
        return `<tr>
          <td>${i+1}</td><td>${t.date}</td><td class="nv">${t.vehicle}</td>
          <td style="font-family:monospace;font-size:10px">${t.builty||'—'}</td>
          <td style="font-family:monospace;font-size:10px">${t.bl||'—'}</td>
          <td>${t.product}</td>
          <td style="font-size:10px;color:#64748B">${t.route}</td>
          <td class="r">${t.weight||'—'}</td>
          ${totalWSC>0?`<td class="r" style="color:#B45309;font-size:10px">${tWsc>0?pkr(tWsc):'—'}</td>`:''}
          ${totalCH>0?`<td class="r" style="color:#1D4ED8;font-size:10px">${tCH>0?pkr(tCH):'—'}</td>`:''}
          <td class="r nv">${pkr(t.cFreight)}</td>
          ${isGST?`<td class="r" style="color:#1B2A4A">${t.isGSTInvoice?pkr(tSub):'—'}</td>
            <td class="r" style="color:#166534">${t.isGSTInvoice?pkr(tGstFull):'—'}</td>
            <td class="r" style="color:#1D4ED8">${t.isGSTInvoice?pkr(tTotal):'—'}</td>
            <td class="r" style="color:#DC2626">${t.isGSTInvoice?'('+pkr(tTax)+')':'—'}</td>
            ${ded20?`<td class="r" style="color:#DC2626">${t.isGSTInvoice&&t.gstDeduct20?'('+pkr(tGstDed)+')':'—'}</td>`:''}
            <td class="r" style="font-weight:800;color:#166534">${t.isGSTInvoice?pkr(tNet):pkr(tSub)}</td>`:''}
        </tr>`;
      }).join(''):`<tr><td colspan="14" style="text-align:center;padding:20px;color:#64748B">No invoiced trips for this client</td></tr>`}
      </tbody></table></div>

      ${isGST||hasExtras?`
      <div style="margin-top:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:14px 18px;max-width:400px;margin-left:auto">
        <div style="font-size:11px;font-weight:800;color:#1B2A4A;margin-bottom:10px;text-transform:uppercase;letter-spacing:.5px">Invoice Summary</div>
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#64748B">Base Freight</span><span style="font-weight:700">${pkr(baseFrt)}</span></div>
        ${totalWSC>0?`<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#B45309">+ Weight Station</span><span style="font-weight:700;color:#B45309">+${pkr(totalWSC)}</span></div>`:''}
        ${totalCH>0?`<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#1D4ED8">+ Halting Charges</span><span style="font-weight:700;color:#1D4ED8">+${pkr(totalCH)}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:11px;padding-top:5px;border-top:1px solid #E2E8F0"><span style="font-weight:700">Sub Total</span><span style="font-weight:800">${pkr(baseTotal)}</span></div>
        ${isGST?`
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#166534">+ GST @ ${gstPct}%</span><span style="font-weight:700;color:#166534">+${pkr(gstRaw)}</span></div>
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:11px;padding-top:5px;border-top:1px solid #E2E8F0"><span style="color:#1D4ED8;font-weight:700">Total Invoice (incl. GST)</span><span style="font-weight:800;color:#1D4ED8">${pkr(totalInvoice)}</span></div>
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#DC2626">− Income Tax (6%)</span><span style="font-weight:700;color:#DC2626">(${pkr(incomeTx)})</span></div>
        ${ded20?`<div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#DC2626">− GST Deduction (20%)</span><span style="font-weight:700;color:#DC2626">(${pkr(gstDed20)})</span></div>`:''}
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:9px 11px;background:#1B2A4A;color:#F59E0B;border-radius:7px;margin-top:6px"><span>NET RECEIVABLE</span><span>${pkr(grandTotal)}</span></div>`
        :`<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:9px 11px;background:#1B2A4A;color:#F59E0B;border-radius:7px;margin-top:6px"><span>TOTAL PAYABLE</span><span>${pkr(grandTotal)}</span></div>`}
      </div>`:''}

      <div style="margin-top:14px;background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:8px;padding:12px 16px;font-size:11px">
        <strong style="color:#1D4ED8">🏦 Payment Details:</strong> Please transfer to <strong>${CO.bankName}</strong> &nbsp;·&nbsp; Account Name: <strong>${CO.bankAccount}</strong> &nbsp;·&nbsp; Account #: <strong style="font-family:monospace">${CO.bankNum}</strong> &nbsp;·&nbsp; Queries: ${CO.phone}
      </div>
      ${isGST ? fbrComplianceHtml(fbrRows) : ''}
      <div class="sig-row"><div class="sig"><div class="sig-line">Prepared By</div></div><div class="sig"><div class="sig-line">Authorised By — Director Operations</div></div><div class="sig"><div class="sig-line">Received By (Client)</div></div></div>
      <div class="wm">${billFrom.name} · NTN: ${billFrom.ntn}</div>`;
    printHTML(body,`${isGST?'GST ':''}Invoice — ${cl.name}`,'landscape');
    toast(`${isGST?'GST invoice':'Invoice'} opened for printing!`);
  };

  // Report card definitions
  const REPORT_SECTIONS = [
    {
      title:'Financial Reports', icon:'💰', color:'#1B2A4A',
      reports:[
        {em:'📈',t:'P&L Statement',d:'Full profit & loss with cost breakdown, GST & pass-through',accent:'#D97706',iconBg:'#FFF7ED',
          action:printPnL,excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses,payroll});toast('Full Excel downloaded!')}},
        {em:'👥',t:'Parties Balance',d:'All client outstanding balances & receivables',accent:'#1D4ED8',iconBg:'#EFF6FF',
          action:printPartiesBalance,excel:()=>downloadClientsExcel(clients,trips)},
        {em:'🏠',t:'Brokers Payable',d:'All vendor & broker outstanding payable accounts',accent:'#6D28D9',iconBg:'#F5F3FF',
          action:printBrokersPayable,excel:()=>downloadVendorsExcel(vendors,trips)},
        {em:'⏰',t:'Receivables Aging',d:'Overdue analysis by credit days — identify late payers',accent:'#B45309',iconBg:'#FFFBEB',
          action:()=>{printPartiesBalance();toast('Aging shown in Parties Balance report!')},excel:()=>downloadClientsExcel(clients,trips)},
      ]
    },
    {
      title:'Invoices & Ledgers', icon:'📒', color:'#166534',
      reports:[
        {em:'🧾',t:'Client Invoice',d:'GST or standard invoice on PGT letterhead with full breakdown',accent:'#166534',iconBg:'#F0FDF4',
          action:printInvoice,
          extra:<><select className="fsel" style={{marginBottom:0,width:'100%'}} value={selClient} onChange={e=>setSelClient(e.target.value)}>
            <option value="">Select client…</option>{clients.map(c=><option key={c.id} value={c.name}>{c.name.split(',')[0]}{c.isGSTClient?' 🧾 GST':''}</option>)}</select></>,
          excel:()=>{toast('Use the PDF to print invoice.')}},
        {em:'📒',t:'Client Ledger',d:'Full account statement with GST breakdown & running balance',accent:'#1B2A4A',iconBg:'#EFF6FF',
          action:printClientLedger,
          extra:<><select className="fsel" style={{marginBottom:0,width:'100%'}} value={selClient} onChange={e=>setSelClient(e.target.value)}>
            <option value="">Select client…</option>{clients.map(c=><option key={c.id} value={c.name}>{c.name.split(',')[0]}</option>)}</select></>,
          excel:()=>downloadClientsExcel(clients,trips)},
        {em:'📋',t:'Vendor Ledger',d:'Broker payment history, halting & munshiyana detail',accent:'#6D28D9',iconBg:'#F5F3FF',
          action:printVendorLedger,
          extra:<><select className="fsel" style={{marginBottom:0,width:'100%'}} value={selVendor} onChange={e=>setSelVendor(e.target.value)}>
            <option value="">Select vendor…</option>{vendors.map(v=><option key={v.id} value={v.name}>{v.name}</option>)}</select></>,
          excel:()=>downloadVendorsExcel(vendors,trips)},
        {em:'💳',t:'Vendor Payment Advice',d:'Net payable slip: Freight + Halting − Munshiyana',accent:'#B45309',iconBg:'#FFFBEB',
          action:printVendorPaymentSlip,
          extra:<><select className="fsel" style={{marginBottom:0,width:'100%'}} value={selVendor} onChange={e=>setSelVendor(e.target.value)}>
            <option value="">Select vendor…</option>{vendors.map(v=><option key={v.id} value={v.name}>{v.name}</option>)}</select></>,
          excel:()=>{toast('Use the PDF for vendor payment advice.')}},
      ]
    },
    {
      title:'Operations Reports', icon:'🚛', color:'#B45309',
      reports:[
        {em:'📦',t:'Monthly Log Book',d:'Complete trip register with GST, halting & all charges',accent:'#166534',iconBg:'#F0FDF4',
          action:printLogBook,excel:()=>downloadTripsExcel(fTrips)},
        {em:'🚛',t:'Fleet Status',d:'Vehicle utilization, insurance expiry & on-trip status',accent:'#DC2626',iconBg:'#FEF2F2',
          action:printFleet,excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses:expenses||[],payroll:payroll||[]});toast('Fleet in Full Excel!');}},
        {em:'🗺️',t:'Route Profitability',d:'Best & worst routes by revenue, cost & margin %',accent:'#6D28D9',iconBg:'#F5F3FF',
          action:()=>{
            const routes=Object.entries(fTrips.reduce((a,t)=>{const k=(t.province?`[${t.province}] `:'')+t.route;if(!a[k])a[k]={cnt:0,rev:0,vc:0,prof:0};a[k].cnt++;a[k].rev+=(t.cFreight||0);a[k].vc+=(t.vFreight||0);a[k].prof+=(t.profit||0);return a},{})).sort((a,b)=>b[1].prof-a[1].prof);
            const body=`${buildLH('ROUTE PROFITABILITY ANALYSIS',[{l:'Routes',v:routes.length},{l:'Best Route Profit',v:pkr(routes[0]?.[1]?.prof||0)}])}
            <div class="tw"><table><thead><tr><th>#</th><th>Route</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Vendor Cost</th><th class="r">Net Profit</th><th class="r">Margin %</th></tr></thead><tbody>
            ${routes.map(([r,d],i)=>`<tr><td>${i+1}</td><td>${r}</td><td class="r">${d.cnt}</td><td class="r nv">${pkr(d.rev)}</td><td class="r" style="color:#64748B">${pkr(d.vc)}</td><td class="r gn">${pkr(d.prof)}</td><td class="r am">${d.rev?((d.prof/d.rev)*100).toFixed(1):0}%</td></tr>`).join('')}
            <tr class="tot"><td colspan="2">TOTALS</td><td class="r">${fTrips.length}</td><td class="r am">${pkr(totRev)}</td><td></td><td class="r gn">${pkr(totProf)}</td><td class="r am">${totRev>0?((totProf/totRev)*100).toFixed(1):0}%</td></tr></tbody></table></div>`;
            printHTML(body,'Route Profitability Analysis','landscape');toast('Route report opened!');},
          excel:()=>downloadTripsExcel(fTrips)},
        {em:'📊',t:'Client Wise Revenue',d:'Revenue, trips & outstanding per client ranked',accent:'#1D4ED8',iconBg:'#EFF6FF',
          action:()=>{
            const cm={};fTrips.forEach(t=>{if(!cm[t.client])cm[t.client]={t:0,rev:0,prof:0};cm[t.client].t++;cm[t.client].rev+=(t.cFreight||0);cm[t.client].prof+=(t.profit||0);});
            const rows=Object.entries(cm).sort((a,b)=>b[1].rev-a[1].rev);
            const body=`${buildLH('CLIENT-WISE REVENUE ANALYSIS',[{l:'Clients',v:rows.length},{l:'Total Revenue',v:pkr(totRev)}])}
            <div class="tw"><table><thead><tr><th>#</th><th>Client</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Net Profit</th><th class="r">Margin%</th><th class="r">Outstanding</th></tr></thead><tbody>
            ${rows.map(([nm,d],i)=>{const cl=clients.find(c=>c.name===nm);return`<tr><td>${i+1}</td><td class="nv">${nm.split(',')[0]}</td><td class="r">${d.t}</td><td class="r nv">${pkr(d.rev)}</td><td class="r gn">${pkr(d.prof)}</td><td class="r am">${d.rev>0?((d.prof/d.rev)*100).toFixed(1):0}%</td><td class="r rd">${pkr(cl?.balance||0)}</td></tr>`;}).join('')}
            </tbody></table></div>`;
            printHTML(body,'Client Revenue Analysis','landscape');toast('Client revenue report opened!');},
          excel:()=>downloadClientsExcel(clients,trips)},
        {em:'🗺️',t:'Province-wise Report',d:'Revenue, profit & trips breakdown by Punjab / Karachi / Sindh etc.',accent:'#0E7490',iconBg:'#ECFEFF',
          action:()=>{
            const PROVS = ['Punjab','Karachi','Sindh','KPK','Balochistan','AJK','Other'];
            const pm = {};
            PROVS.forEach(p=>{ pm[p]={trips:0,rev:0,vCost:0,profit:0,halting:0,wsc:0}; });
            fTrips.forEach(t=>{
              const p = t.province||'Punjab';
              if(!pm[p]) pm[p]={trips:0,rev:0,vCost:0,profit:0,halting:0,wsc:0};
              pm[p].trips++;
              pm[p].rev    += (t.cFreight||0);
              pm[p].vCost  += (t.vFreight||0);
              pm[p].profit += (t.profit||0);
              pm[p].halting+= (t.clientHalting||0);
              pm[p].wsc    += (t.weightStationCharges||0);
            });
            const rows = Object.entries(pm).filter(([,d])=>d.trips>0).sort((a,b)=>b[1].rev-a[1].rev);
            const grandRev = rows.reduce((s,[,d])=>s+d.rev,0);
            const grandPrf = rows.reduce((s,[,d])=>s+d.profit,0);
            const grandTr  = rows.reduce((s,[,d])=>s+d.trips,0);
            const PCOLORS  = {Punjab:'#1D4ED8',Karachi:'#DC2626',Sindh:'#D97706',KPK:'#166534',Balochistan:'#6D28D9',AJK:'#0E7490',Other:'#64748B'};
            const body=`${buildLH('PROVINCE-WISE REVENUE & PROFIT REPORT',[
              {l:'Total Trips',v:grandTr},
              {l:'Total Revenue',v:pkr(grandRev)},
              {l:'Net Profit',v:pkr(grandPrf)},
              {l:'Period',v:PERIOD_LBL},
            ])}
            <div class="kpig">
              ${rows.map(([prov,d])=>`
                <div class="kpic" style="border-color:${PCOLORS[prov]||'#64748B'}">
                  <div class="kpiv" style="color:${PCOLORS[prov]||'#64748B'}">${d.trips}</div>
                  <div class="kpil">${prov} — Trips</div>
                  <div style="font-size:11px;color:#1B2A4A;font-weight:700;margin-top:4px">${pkr(d.rev)}</div>
                </div>`).join('')}
            </div>
            <div class="tw"><table>
              <thead><tr>
                <th>#</th><th>Province</th>
                <th class="r">Trips</th>
                <th class="r">Share %</th>
                <th class="r">Total Revenue</th>
                <th class="r">Vendor Cost</th>
                <th class="r">Halting (Client)</th>
                <th class="r">Wt. Station</th>
                <th class="r">Net Profit</th>
                <th class="r">Margin %</th>
              </tr></thead>
              <tbody>
              ${rows.map(([prov,d],i)=>`
                <tr>
                  <td>${i+1}</td>
                  <td><span style="font-weight:800;color:${PCOLORS[prov]||'#64748B'};font-size:13px">${prov}</span></td>
                  <td class="r">${d.trips}</td>
                  <td class="r am">${grandTr>0?((d.trips/grandTr)*100).toFixed(1):0}%</td>
                  <td class="r nv">${pkr(d.rev)}</td>
                  <td class="r" style="color:#64748B">${pkr(d.vCost)}</td>
                  <td class="r" style="color:#B45309">${d.halting>0?pkr(d.halting):'—'}</td>
                  <td class="r" style="color:#0E7490">${d.wsc>0?pkr(d.wsc):'—'}</td>
                  <td class="r gn">${pkr(d.profit)}</td>
                  <td class="r am">${d.rev>0?((d.profit/d.rev)*100).toFixed(1):0}%</td>
                </tr>`).join('')}
              <tr class="tot">
                <td colspan="2">TOTAL ALL PROVINCES</td>
                <td class="r">${grandTr}</td>
                <td class="r">100%</td>
                <td class="r am">${pkr(grandRev)}</td>
                <td class="r">${pkr(rows.reduce((s,[,d])=>s+d.vCost,0))}</td>
                <td class="r">${pkr(rows.reduce((s,[,d])=>s+d.halting,0))}</td>
                <td class="r">${pkr(rows.reduce((s,[,d])=>s+d.wsc,0))}</td>
                <td class="r gn">${pkr(grandPrf)}</td>
                <td class="r am">${grandRev>0?((grandPrf/grandRev)*100).toFixed(1):0}%</td>
              </tr>
              </tbody>
            </table></div>
            <div class="wm">${CO.name} · Province-wise Analysis · ${PERIOD_LBL}</div>`;
            printHTML(body,'Province-wise Revenue Report','landscape');
            toast('Province-wise report opened!');},
          excel:()=>downloadTripsExcel(fTrips)},
        {em:'🧭',t:'Province × Route Matrix',d:'Margin by province and route — where to push more loads',accent:'#0F766E',iconBg:'#CCFBF1',
          action:()=>{
            const rows=buildProvinceRouteMatrix(fTrips);
            const prov=buildProvinceSummary(fTrips);
            const body=`${buildLH('PROVINCE × ROUTE PROFITABILITY MATRIX',[
              {l:'Routes',v:rows.length},{l:'Provinces',v:prov.length},{l:'Net Profit',v:pkr(totProf)},{l:'Period',v:PERIOD_LBL},
            ])}
            <div class="sec-h">Province Summary</div>
            <div class="tw"><table><thead><tr><th>Province</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Profit</th><th class="r">Margin %</th></tr></thead><tbody>
            ${prov.map(p=>`<tr><td class="nv">${p.province}</td><td class="r">${p.trips}</td><td class="r">${pkr(p.rev)}</td><td class="r gn">${pkr(p.prof)}</td><td class="r am">${p.margin.toFixed(1)}%</td></tr>`).join('')}
            </tbody></table></div>
            <div class="sec-h">Route Detail</div>
            <div class="tw"><table><thead><tr><th>#</th><th>Province</th><th>Route</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Cost</th><th class="r">Profit</th><th class="r">Margin %</th></tr></thead><tbody>
            ${rows.map((r,i)=>`<tr><td>${i+1}</td><td>${r.province}</td><td>${r.route}</td><td class="r">${r.trips}</td><td class="r nv">${pkr(r.rev)}</td><td class="r" style="color:#64748B">${pkr(r.cost)}</td><td class="r ${r.prof>=0?'gn':'rd'}">${pkr(r.prof)}</td><td class="r am">${r.margin.toFixed(1)}%</td></tr>`).join('')}
            </tbody></table></div>`;
            printHTML(body,'Province × Route Matrix','landscape');
            toast('Province × Route matrix opened!');
          },
          excel:()=>downloadTripsExcel(fTrips)},
        {em:'🏅',t:'Vehicle Scorecard',d:'Trips, profit, margin & insurance days per vehicle',accent:'#B45309',iconBg:'#FFFBEB',
          action:()=>{
            const rows=buildVehicleScorecard(fleet,fTrips);
            const body=`${buildLH('VEHICLE SCORECARD',[
              {l:'Fleet',v:rows.length},{l:'Period',v:PERIOD_LBL},{l:'Top Profit',v:pkr(rows[0]?.prof||0)},
            ])}
            <div class="tw"><table><thead><tr><th>#</th><th>Reg</th><th>Type</th><th>Status</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Profit</th><th class="r">Avg/Trip</th><th class="r">Margin %</th><th class="r">Ins. Days</th></tr></thead><tbody>
            ${rows.map((r,i)=>`<tr><td>${i+1}</td><td class="nv">${r.reg}</td><td>${r.type}</td><td>${r.status}</td><td class="r">${r.trips}</td><td class="r">${pkr(r.rev)}</td><td class="r gn">${pkr(r.prof)}</td><td class="r">${pkr(r.avgProfit)}</td><td class="r am">${r.margin.toFixed(1)}%</td><td class="r" style="color:${r.insDays!=null&&r.insDays<60?'#DC2626':'#64748B'}">${r.insDays==null?'—':r.insDays}</td></tr>`).join('')}
            </tbody></table></div>`;
            printHTML(body,'Vehicle Scorecard','landscape');
            toast('Vehicle scorecard opened!');
          },
          excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses:expenses||[],payroll:payroll||[]});toast('Fleet included in Full Excel!');}},
        {em:'👷',t:'Driver Scorecard',d:'Trips, revenue & profit by assigned driver',accent:'#1D4ED8',iconBg:'#EFF6FF',
          action:()=>{
            const rows=buildDriverScorecard(staff||[],fTrips);
            const body=`${buildLH('DRIVER SCORECARD',[
              {l:'Drivers',v:rows.length},{l:'Period',v:PERIOD_LBL},{l:'Top Profit',v:pkr(rows[0]?.prof||0)},
            ])}
            <div class="tw"><table><thead><tr><th>#</th><th>Driver</th><th>Role</th><th class="r">Trips</th><th class="r">Revenue</th><th class="r">Profit</th><th class="r">Avg/Trip</th><th class="r">Margin %</th></tr></thead><tbody>
            ${rows.length?rows.map((r,i)=>`<tr><td>${i+1}</td><td class="nv">${r.name}</td><td>${r.pos||'—'}</td><td class="r">${r.trips}</td><td class="r">${pkr(r.rev)}</td><td class="r gn">${pkr(r.prof)}</td><td class="r">${pkr(r.avgProfit)}</td><td class="r am">${r.margin.toFixed(1)}%</td></tr>`).join(''):`<tr><td colspan="8" style="text-align:center;padding:20px;color:#64748B">No driver assignments on trips in this period</td></tr>`}
            </tbody></table></div>`;
            printHTML(body,'Driver Scorecard','landscape');
            toast('Driver scorecard opened!');
          },
          excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses:expenses||[],payroll:payroll||[]});toast('Staff included in Full Excel!');}},
        {em:'⚠',t:'Low-Margin Trips',d:`Active trips under ${MARGIN_WARN_PCT}% margin — review before invoicing`,accent:'#DC2626',iconBg:'#FEF2F2',
          action:()=>{
            const rows=lowMarginActiveTrips(fTrips);
            const body=`${buildLH('LOW-MARGIN TRIP EARLY WARNING',[
              {l:'At Risk',v:rows.length},{l:'Threshold',v:`< ${MARGIN_WARN_PCT}%`},{l:'Period',v:PERIOD_LBL},
            ])}
            <div class="tw"><table><thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Route</th><th>Status</th><th class="r">Revenue</th><th class="r">Profit</th><th class="r">Margin %</th></tr></thead><tbody>
            ${rows.length?rows.map((t,i)=>`<tr><td>${i+1}</td><td>${t.date}</td><td class="nv">${t.vehicle}</td><td>${(t.client||'').split(',')[0]}</td><td style="font-size:10px">${t.route||'—'}</td><td>${t.status}</td><td class="r">${pkr(t.cFreight)}</td><td class="r ${t.profit>=0?'gn':'rd'}">${pkr(t.profit)}</td><td class="r" style="color:#DC2626;font-weight:800">${tripMarginPct(t).toFixed(1)}%</td></tr>`).join(''):`<tr><td colspan="9" style="text-align:center;padding:20px;color:#166534">✅ No low-margin active trips in this period</td></tr>`}
            </tbody></table></div>`;
            printHTML(body,'Low-Margin Early Warning','landscape');
            toast(rows.length?`${rows.length} low-margin trips flagged`:'No low-margin trips');
          },
          excel:()=>downloadTripsExcel(lowMarginActiveTrips(fTrips))},
      ]
    },
    {
      title:'HR & Admin', icon:'👤', color:'#065F46',
      reports:[
        {em:'👤',t:'Staff & Payroll',d:'Employee salary, advances & payroll history',accent:'#065F46',iconBg:'#ECFDF5',
          action:printStaff,excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses,payroll});toast('Staff in Full Excel!')}},
        {em:'💰',t:'Cash Register',d:'Office expenses — cash in/out with running balance',accent:'#166534',iconBg:'#F0FDF4',
          action:printExpenses,excel:()=>{downloadFullExcel({trips,clients,vendors,fleet,staff,expenses,payroll});toast('Expenses in Full Excel!')}},
        {em:'🧾',t:'Payment Voucher',d:'Vendor payment receipt for records',accent:'#1B2A4A',iconBg:'#F8FAFC',
          action:()=>{
            const vn=vendors.find(v=>v.name===selVendor)||vendors[0];
            const body=`${buildLH('PAYMENT VOUCHER',[{l:'Amount',v:pkr(vn?.balance||0)},{l:'Date',v:fmtDate(today())}])}
            <div class="vch">
            ${[['Paid To:',vn?.name||'—'],['Bank Name:',vn?.bank||'—'],['Account Type:','Current Account'],['Payment Method:','Online Bank Transfer'],['From Account:','Faysal Bank · FAF-Fays#5130 (Faiz Ahmad Fayyaz)'],['Reference:','As per agreement']].map(([l,v])=>`<div class="vch-row"><div class="vch-l">${l}</div><div class="vch-v">${v}</div></div>`).join('')}
            <div class="vch-row" style="background:#1B2A4A;padding:10px;border-radius:6px;margin-top:8px"><div class="vch-l" style="color:#94A3B8">AMOUNT PAID:</div><div class="vch-v" style="color:#F59E0B;font-family:'Sora',sans-serif;font-size:16px;font-weight:800">${pkr(vn?.balance||0)}</div></div>
            </div>
            <div class="sig-row"><div class="sig"><div class="sig-line">Prepared By</div></div><div class="sig"><div class="sig-line">Authorised By — Management</div></div><div class="sig"><div class="sig-line">Received By (Vendor)</div></div></div>`;
            printHTML(body,'Payment Voucher');toast('Payment voucher opened!');},
          extra:<><select className="fsel" style={{marginBottom:0,width:'100%'}} value={selVendor} onChange={e=>setSelVendor(e.target.value)}>
            <option value="">Select vendor…</option>{vendors.map(v=><option key={v.id} value={v.name}>{v.name}</option>)}</select></>,
          excel:()=>{toast('Use Vendors page for payment records.')}},
      ]
    },
  ];

  const insightProv = buildProvinceSummary(fTrips).slice(0, 4);
  const insightVeh = buildVehicleScorecard(fleet, fTrips).slice(0, 3);
  const insightLow = lowMarginActiveTrips(fTrips);
  const insightHeat = buildClientCreditHeat(clients, trips).filter(r => r.band === 'critical' || r.band === 'late').slice(0, 3);

  return (
    <div>
      {/* ── HERO HEADER ── */}
      <div style={{background:'linear-gradient(135deg,#0f1c34 0%,#1B2A4A 60%,#243558 100%)',borderRadius:14,padding:'22px 26px',marginBottom:22,display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,boxShadow:'0 4px 24px #1B2A4A33'}}>
        <div>
          <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:'#fff',fontSize:18,marginBottom:5,display:'flex',alignItems:'center',gap:10}}>
            <span style={{background:'linear-gradient(135deg,#D97706,#B45309)',borderRadius:9,padding:'5px 10px',fontSize:16}}>📊</span>
            Reports & Documents Centre
          </div>
          <div style={{fontSize:11,color:'#94A3B8'}}>{CO.name} · NTN: {CO.ntn}</div>
          <div style={{fontSize:10,color:'#64748B',marginTop:2}}>{CO.address} · {CO.phone}</div>
        </div>
        <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:8}}>
          <button className="btn" onClick={doFullExcel} disabled={downloading}
            style={{background:'linear-gradient(135deg,#D97706,#B45309)',color:'#fff',border:'none',padding:'12px 22px',borderRadius:10,fontWeight:700,fontSize:13,cursor:'pointer',boxShadow:'0 4px 14px #D9770650',display:'flex',alignItems:'center',gap:8,whiteSpace:'nowrap'}}>
            <span style={{fontSize:18}}>📥</span>{downloading?'Generating…':'Download Full Excel'}
          </button>
          <div style={{fontSize:10,color:'#64748B',textAlign:'right'}}>10 sheets · All modules · GST + Halting included</div>
        </div>
      </div>

      {/* ── PERIOD FILTER BAR ── */}
      <div style={{background:"#fff",border:"1.5px solid var(--bd)",borderRadius:12,padding:"12px 16px",marginBottom:16,display:"flex",flexWrap:"wrap",gap:10,alignItems:"center"}}>
        <div style={{fontSize:11,fontWeight:700,color:"var(--nv)",letterSpacing:".5px",marginRight:4}}>📅 PERIOD FILTER:</div>
        {/* Month */}
        <select value={rMo} onChange={e=>{setRMo(e.target.value);setRYr('');setRFrom('');setRTo('');}}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:130}}>
          <option value="">All Months</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,7)).filter(Boolean))].sort().reverse().map(m=>{
            const [yr,mo]=m.split('-');
            const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];
            return <option key={m} value={m}>{mn} {yr}</option>;
          })}
        </select>
        {/* Year */}
        <select value={rYr} onChange={e=>{setRYr(e.target.value);setRMo('');setRFrom('');setRTo('');}}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit",minWidth:100}}>
          <option value="">All Years</option>
          {[...new Set(trips.map(t=>t.date?.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        {/* Date range */}
        <input type="date" value={rFrom} onChange={e=>{setRFrom(e.target.value);setRMo('');setRYr('');}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",fontFamily:"inherit"}}/>
        <span style={{fontSize:11,color:"var(--mu)"}}>to</span>
        <input type="date" value={rTo} onChange={e=>{setRTo(e.target.value);setRMo('');setRYr('');}}
          style={{padding:"6px 10px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",fontFamily:"inherit"}}/>
        {hasFilter&&<button onClick={()=>{setRMo('');setRYr('');setRFrom('');setRTo('');setRProv('');}}
          style={{padding:"6px 14px",borderRadius:8,border:"1.5px solid var(--rd)",background:"#FEF2F2",color:"var(--rd)",fontSize:11,cursor:"pointer",fontWeight:700}}>✕ Clear</button>}
        {/* Active filter badge */}
        {hasFilter&&<div style={{marginLeft:"auto",background:"linear-gradient(135deg,#4F46E5,#06B6D4)",borderRadius:20,padding:"4px 14px",fontSize:11,fontWeight:700,color:"#fff"}}>
          Showing: {PERIOD_LBL} · {fTrips.length} trips
        </div>}
        {/* Province filter */}
        <select value={rProv} onChange={e=>setRProv(e.target.value)}
          style={{padding:"6px 12px",borderRadius:8,border:"1.5px solid var(--bd)",fontSize:12,background:"var(--bg)",color:"var(--tx)",cursor:"pointer",fontFamily:"inherit"}}>
          <option value="">All Provinces</option>
          {["Punjab","Karachi","Sindh","KPK","Balochistan","AJK","Other"].map(p=><option key={p} value={p}>{p}</option>)}
        </select>
        {!hasFilter&&<div style={{marginLeft:"auto",fontSize:11,color:"var(--mu)"}}>Showing all data — select a period or province to filter reports</div>}
      </div>

      {/* ── KPI BAR ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:12,marginBottom:24}} className="resp-kpi5">
        {[
          {l:hasFilter?`Revenue (${PERIOD_LBL})`:'Total Revenue',v:pkr(totRev),c:'#D97706',ic:'💰',bg:'linear-gradient(135deg,#FFFBEB,#FEF3C7)'},
          {l:hasFilter?`Profit (${PERIOD_LBL})`:'Net Profit',v:pkr(totProf),c:'#166534',ic:'📈',bg:'linear-gradient(135deg,#F0FDF4,#DCFCE7)'},
          {l:'Receivable',v:pkr(totRecv),c:'#1B2A4A',ic:'👥',bg:'linear-gradient(135deg,#EFF6FF,#DBEAFE)'},
          {l:'Payable',v:pkr(totPay),c:'#DC2626',ic:'🏠',bg:'linear-gradient(135deg,#FEF2F2,#FECACA)'},
          {l:'Live Trips',v:live,c:'#B45309',ic:'🚛',bg:'linear-gradient(135deg,#FFFBEB,#FED7AA)'},
        ].map((k,i)=>(
          <div key={i} style={{background:k.bg,border:`1px solid ${k.c}22`,borderRadius:12,padding:'14px 16px',borderLeft:`4px solid ${k.c}`,display:'flex',alignItems:'center',gap:12}}>
            <div style={{fontSize:22,opacity:.8}}>{k.ic}</div>
            <div>
              <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:17,color:k.c,lineHeight:1}}>{k.v}</div>
              <div style={{fontSize:10,fontWeight:700,color:'#64748B',marginTop:4,textTransform:'uppercase',letterSpacing:'.4px'}}>{k.l}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── LIVE OPS INSIGHTS ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginBottom:22}} className="resp-3col">
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:12,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:'var(--nv)'}}>⚠ Margin Risk</div>
            <span style={{fontSize:10,fontWeight:800,color:insightLow.length?'#DC2626':'#166534'}}>{insightLow.length} trips</span>
          </div>
          <div style={{padding:12}}>
            {!insightLow.length && <div style={{fontSize:11,color:'#166534'}}>No active trips under {MARGIN_WARN_PCT}% margin.</div>}
            {insightLow.slice(0,4).map(t=>(
              <div key={t.id} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:11,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{t.vehicle}</strong> · {(t.client||'').split(',')[0]}</span>
                <span style={{color:'#DC2626',fontWeight:800}}>{tripMarginPct(t).toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:12,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:'var(--nv)'}}>🗺️ Top Provinces</div>
          </div>
          <div style={{padding:12}}>
            {!insightProv.length && <div style={{fontSize:11,color:'var(--mu)'}}>No trip data in period.</div>}
            {insightProv.map(p=>(
              <div key={p.province} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:11,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{p.province}</strong> · {p.trips} trips</span>
                <span style={{color:'#166534',fontWeight:800}}>{p.margin.toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:12,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)',display:'flex',justifyContent:'space-between'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:12,fontWeight:700,color:'var(--nv)'}}>🔥 Credit Pressure</div>
            <span style={{fontSize:10,color:'#B45309',fontWeight:700}}>late / critical</span>
          </div>
          <div style={{padding:12}}>
            {!insightHeat.length && <div style={{fontSize:11,color:'#166534'}}>No late / critical receivables.</div>}
            {insightHeat.map(r=>(
              <div key={r.id} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:11,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{r.name.split(',')[0]}</strong> · {r.band}</span>
                <span style={{color:'#DC2626',fontWeight:800}}>{pkr(r.balance)}</span>
              </div>
            ))}
            {!!insightVeh.length && (
              <div style={{marginTop:10,paddingTop:8,borderTop:'1px dashed var(--bd)'}}>
                <div style={{fontSize:10,fontWeight:700,color:'var(--mu)',marginBottom:4}}>Top vehicles by profit</div>
                {insightVeh.map(v=>(
                  <div key={v.reg} style={{display:'flex',justifyContent:'space-between',fontSize:11,padding:'3px 0'}}>
                    <span>{v.reg}</span><span style={{fontWeight:700,color:'#166534'}}>{pkr(v.prof)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── REPORT SECTIONS ── */}
      {REPORT_SECTIONS.map((sec,si)=>(
        <div key={si} style={{marginBottom:26}}>
          {/* Section Header */}
          <div style={{display:'flex',alignItems:'center',gap:0,marginBottom:14}}>
            <div style={{background:sec.color,color:'#fff',padding:'5px 16px 5px 12px',borderRadius:'8px 0 0 8px',fontFamily:"'Sora',sans-serif",fontWeight:700,fontSize:12,display:'flex',alignItems:'center',gap:7}}>
              <span style={{fontSize:14}}>{sec.icon}</span>{sec.title}
            </div>
            <div style={{flex:1,height:2,background:`linear-gradient(90deg,${sec.color}55,transparent)`}}/>
            <div style={{fontSize:10,color:'#94A3B8',marginLeft:10}}>{sec.reports.length} report{sec.reports.length!==1?'s':''}</div>
          </div>
          {/* Cards Grid */}
          <div style={{display:'grid',gridTemplateColumns:`repeat(${Math.min(sec.reports.length,4)},1fr)`,gap:12}} className="resp-report-grid">
            {sec.reports.map((r,i)=>(
              <div key={i} style={{background:'#fff',borderRadius:12,border:'1px solid #E2E8F0',overflow:'hidden',transition:'box-shadow .15s',boxShadow:'0 1px 4px #0001'}}
                onMouseEnter={e=>e.currentTarget.style.boxShadow='0 4px 16px #1B2A4A18'}
                onMouseLeave={e=>e.currentTarget.style.boxShadow='0 1px 4px #0001'}>
                {/* Card top accent */}
                <div style={{height:4,background:r.accent||sec.color}}/>
                <div style={{padding:'14px 16px'}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}>
                    <div style={{width:38,height:38,borderRadius:9,background:r.iconBg||`${sec.color}15`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,flexShrink:0}}>
                      {r.em}
                    </div>
                    <div>
                      <div style={{fontWeight:700,fontSize:13,color:'var(--nv)',lineHeight:1.2}}>{r.t}</div>
                      <div style={{fontSize:10,color:'var(--mu)',marginTop:2,lineHeight:1.3}}>{r.d}</div>
                    </div>
                  </div>
                  {r.extra&&<div style={{marginBottom:10}}>{r.extra}</div>}
                  <div style={{display:'flex',gap:6}}>
                    <button className="btn b-p b-xs" style={{flex:1,justifyContent:'center',background:sec.color,borderColor:sec.color}} onClick={r.action}>
                      🖨 Print PDF
                    </button>
                    {r.excel&&<button className="btn b-g b-xs" style={{flex:1,justifyContent:'center'}} onClick={r.excel}>
                      📊 Excel
                    </button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

const SettingsPage = ({company,setCompany,users,setUsers,currentUser,onFullReset,toast,trips=[],clients=[],vendors=[],fleet=[],staff=[],expenses=[],payroll=[]}) => {
  const [tab,st]=useState("company");
  const [f,sf]=useState(company);
  const [showForm,sF]=useState(false);
  const [editU,sEU]=useState(null);
  const [del,sd]=useState(null);
  const [showReset,setShowReset]=useState(false);
  const [resetStep,setResetStep]=useState(0);
  const [resetCode,setResetCode]=useState("");
  const [resetConfirm,setResetConfirm]=useState("");
  const RESET_PHRASE="RESET PGT ERP";
  const ROLES=["Super Admin","Manager Finance","Accounts Manager","Operations","Data Entry","Report Viewer"];
  const BRANCHES=["SWL","KHI","LHR"];
  const isAdmin=currentUser?.role==="Super Admin";

  const roleColors={"Super Admin":{bg:"#FEF2F2",c:"#991B1B",dot:"#DC2626"},"Accounts Manager":{bg:"#EFF6FF",c:"#1D4ED8",dot:"#3B82F6"},"Operations":{bg:"#FFFBEB",c:"#B45309",dot:"#F59E0B"},"Data Entry":{bg:"#F0FDF4",c:"#166534",dot:"#22C55E"},"Report Viewer":{bg:"#F5F3FF",c:"#6D28D9",dot:"#8B5CF6"}};

  const UserForm=({init,onClose,onSave})=>{
    const isE=!!init?.id;
    const[uf,suf]=useState(init||{name:"",email:"",phone:"",role:"Operations",branch:"SWL",active:true,password:""});
    const initials=uf.name.trim().split(" ").map(w=>w[0]||"").join("").toUpperCase().slice(0,2)||"??";
    return(
      <div className="mov"><div className="mod mod-sm">
        <div className="mh"><span className="mt">{isE?"✏️ Edit User":"👤 Add New User"}</span><MX onClick={onClose}/></div>
        <div className="mb">
          {/* Avatar preview */}
          <div style={{display:"flex",alignItems:"center",gap:13,padding:"11px 14px",background:"linear-gradient(135deg,#1B2A4A,#243558)",borderRadius:10,marginBottom:14}}>
            <div style={{width:44,height:44,borderRadius:"50%",background:"linear-gradient(135deg,#D97706,#b45309)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,fontWeight:800,color:"#fff",flexShrink:0}}>{initials}</div>
            <div>
              <div style={{fontWeight:700,fontSize:14,color:"#fff"}}>{uf.name||"New User"}</div>
              <div style={{fontSize:11,color:"#fff8",marginTop:1}}>{uf.role} · {uf.branch}</div>
            </div>
            <div style={{marginLeft:"auto"}}>
              <span style={{background:roleColors[uf.role]?.bg||"#F1F5F9",color:roleColors[uf.role]?.c||"#64748B",padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700}}>{uf.role}</span>
            </div>
          </div>
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab">Full Name *</label><input className="fc" placeholder="Muhammad Ali" value={uf.name} onChange={e=>suf(p=>({...p,name:e.target.value}))}/></div>
            <div className="fgp"><label className="flab">Phone</label><input className="fc" placeholder="0300-XXXXXXX" value={uf.phone} onChange={e=>suf(p=>({...p,phone:e.target.value}))}/></div>
          </div>
          <div className="fgp mb14"><label className="flab">Email Address *</label><input className="fc" type="email" placeholder="user@pgtinternational.com" value={uf.email} onChange={e=>suf(p=>({...p,email:e.target.value}))}/></div>
          {!isE&&<div className="fgp mb14"><label className="flab">Password *</label><input className="fc" type="password" placeholder="Min 8 characters" value={uf.password} onChange={e=>suf(p=>({...p,password:e.target.value}))}/></div>}
          {isE&&<div className="fgp mb14"><label className="flab">New Password <span style={{color:"var(--mu)",fontWeight:400}}>(leave blank to keep current)</span></label><input className="fc" type="password" placeholder="Enter to reset password…" value={uf.password||""} onChange={e=>suf(p=>({...p,password:e.target.value}))}/></div>}
          <div className="fg fg2 mb14">
            <div className="fgp"><label className="flab">Role *</label>
              <select className="fc" value={uf.role} onChange={e=>suf(p=>({...p,role:e.target.value}))}>
                {ROLES.map(r=><option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="fgp"><label className="flab">Branch</label>
              <select className="fc" value={uf.branch} onChange={e=>suf(p=>({...p,branch:e.target.value}))}>
                {BRANCHES.map(b=><option key={b}>{b}</option>)}
              </select>
            </div>
          </div>
          {/* Role permissions hint */}
          <div style={{background:"#F8FAFC",border:"1px solid var(--bd)",borderRadius:8,padding:"9px 12px",fontSize:11,color:"var(--mu)"}}>
            <strong style={{color:"var(--nv)"}}>Permissions for {uf.role}: </strong>
            {{"Super Admin":"Full access to all modules, users, and settings.","Accounts Manager":"Finance, ledgers, payroll, and the audit trail.","Operations":"Trips, field desk, and fleet.","Data Entry":"Can add trips and expenses. Cannot edit or delete.","Report Viewer":"Read-only access to reports."}[uf.role]}
          </div>
        </div>
        <div className="mft">
          <button className="btn b-o" onClick={onClose}>Cancel</button>
          <button className="btn b-p" onClick={()=>{
            if(!uf.name.trim()||!uf.email.trim()){alert("Name and email required");return;}
            if(!isE&&!uf.password.trim()){alert("Password required for new users");return;}
            const initials2=uf.name.trim().split(" ").map(w=>w[0]||"").join("").toUpperCase().slice(0,2);
            onSave({...uf,id:isE?uf.id:uid(),initials:initials2});
            onClose();
          }}>✓ {isE?"Update User":"Create User"}</button>
        </div>
      </div></div>
    );
  };

  return (
    <div>
      <div className="tabs">
        <button className={"tab"+(tab==="company"?" on":"")} onClick={()=>st("company")}>🏢 Company Info</button>
        {["Super Admin","Manager Finance","Accounts Manager"].includes(currentUser?.role)&&<button className={"tab"+(tab==="fbr"?" on":"")} onClick={()=>st("fbr")}>FBR</button>}
        <button className={"tab"+(tab==="users"?" on":"")} onClick={()=>st("users")}>👥 Users & Roles</button>
        {["Super Admin","Manager Finance","Accounts Manager"].includes(currentUser?.role)&&<button className={"tab"+(tab==="audit"?" on":"")} onClick={()=>st("audit")}>Audit</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="agent"?" on":"")} onClick={()=>st("agent")}>Ask PGT</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="backup"?" on":"")} onClick={()=>st("backup")}>💾 Backup</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="danger"?" on":"")} onClick={()=>st("danger")} style={{marginLeft:"auto",color:"#DC2626",borderColor:"#FECACA"}}>🔴 Danger Zone</button>}
      </div>

      {tab==="audit"&&<AuditPanel toast={toast}/>}
      {tab==="agent"&&currentUser?.role==="Super Admin"&&<AgentKeysPanel toast={toast}/>}
      {tab==="fbr"&&<FbrDesk toast={toast} section="settings"/>}

      {/* ── COMPANY TAB ── */}
      {tab==="company"&&(
        <div className="card" style={{maxWidth:780}}>
          <div className="ch"><div className="ct">🏢 Identity & Branding</div></div>
          <div className="cp">
            <div className="fg fg2 mb14">
              <div className="fgp"><label className="flab">Company Name</label><input className="fc" value={f.name} onChange={e=>sf(p=>({...p,name:e.target.value}))}/></div>
              <div className="fgp"><label className="flab">Phone</label><input className="fc" value={f.phone} onChange={e=>sf(p=>({...p,phone:e.target.value}))}/></div>
              <div className="fgp"><label className="flab">NTN Number</label><input className="fc" value={f.ntn} onChange={e=>sf(p=>({...p,ntn:e.target.value}))}/><span style={{fontSize:11,color:"var(--am)"}}>⚠ Appears on all PDFs</span></div>
              <div className="fgp"><label className="flab">Email</label><input className="fc" type="email" value={f.email} onChange={e=>sf(p=>({...p,email:e.target.value}))}/></div>
              <div className="fgp" style={{gridColumn:"1/-1"}}><label className="flab">Office Address</label><input className="fc" value={f.address} onChange={e=>sf(p=>({...p,address:e.target.value}))}/></div>
            </div>
            <hr className="dv"/>
            <div style={{fontFamily:"'Sora',sans-serif",fontWeight:700,color:"var(--nv)",marginBottom:11,fontSize:13}}>🏦 Bank Accounts</div>
            {/* PGT Primary Bank Account */}
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 15px",background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",borderRadius:9,marginBottom:8,border:"1.5px solid #BFDBFE"}}>
              <div style={{width:38,height:38,background:"linear-gradient(135deg,#1D4ED8,#2563EB)",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:16,flexShrink:0}}>🏦</div>
              <div style={{flex:1}}>
                <div style={{fontWeight:800,fontSize:13,color:"#1D4ED8"}}>Allied Bank Limited (ABL)</div>
                <div style={{fontSize:12,color:"#1e40af",marginTop:2}}>Account Name: <strong>PGT International Pvt Ltd</strong></div>
                <div style={{fontSize:12,color:"#1e40af"}}>Account #: <strong style={{fontFamily:"monospace",fontSize:13}}>ABL #0016</strong></div>
              </div>
              <div style={{background:"#1D4ED8",color:"#fff",padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700}}>PRIMARY</div>
            </div>
            <div style={{display:"flex",justifyContent:"flex-end",marginTop:16,gap:9}}>
              <button className="btn b-o" onClick={()=>sf(company)}>Discard</button>
              <button className="btn b-p" onClick={()=>{setCompany(f);toast("Settings saved!");}}>💾 Save Settings</button>
            </div>
          </div>
        </div>
      )}

      {/* ── USERS TAB ── */}
      {tab==="users"&&(
        <div>
          {/* Stats row */}
          <div className="ss">
            {[["Total Users",users.length],["Active",users.filter(u=>u.active).length,"var(--gn)"],["Super Admins",users.filter(u=>u.role==="Super Admin").length,"var(--nv)"],["Branches",[...new Set(users.map(u=>u.branch))].length]].map(([l,v,c],i)=>(
              <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:c||"var(--nv)"}}>{v}</div></div>
            ))}
            {isAdmin&&<button className="btn b-p" style={{marginLeft:"auto",alignSelf:"center"}} onClick={()=>{sEU(null);sF(true);}}>➕ Add User</button>}
          </div>

          {!isAdmin&&(
            <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:9,padding:"10px 14px",marginBottom:14,fontSize:12,color:"#B45309",display:"flex",alignItems:"center",gap:8}}>
              ⚠️ <strong>View only.</strong> Only Super Admins can add, edit, or remove users.
            </div>
          )}
          {isAdmin&&(
            <div style={{background:"#F0FDF4",border:"1px solid #BBF7D0",borderRadius:9,padding:"9px 14px",marginBottom:10,fontSize:11,color:"#166534",display:"flex",alignItems:"center",gap:10}}>
              ℹ️ Users listed here are loaded from the server. If a user cannot login, delete and re-create them.
              <button className="btn b-o b-xs" style={{marginLeft:"auto"}} onClick={async()=>{
                try{const r=await API.fetchAll();if(r.users){setUsers(r.users);toast("✅ User list refreshed from server");}}
                catch(e){toast("❌ Could not refresh: "+e.message);}
              }}>🔄 Refresh from Server</button>
            </div>
          )}

          <div className="card">
            <div className="ch" style={{background:"linear-gradient(135deg,#1B2A4A,#243558)",borderRadius:"13px 13px 0 0"}}>
              <div><div className="ct sf" style={{color:"#fff",fontSize:13}}>👥 System Users & Access Control</div><div style={{fontSize:11,color:"#fff8"}}>{CO.name}</div></div>
              <div style={{fontSize:11,color:"#fff8"}}>{users.filter(u=>u.active).length} active · {users.filter(u=>!u.active).length} inactive</div>
            </div>
            <div className="tw">
              <table>
                <thead><tr><th>User</th><th>Email</th><th>Phone</th><th>Role</th><th>Branch</th><th>Status</th>{isAdmin&&<th>Actions</th>}</tr></thead>
                <tbody>
                  {users.map(u=>{
                    const rc=roleColors[u.role]||{bg:"#F1F5F9",c:"#64748B",dot:"#94A3B8"};
                    const isSelf=u.email===currentUser?.email;
                    return(
                      <tr key={u.id}>
                        <td>
                          <div style={{display:"flex",alignItems:"center",gap:9}}>
                            <div style={{width:32,height:32,borderRadius:"50%",background:"linear-gradient(135deg,#1B2A4A,#2d4a7a)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,color:"#fff",flexShrink:0,border:isSelf?"2px solid #F59E0B":undefined}}>{u.initials}</div>
                            <div>
                              <div style={{fontWeight:700,fontSize:13,color:"var(--nv)"}}>{u.name}{isSelf&&<span style={{fontSize:10,background:"#FFFBEB",color:"#B45309",padding:"1px 6px",borderRadius:10,marginLeft:6,fontWeight:700}}>You</span>}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{fontFamily:"monospace",fontSize:11,color:"var(--mu)"}}>{u.email}</td>
                        <td style={{fontFamily:"monospace",fontSize:11,color:"var(--mu)"}}>{u.phone||"—"}</td>
                        <td><span style={{background:rc.bg,color:rc.c,padding:"3px 9px",borderRadius:20,fontSize:11,fontWeight:700,display:"inline-flex",alignItems:"center",gap:4}}><span style={{width:5,height:5,borderRadius:"50%",background:rc.dot}}/>{u.role}</span></td>
                        <td><span style={{background:"var(--bg)",padding:"3px 8px",borderRadius:6,fontSize:11,fontWeight:700,color:"var(--nv)"}}>{u.branch}</span></td>
                        <td>
                          <span style={{fontSize:11,background:u.active?"#F0FDF4":"#F1F5F9",color:u.active?"var(--gn)":"var(--mu)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{u.active?"Active":"Inactive"}</span>
                        </td>
                        {isAdmin&&(
                          <td><div style={{display:"flex",gap:4}}>
                            <button className="btn b-o b-xs" onClick={()=>{sEU(u);sF(true);}}>✏️ Edit</button>
                            <button className="btn b-o b-xs" onClick={()=>{
                              const updated={...u,active:!u.active};
                              API.updateUser(u.id,updated).then(()=>{
                                setUsers(p=>p.map(x=>x.id===u.id?updated:x));
                                toast((u.active?"🔒 Deactivated: ":"🔓 Activated: ")+u.name);
                              }).catch(e=>toast("❌ Failed: "+e.message));
                            }}>{u.active?"🔒 Disable":"🔓 Enable"}</button>
                            {!isSelf&&<button className="btn b-r b-xs" onClick={()=>sd(u.id)}>🗑</button>}
                          </div></td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role legend */}
          <div style={{marginTop:14,background:"#fff",border:"1px solid var(--bd)",borderRadius:12,overflow:"hidden"}}>
            <div className="ch"><div className="ct">🔐 Role Permissions Reference</div></div>
            <div style={{padding:"13px 17px"}}>
              <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:10}} className="resp-5col">
                {[
                  {role:"Super Admin",color:"#DC2626",bg:"#FEF2F2",perms:["All modules","User management","System settings","Delete records","Process payroll"]},
                  {role:"Accounts Manager",color:"#1D4ED8",bg:"#EFF6FF",perms:["Clients & vendors","Ledgers & payments","Expenses","Payroll","Reports"]},
                  {role:"Operations",color:"#B45309",bg:"#FFFBEB",perms:["Trips (full)","Fleet (full)","View dashboard","View reports","No finance"]},
                  {role:"Data Entry",color:"#166534",bg:"#F0FDF4",perms:["Add trips only","Add expenses","No edit/delete","No finance","No settings"]},
                  {role:"Report Viewer",color:"#6D28D9",bg:"#F5F3FF",perms:["Dashboard view","Reports only","No data entry","No finance","Read only"]},
                ].map((r,i)=>(
                  <div key={i} style={{background:r.bg,borderRadius:9,padding:"11px 12px",border:"1px solid "+r.color+"22"}}>
                    <div style={{fontWeight:800,fontSize:12,color:r.color,marginBottom:8}}>{r.role}</div>
                    {r.perms.map((p,j)=>(
                      <div key={j} style={{display:"flex",alignItems:"center",gap:5,marginBottom:4}}>
                        <div style={{width:5,height:5,borderRadius:"50%",background:r.color,flexShrink:0}}/>
                        <span style={{fontSize:11,color:"var(--tx)"}}>{p}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── BACKUP TAB ── */}
      {tab==="backup"&&currentUser?.role==="Super Admin"&&(
        <div>
          <div className="card" style={{maxWidth:680}}>
            <div className="ch" style={{background:"linear-gradient(135deg,#064E3B,#065F46)"}}>
              <div><div className="ct sf" style={{color:"#fff",fontSize:13}}>💾 Data Backup</div><div style={{fontSize:11,color:"#fff8"}}>Download a complete backup of all your ERP data</div></div>
            </div>
            <div className="cp">
              {/* JSON Backup */}
              <div style={{background:"#F0FDF4",border:"1.5px solid #BBF7D0",borderRadius:12,padding:"18px 20px",marginBottom:14}}>
                <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:10}}>
                  <div style={{width:38,height:38,background:"#166534",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>📦</div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#166534"}}>Full JSON Backup</div>
                    <div style={{fontSize:11,color:"#166534",marginTop:2}}>All trips, clients, vendors, fleet, staff, expenses, payroll — machine-readable format</div>
                  </div>
                  <button className="btn b-p" style={{marginLeft:"auto",background:"#166534",borderColor:"#166534"}} onClick={()=>{
                    const data = {
                      exportedAt: new Date().toISOString(),
                      version: "PGT ERP v13",
                      trips, clients, vendors, fleet, staff, expenses, payroll
                    };
                    const blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
                    const url  = URL.createObjectURL(blob);
                    const a    = document.createElement("a");
                    a.href = url;
                    a.download = "PGT_ERP_Backup_"+new Date().toISOString().slice(0,10)+".json";
                    a.click();
                    URL.revokeObjectURL(url);
                    toast("✅ JSON backup downloaded!");
                  }}>⬇ Download JSON</button>
                </div>
                <div style={{fontSize:11,color:"#166534",background:"#DCFCE7",borderRadius:7,padding:"7px 11px"}}>
                  💡 JSON backup can be used to restore data or migrate to a new server. Keep it safe.
                </div>
              </div>

              {/* Excel Backup */}
              <div style={{background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:12,padding:"18px 20px",marginBottom:14}}>
                <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:10}}>
                  <div style={{width:38,height:38,background:"#1D4ED8",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>📊</div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#1D4ED8"}}>Full Excel Backup</div>
                    <div style={{fontSize:11,color:"#1D4ED8",marginTop:2}}>All sheets: Trips, Clients, Vendors, Fleet, Staff, Expenses, Payroll</div>
                  </div>
                  <button className="btn b-p" style={{marginLeft:"auto"}} onClick={()=>{
                    downloadFullExcel({trips,clients,vendors,fleet,staff,expenses,payroll});
                    toast("✅ Full Excel downloaded!");
                  }}>📊 Download Excel</button>
                </div>
                <div style={{fontSize:11,color:"#1D4ED8",background:"#DBEAFE",borderRadius:7,padding:"7px 11px"}}>
                  📋 Downloads a complete Excel workbook with 10 sheets: Summary, Log Book, Clients, Client Ledger, Vendors, Vendor Ledger, Fleet, Staff, Expenses, P&L — all new fields included.
                </div>
              </div>

              {/* Backup Info */}
              <div style={{background:"var(--bg)",border:"1px solid var(--bd)",borderRadius:9,padding:"13px 16px"}}>
                <div style={{fontWeight:700,fontSize:12,color:"var(--nv)",marginBottom:8}}>📋 What is included in JSON backup:</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                  {[
                    ["📦 Trips",fTrips.length+" records"],
                    ["👥 Clients",clients.length+" records"],
                    ["🏠 Vendors",vendors.length+" records"],
                    ["🚛 Fleet",fleet.length+" vehicles"],
                    ["👤 Staff",staff.length+" employees"],
                    ["💳 Expenses",expenses.length+" entries"],
                    ["💰 Payroll History",payroll.length+" runs"],
                  ].map(([l,v],i)=>(
                    <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"5px 9px",background:"var(--wh)",borderRadius:6,border:"1px solid var(--bd)"}}>
                      <span style={{fontSize:11,color:"var(--nv)"}}>{l}</span>
                      <span style={{fontSize:11,fontWeight:700,color:"var(--am)"}}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── DANGER ZONE TAB ── */}
      {tab==="danger"&&currentUser?.role==="Super Admin"&&(
        <div>
          <div style={{background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:14,padding:"18px 20px",marginBottom:16,maxWidth:680}}>
            <div style={{fontWeight:800,fontSize:14,color:"#1D4ED8",marginBottom:6}}>🔧 Maintenance — Recompute Trip Profits</div>
            <div style={{fontSize:12,color:"#1E40AF",marginBottom:12}}>
              Recalculates profit for every trip with the correct formula (includes vendor weight station) and refreshes client/vendor balances. Safe to run anytime.
            </div>
            <button className="btn b-p" onClick={async()=>{
              try{
                const r=await API.recomputeProfits();
                toast(r.message||"Profits recomputed");
              }catch(e){toast("Error: "+e.message);}
            }}>↻ Recompute All Profits & Balances</button>
          </div>
          <div style={{background:"#FEF2F2",border:"2px solid #DC2626",borderRadius:14,overflow:"hidden",maxWidth:680}}>
            <div style={{background:"linear-gradient(135deg,#7F1D1D,#991B1B)",padding:"18px 22px",display:"flex",alignItems:"center",gap:13}}>
              <div style={{fontSize:28}}>🔴</div>
              <div>
                <div style={{fontSize:16,fontWeight:800,color:"#fff",letterSpacing:".3px"}}>DANGER ZONE — Full Application Reset</div>
                <div style={{fontSize:11,color:"#fca5a5",marginTop:3}}>This action is permanent and cannot be undone. All data will be erased.</div>
              </div>
            </div>
            <div style={{padding:"20px 22px"}}>
              {/* Warning list */}
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:18}}>
                {["All trips / log book","All client records & balances","All vendor records & balances","All fleet vehicles","All staff & payroll history","All expenses & cash register","All ledger entries","Builty photos and invoice drafts"].map((item,i)=>(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:7,padding:"6px 10px",background:"#FEF2F2",borderRadius:7,border:"1px solid #FECACA"}}>
                    <span style={{color:"#DC2626",fontWeight:900,fontSize:13}}>✕</span>
                    <span style={{fontSize:12,color:"#7F1D1D",fontWeight:600}}>{item}</span>
                  </div>
                ))}
              </div>
              <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:8,padding:"11px 14px",marginBottom:18,fontSize:12,color:"#92400E"}}>
                ⚠️ <strong>Only Super Admin can perform this action.</strong> This deletes operational data. Company profile, user accounts, and the audit trail are kept. Ensure you have a backup before proceeding. On the live server this button does nothing unless <strong>ALLOW_DATA_RESET</strong> is set, and that variable should stay unset.
              </div>
              {!showReset?(
                <button style={{background:"#DC2626",color:"#fff",border:"none",borderRadius:9,padding:"11px 22px",fontWeight:800,fontSize:13,cursor:"pointer",width:"100%",letterSpacing:".3px"}}
                  onClick={()=>{setShowReset(true);setResetStep(1);}}>
                  ⚠️ I Understand — Show Reset Options
                </button>
              ):(
                <div style={{background:"#fff",border:"1.5px solid #FECACA",borderRadius:10,padding:"18px"}}>
                  {resetStep===1&&(
                    <div>
                      <div style={{fontWeight:800,color:"#991B1B",marginBottom:10,fontSize:14}}>Step 1 of 2 — Enter the security phrase exactly:</div>
                      <div style={{background:"#0F1C34",color:"#F59E0B",fontFamily:"monospace",padding:"10px 14px",borderRadius:7,fontSize:16,fontWeight:800,letterSpacing:"3px",marginBottom:12,textAlign:"center"}}>{RESET_PHRASE}</div>
                      <input style={{width:"100%",padding:"10px 12px",border:"2px solid #FECACA",borderRadius:8,fontSize:14,marginBottom:12,boxSizing:"border-box",fontFamily:"monospace",letterSpacing:"2px",textTransform:"uppercase"}}
                        placeholder="Type the phrase above exactly…"
                        value={resetCode} onChange={e=>setResetCode(e.target.value.toUpperCase())}/>
                      <div style={{display:"flex",gap:9}}>
                        <button style={{flex:1,padding:"9px",border:"1.5px solid var(--bd)",borderRadius:8,cursor:"pointer",background:"#fff",fontWeight:700}}
                          onClick={()=>{setShowReset(false);setResetStep(0);setResetCode("");setResetConfirm("");}}>Cancel</button>
                        <button style={{flex:2,padding:"9px",background:resetCode===RESET_PHRASE?"#DC2626":"#94A3B8",color:"#fff",border:"none",borderRadius:8,cursor:resetCode===RESET_PHRASE?"pointer":"not-allowed",fontWeight:800}}
                          disabled={resetCode!==RESET_PHRASE}
                          onClick={()=>setResetStep(2)}>Continue to Step 2 →</button>
                      </div>
                    </div>
                  )}
                  {resetStep===2&&(
                    <div>
                      <div style={{fontWeight:800,color:"#991B1B",marginBottom:10,fontSize:14}}>Step 2 of 2 — Final Confirmation</div>
                      <div style={{background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,padding:"12px",marginBottom:14,fontSize:13,color:"#7F1D1D",fontWeight:700,textAlign:"center"}}>
                        ⚠️ You are about to permanently delete ALL operational data.<br/>Type <strong>YES DELETE ALL DATA</strong> to confirm.
                      </div>
                      <input style={{width:"100%",padding:"10px 12px",border:"2px solid #DC2626",borderRadius:8,fontSize:14,marginBottom:12,boxSizing:"border-box",fontFamily:"monospace",letterSpacing:"2px",textTransform:"uppercase"}}
                        placeholder="Type: YES DELETE ALL DATA"
                        value={resetConfirm} onChange={e=>setResetConfirm(e.target.value.toUpperCase())}/>
                      <div style={{display:"flex",gap:9}}>
                        <button style={{flex:1,padding:"9px",border:"1.5px solid var(--bd)",borderRadius:8,cursor:"pointer",background:"#fff",fontWeight:700}}
                          onClick={()=>{setShowReset(false);setResetStep(0);setResetCode("");setResetConfirm("");}}>Cancel</button>
                        <button style={{flex:2,padding:"11px",background:resetConfirm==="YES DELETE ALL DATA"?"#7F1D1D":"#94A3B8",color:"#fff",border:"none",borderRadius:8,cursor:resetConfirm==="YES DELETE ALL DATA"?"pointer":"not-allowed",fontWeight:900,fontSize:14}}
                          disabled={resetConfirm!=="YES DELETE ALL DATA"}
                          onClick={async ()=>{
                            if(resetConfirm!=="YES DELETE ALL DATA") return;
                            try {
                              await onFullReset();
                              setShowReset(false);setResetStep(0);setResetCode("");setResetConfirm("");
                              toast("Full reset complete. Audit history was kept.");
                            } catch(e) { toast("Reset did not run: "+e.message); }
                          }}>🔴 PERMANENTLY DELETE ALL DATA</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showForm&&<UserForm init={editU} onClose={()=>{sF(false);sEU(null);}} onSave={async u=>{
        try {
          if(editU) {
            // Strip password if blank — don't send empty string to backend
            const payload = {...u};
            if(!payload.password || !payload.password.trim()) delete payload.password;
            const r = await API.updateUser(u.id, payload);
            // Store only r.data (no password field) to keep state clean
            setUsers(p=>p.map(x=>x.id===u.id?(r?.data||{...u,password:undefined}):x));
            toast("✅ User updated: "+u.name);
          } else {
            // Create new user — must succeed in backend or login will fail
            const r = await API.createUser(u);
            const saved = r?.data||u;
            setUsers(p=>[...p,saved]);
            toast("✅ User created: "+u.name+" · They can now login with their password");
          }
        } catch(e) {
          // Show the real error — do NOT silently save locally
          // A locally-saved user can never login because backend doesn't know them
          const msg = e.message||"Unknown error";
          if(msg.includes("fetch")||msg.includes("Failed")||msg.includes("network")) {
            toast("❌ Cannot reach server — user NOT saved. Check backend connection.");
          } else if(msg.includes("already")||msg.includes("unique")||msg.includes("duplicate")) {
            toast("❌ Email already exists — please use a different email.");
          } else {
            toast("❌ Failed to save user: "+msg);
          }
          // Do NOT add to setUsers — user was not saved in database
        }
      }}/>}
      {del&&<ConfirmDel msg={"Deactivate this user? They will no longer be able to login."} onYes={async()=>{
  try { await API.deleteUser(del).catch(()=>null); } catch(e){}
  setUsers(p=>p.filter(x=>x.id!==del));sd(null);toast("User removed");
}} onNo={()=>sd(null)}/>}
    </div>
  );
};


const LoginPage = ({onLogin}) => {
  const savedEmail = typeof localStorage !== 'undefined' ? (localStorage.getItem('pgt_saved_email')||'') : '';
  const [em,se]=useState(savedEmail); const [pw,sp]=useState("");
  const [err,setErr]=useState(""); const [loading,setLoading]=useState(false);

  const doLogin = async () => {
    if(!em||!pw){setErr("Email and password required");return;}
    setLoading(true); setErr("");
    try {
      const user = await API.login(em.trim(), pw);
      try{localStorage.setItem('pgt_saved_email',em.trim());}catch(e){}
      onLogin(user);
    } catch(e) {
      const isNetErr = e.message?.includes("fetch") || e.message?.includes("Failed") || e.message?.includes("network") || e.message?.includes("502") || e.message?.includes("503") || e.message?.includes("ECONNREFUSED");
      if(isNetErr) setErr("Cannot connect to the server. Start the API and try again.");
      else if(e.message?.toLowerCase().includes("invalid")||e.message?.toLowerCase().includes("credentials")||e.message?.toLowerCase().includes("password")) setErr("Invalid email or password.");
      else setErr(e.message||"Login failed. Please try again.");
    } finally { setLoading(false); }
  };
  return (
    <div className="lw">
      <div className="lc">
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:28}}>
          <div style={{width:48,height:48,borderRadius:13,background:"linear-gradient(135deg,#D97706,#b45309)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22}}>🚛</div>
          <div><div className="sf" style={{fontSize:20,fontWeight:800,color:"var(--nv)",lineHeight:1.15}}>PGT International</div><div style={{fontSize:11,color:"var(--mu)",marginTop:2}}>(Private) Limited — ERP System v3.0</div></div>
        </div>
        <div style={{background:"var(--bg)",borderRadius:9,padding:"10px 13px",marginBottom:20,fontSize:12,color:"var(--mu)"}}>
          📍 {CO.address}<br/>📞 {CO.phone} · NTN: {CO.ntn}<br/>🏦 {CO.bankName} · {CO.bankNum}
        </div>
        {err&&<div style={{background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,padding:"9px 12px",marginBottom:12,fontSize:12,color:"#DC2626",fontWeight:600}}>{err}</div>}
        {[["Email","email",em,se],["Password","password",pw,sp]].map(([l,t,v,sv])=>(
          <div key={l} style={{marginBottom:13}}>
            <label style={{display:"block",fontSize:11,fontWeight:700,color:"var(--mu)",marginBottom:5,textTransform:"uppercase",letterSpacing:".5px"}}>{l}</label>
            <input className="lin" type={t} value={v} onChange={e=>sv(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doLogin()}/>
          </div>
        ))}
        <button className="lbtn" onClick={doLogin} disabled={loading}>{loading?"Signing in…":"Sign In →"}</button>
        <div style={{textAlign:"center",fontSize:12,color:"var(--mu)",marginTop:14}}>{CO.email}</div>
      </div>
    </div>
  );
};

// ─── NAV ──────────────────────────────────────────────────
const NAV = [
  {id:"dashboard",l:"Dashboard",em:"📊",g:"MAIN"},
  {id:"trips",l:"Log Book / Trips",em:"📦",g:"OPERATIONS"},
  {id:"field",l:"Field desk",em:"📱",g:"OPERATIONS"},
  {id:"fleet",l:"Fleet Management",em:"🚛",g:"OPERATIONS"},
  {id:"clients",l:"Clients (Receivable)",em:"👥",g:"ACCOUNTS"},
  {id:"vendors",l:"Vendors (Payable)",em:"🏠",g:"ACCOUNTS"},
  {id:"expenses",l:"Cash Flow",em:"💵",g:"ACCOUNTS"},
  {id:"staff",l:"Staff & Payroll",em:"👤",g:"HR & ADMIN"},
  {id:"reports",l:"Reports & Docs",em:"📋",g:"MANAGEMENT"},
  {id:"fbr",l:"FBR invoices",em:"🧾",g:"ACCOUNTS"},
  {id:"settings",l:"Settings",em:"⚙️",g:"SYSTEM"},
];
const PT={dashboard:"Operations Dashboard",trips:"Log Book & Trip Management",field:"Field desk",fleet:"Fleet Management",clients:"Client Receivables",vendors:"Vendor Payables",expenses:"Cash Flow Management",staff:"Staff & Payroll Management",reports:"Reports & Documents",fbr:"FBR Digital Invoicing",settings:"System Settings"};

// ─── ROLE-BASED ACCESS CONTROL ─────────────────────────────
// Each role defines which pages it can reach and where it lands after login.
// addOnly:true means user can add new records but cannot edit or delete existing ones.
const ROLE_ACCESS = {
  "Super Admin":      { pages:["dashboard","trips","field","fleet","clients","vendors","expenses","staff","reports","fbr","settings"], default:"dashboard" },
  "Manager Finance":  { pages:["dashboard","trips","field","fleet","clients","vendors","expenses","staff","reports","fbr","settings"], default:"dashboard" },
  "Accounts Manager": { pages:["dashboard","clients","vendors","expenses","staff","reports","fbr","settings"],                           default:"clients"   },
  "Operations":       { pages:["trips","field","fleet","clients","vendors"],                                                     default:"trips"     },
  "Data Entry":       { pages:["trips","field","expenses"],                                                                       default:"trips", addOnly:true },
  "Report Viewer":    { pages:["reports"],                                                                                default:"reports"   },
};
const canAccess = (role, pageId) => ROLE_ACCESS[role]?.pages.includes(pageId) ?? false;
const defaultPage = (role) => ROLE_ACCESS[role]?.default ?? "trips";
const isAddOnly  = (role) => ROLE_ACCESS[role]?.addOnly === true;
// Per-page addOnly: Operations can add clients/vendors but not pay/edit/delete them
const isPageAddOnly = (role, pageId) => {
  if(isAddOnly(role)) return true;  // Data Entry is addOnly on all pages
  if(role === "Manager Finance") return false;  // full access like Super Admin
  if(role === "Operations" && (pageId === "clients" || pageId === "vendors")) return true;
  return false;
};

// ─── APP ──────────────────────────────────────────────────
export default function App() {
  const [user,su]=useState(() => API.readSession()); const [page,sp]=useState("dashboard");  // overridden by handleLogin
  const [trips,st]=useState([]); const [clients,sc]=useState([]);
  const [customBanks,setCustomBanks]=useState([]);
  const [vendors,sv]=useState([]); const [fleet,sf]=useState([]);
  const [staff,ss]=useState([]); const [expenses,sExp]=useState([]);
  const [payroll,sPay]=useState([]); const [company,sco]=useState(CO);
  const [sysUsers,setSysUsers]=useState([]);
  const [toastMsg,setToast]=useState("");
  const [printDoc,setPrintDoc]=useState(null);
  const [dataLoading,setDataLoading]=useState(false);
  const [sbOpen,setSbOpen]=useState(false);
  const [customVtypes,sCVT]=useState([]);       // user-defined vehicle types
  const [customProducts,sCPR]=useState([]);     // user-defined products
  const [customDests,sCDST]=useState([]);       // user-defined destinations/routes
  _setPrintDoc = setPrintDoc;
  const toast=m=>{setToast(m);setTimeout(()=>setToast(""),3000)};
  const closeSb=()=>setSbOpen(false);

  // Load all data from API after login
  const loadData = useCallback(async () => {
    setDataLoading(true);
    try {
      const d = await API.fetchAll();
      const trips = d.trips || [];
      const clients = d.clients || [];
      const vendors = d.vendors || [];
      st(trips); sc(clients); sv(vendors); sf(d.fleet);
      // The first load brings only the newest 50 trips so the app opens fast.
      // Bring the rest in the background so every page's filters and totals see all months.
      if ((d.tripTotal || 0) > trips.length) {
        API.fetchTrips({ all: '1' }).then(r => {
          const full = r.data || [];
          if (!full.length) return;
          const ids = new Set(full.map(t => t.id));
          st(prev => [...prev.filter(t => !ids.has(t.id)), ...full]);
        }).catch(() => {});
      }
      if(d.customBanks) setCustomBanks(d.customBanks);
      sExp(d.expenses); ss(d.staff); sPay(d.payroll); setSysUsers(d.users);
      // Load custom options (vehicle types + products) — non-blocking
      try {
        const [cvt,cpr,cdst] = await Promise.all([
          API.fetchOptions('vtype').then(r=>r.data||[]).catch(()=>[]),
          API.fetchOptions('product').then(r=>r.data||[]).catch(()=>[]),
          API.fetchOptions('destination').then(r=>r.data||[]).catch(()=>[]),
        ]);
        sCVT(cvt); sCPR(cpr); sCDST(cdst);
      } catch(e) {}
    } catch(e) {
      // Only show error if it's meaningful — 401 means token issue, tell user clearly
      if(e.message?.includes('Authorization') || e.message?.includes('401') || e.message?.includes('token')) {
        toast("Session error — please log out and log in again");
      } else {
        toast("Error loading data: "+e.message);
      }
    } finally { setDataLoading(false); }
  }, []);

  const handleLogin = useCallback(async (userData) => {
    su(userData);
    sp(defaultPage(userData.role));
  }, []);

  // Full application reset — wipes all operational data
  const handleFullReset = useCallback(async () => {
    await API.resetAllData();
    st([]); sc([]); sv([]); sf([]); ss([]); sExp([]); sPay([]);
  }, []);

  const landedFor = useRef(null);
  useEffect(() => {
    if (!user) return;
    if (!['dashboard', 'clients', 'vendors'].includes(page)) return;
    let live = true;
    API.fetchParties().then(p => {
      if (!live) return;
      sc(p.clients);
      sv(p.vendors);
    }).catch(() => {});
    return () => { live = false; };
  }, [page, user]);
  useEffect(() => {
    if (!user) { landedFor.current = null; return; }
    if (landedFor.current !== user.id) {
      landedFor.current = user.id;
      sp(defaultPage(user.role));
    }
    loadData();
  }, [user, loadData]);

  if(!user) return <><style>{CSS}</style><LoginPage onLogin={handleLogin}/></>;

  if(dataLoading) return (
    <><style>{CSS}</style>
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"var(--bg)"}}>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:48,marginBottom:16}}>🚛</div>
        <div className="sf" style={{fontSize:18,fontWeight:700,color:"var(--nv)",marginBottom:8}}>PGT International ERP</div>
        <div style={{color:"var(--mu)",fontSize:13}}>Loading your data…</div>
      </div>
    </div></>
  );

  const live=trips.filter(t=>t.status==="In Transit").length;
  // Filter nav items to only what this role can access
  const visibleNav = NAV.filter(n=>canAccess(user.role, n.id));
  const groups=[...new Set(visibleNav.map(n=>n.g))];

  return (
    <>
      <style>{CSS}</style>
      <Toast msg={toastMsg}/>
      <PrintModal doc={printDoc} onClose={()=>setPrintDoc(null)}/>
      <div className="app">
        <div className={`sb-overlay ${sbOpen?"show":""}`} onClick={closeSb}/>
        {sbOpen&&<div className="sb-backdrop" onClick={closeSb}/>}
        <div className={`sb ${sbOpen?"open":""}`}>
          <div className="sb-head">
            <div className="sb-logo">
              <div className="sb-icon">🚛</div>
              <div><div className="sb-name">PGT Int'l</div><div className="sb-sub">(Private) Limited</div></div>
            </div>
          </div>
          <div className="sb-nav">
            {groups.map(g=>(
              <div key={g}>
                <div className="nb-grp">{g}</div>
                {visibleNav.filter(n=>n.g===g).map(n=>(
                  <div key={n.id} className={`ni ${page===n.id?"on":""}`} onClick={()=>{sp(n.id);closeSb();}}>
                    <span style={{fontSize:15}}>{n.em}</span><span>{n.l}</span>
                    {n.id==="trips"&&live>0&&<span className="nbdg">{live}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="sb-foot">
            <div style={{fontSize:9,color:"#fff2",padding:"0 8px",marginBottom:6}}>NTN: {company.ntn}</div>
            <div className="sb-user">
              <div className="sb-av">{user.initials}</div>
              <div style={{flex:1}}><div className="sb-uname">{user.name.split(" ")[0]}</div><div className="sb-role">{user.role}</div></div>
              <button style={{background:"none",border:"none",cursor:"pointer",color:"#fff5",fontSize:15}} onClick={()=>{ API.clearSession(); su(null); }} title="Logout">⇥</button>
            </div>
          </div>
        </div>

        <div className="mn">
          <div className="topbar">
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              <button className={`hmb ${sbOpen?"open":""}`} onClick={()=>setSbOpen(o=>!o)} aria-label="Toggle menu">
                <span/><span/><span/>
              </button>
              <div>
                <div className="tb-title">{PT[page]}</div>
                <div className="tb-sub">{company.name} · {company.address}</div>
              </div>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:9}}>
              <div style={{fontSize:11,color:"var(--mu)",background:"var(--bg)",padding:"5px 11px",borderRadius:7,border:"1px solid var(--bd)"}}>
                📅 {new Date().toLocaleDateString("en-PK",{day:"2-digit",month:"short",year:"numeric"})}
              </div>
            </div>
          </div>
          <div className="page">
            {/* Access guard — block pages the role cannot reach */}
            {!canAccess(user.role, page) ? (
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"60vh",gap:16}}>
                <div style={{fontSize:52}}>🔒</div>
                <div style={{fontSize:20,fontWeight:800,color:"var(--nv)"}}>Access Restricted</div>
                <div style={{fontSize:13,color:"var(--mu)",textAlign:"center",maxWidth:360}}>
                  Your role <strong style={{color:"var(--am)"}}>({user.role})</strong> does not have permission to view this page.
                </div>
                <button className="btn b-p" onClick={()=>sp(defaultPage(user.role))}>
                  ← Go to My Dashboard
                </button>
              </div>
            ) : (<>
            {page==="dashboard"&&<Dashboard trips={trips} clients={clients} vendors={vendors} fleet={fleet} expenses={expenses} go={sp} userRole={user.role}/>}
            {page==="trips"&&<TripsPage trips={trips} setTrips={st} clients={clients} setClients={sc} vendors={vendors} setVendors={sv} fleet={fleet} staff={staff} toast={toast} customVtypes={customVtypes} setCVT={sCVT} customProducts={customProducts} setCPR={sCPR} customDests={customDests} setCDST={sCDST} addOnly={isAddOnly(user.role)}/>}
            {page==="field"&&<FieldPage toast={toast}/>}
            {page==="fleet"&&<FleetPage fleet={fleet} setFleet={sf} trips={trips} toast={toast} addOnly={isAddOnly(user.role)}/>}
            {page==="clients"&&<ClientsPage clients={clients} setClients={sc} trips={trips} toast={toast} addOnly={isPageAddOnly(user.role,"clients")} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
            {page==="vendors"&&<VendorsPage vendors={vendors} setVendors={sv} trips={trips} toast={toast} addOnly={isPageAddOnly(user.role,"vendors")} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
            {page==="expenses"&&<ExpensesPage expenses={expenses} setExpenses={sExp} trips={trips} clients={clients} vendors={vendors} staff={staff} payroll={payroll} toast={toast} addOnly={isAddOnly(user.role)}/>}
            {page==="staff"&&<StaffPage staff={staff} setStaff={ss} payroll={payroll} setPayroll={sPay} toast={toast} addOnly={isAddOnly(user.role)} userRole={user.role}/>}
            {page==="reports"&&<ReportsPage trips={trips} clients={clients} vendors={vendors} fleet={fleet} staff={staff} expenses={expenses} payroll={payroll} toast={toast}/>}
            {page==="fbr"&&<FbrDesk toast={toast} section="queue"/>}
            {page==="settings"&&<SettingsPage company={company} setCompany={sco} users={sysUsers} setUsers={setSysUsers} currentUser={user} onFullReset={handleFullReset} toast={toast} trips={trips} clients={clients} vendors={vendors} fleet={fleet} staff={staff} expenses={expenses} payroll={payroll}/>}
            </>)}
          </div>
        </div>
      </div>
      <AskPgt role={user.role} onNavigate={sp} canOpen={(id) => canAccess(user.role, id)} />
    </>
  );
}

// ─── API INTEGRATION NOTES ────────────────────────────────────
// Vendor save/delete: VendorsPage uses same pattern as ClientsPage
// Fleet save/delete: FleetPage uses setFleet which is passed from App
// Staff/Payroll: Uses setStaff and setPayroll from App state
// Expenses: Uses setExpenses from App state
// All mutations call API first, then update local React state on success
// This ensures UI is always in sync with the database
