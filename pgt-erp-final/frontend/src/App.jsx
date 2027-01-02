import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { builtyKey, builtyMessage, tripsWithBuilty, usualJobs } from './lib/tripShortcuts.js';
import PaidDialog from './pages/PaidDialog.jsx';
import DeliveredDialog from './pages/DeliveredDialog.jsx';
import BackupPanel from './pages/BackupPanel.jsx';
import PayrollDialog, { karachiToday, PayrollGaps, PayrollRecord } from './pages/PayrollDialog.jsx';
import { monthDays, monthLabel, monthsText, payrollGaps, payrollNote, salariesDue, salaryDate, shiftMonth } from './lib/payrollMonth.js';
import * as API from "./api.js";
import { downloadFullExcel, downloadLedgerExcel, downloadTableExcel, downloadTripsExcel } from './excel.js';
import {
  BILLED_STATUSES,
  computeTripProfit,
  expectedProfit,
  isBilled,
} from './lib/balances.js';
import { computeGstInvoice, tripWhtRate, whtLabel, whtRateOn, WHT_RATES } from './lib/tax.js';
import { amountParts, partsTotal, buildClientLedger, buildVendorLedger, ledgerForPeriod, partyLedgers, periodName, periodRange, receivablesAging } from './lib/statement.js';
import NavIcon from './lib/NavIcon.jsx';
import { assetNo, assetTable, assetTotals, dayText, isHere } from './lib/assets.js';
import { companyProfit } from './lib/companyProfit.js';
import { cashOutflowParts } from './lib/dashboardCash.js';
import { payrollRunsNotInExpenses, withRunningBalance, paidOut } from './lib/payrollCash.js';
import AssetsPage from './pages/AssetsPage.jsx';
import LimitedCashPage from './pages/LimitedCashPage.jsx';
import LimitedReceiptsPage from './pages/LimitedReceiptsPage.jsx';
import AdminFundsPage from './pages/AdminFundsPage.jsx';
import {VendorFundsBar,TripVendorPayment} from './pages/TripVendorFunds.jsx';
import { LIMITED, LIMITED_HEAD_GROUPS, PROVINCES as TRIP_PROVINCES, cleanLimits, limitedPages, limitsOf, limitsSummary } from './lib/limits.js';
import DashboardView from './pages/DashboardView.jsx';
import FieldPage from './pages/FieldPage.jsx';
import AuditPanel from './pages/AuditPanel.jsx';
import DataHealth, { PaidTripsCard } from './pages/DataHealth.jsx';
import FbrDesk from './pages/FbrDesk.jsx';
import { AskPgt, AgentKeysPanel } from './pages/AskPgt.jsx';
import { PROVINCES } from './lib/fbrCatalog.js';
import { ask, tell, AskHost, ASK_CSS } from './lib/ask.jsx';
import { RowMenu, useTableHelper } from './lib/RowMenu.jsx';
import { CommandBar, PageSkeleton, MODERN_CSS, useTheme } from './lib/modern.jsx';
import LoginView from './pages/LoginView.jsx';
import { rateHint, statusCounts, periodOptions } from './lib/hints.js';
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

// Dark banner shared by page headers, modals and the dashboard hero.
const HERO = 'radial-gradient(90% 160% at 100% 0%,#23457F 0%,transparent 60%),#0D1A33';
// ─── COMPANY & HELPERS ─────────────────────────────────────
const CO = { name:"PGT International (Private) Limited", ntn:"B223032", phone:"0300-1210706", email:"ceo@pgtinternational.com", address:"PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal", bankName:"Allied Bank Limited (ABL)", bankAccount:"PGT International Pvt Ltd", bankNum:"ABL #0016" };
const pkr = n => n == null ? "—" : "Rs " + Number(n).toLocaleString("en-PK");
const uid = () => Math.random().toString(36).slice(2,9);
// Local calendar date. toISOString() is UTC, which gives yesterday's date before 5 am in Pakistan.
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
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
  .lh-scope{background:#FEF3C7;color:#7C2D12;padding:7px 24px;font-size:11.5px;font-weight:600}
  .lh-scope small{display:block;font-weight:500;font-size:10px;margin-top:2px}
  .lh-addr{background:#162036;padding:6px 24px;font-size:9.5px;color:#94A3B8;display:flex;gap:16px}
  /* TABLE — wrap by default so wide reports do not shrink the page */
  .tw{overflow-x:auto;margin-top:14px}
  table{width:100%;border-collapse:collapse;font-size:11.5px}
  thead tr{background:#F0F4F9}
  th{text-align:left;padding:8px 11px;font-size:10px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.6px;border-bottom:2px solid #E2E8F0;white-space:normal;word-break:break-word}
  td{padding:7px 11px;border-bottom:1px solid #F1F5F9;white-space:normal;word-break:break-word;vertical-align:middle}
  td.nowrap, th.nowrap, td.r{white-space:nowrap}
  .dense td,.dense th{padding:6px 5px;font-size:9.5px;letter-spacing:0;word-break:normal}
  tbody tr:nth-child(even){background:#FAFBFE}
  tbody tr:last-child td{border-bottom:none}
  .r{text-align:right}.gn{color:#166534;font-weight:700}.rd{color:#DC2626;font-weight:700}.am{color:#D97706;font-weight:700}.nv{color:#1B2A4A;font-weight:700}
  .tot,tbody tr.tot:nth-child(n){background:#1B2A4A;color:#fff;font-weight:800}.tot td{border-bottom:none;padding:9px 11px}
  .tot .gn{color:#86EFAC}.tot .rd{color:#FCA5A5}.tot .am{color:#FBBF24}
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
const BASE_VTYPES = ["Flat Bed","20 Ft Container","40 Ft Container","40 Ft Half Body","Double 20 Ft","Other"];
const BASE_PRODUCTS = ["Cotton Bales","Lactose","Feed","Pumice Stone","Soyabean Meal","Natural Rubber","Paper Reels","Crockery","Chemicals","Other"];
const ROLES = ["Super Admin","Manager Finance","Accounts Manager","Operations","Data Entry","Report Viewer"];
const DEPTS = ["Operations","Accounts","Administration","Logistics","HR"];
const POSITIONS = ["Port Supervisor","Operations Manager","Accounts Manager","Driver","Data Entry Operator","Office Boy","Dispatcher","Mechanic","Security Guard","HR Manager"];

// ─── CSS ─────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&display=swap');
/* Line icons drawn in place of emoji on screen. Printed documents are not affected. */
@font-face{font-family:'Sora';font-weight:600;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'Sora';font-weight:700;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'Sora';font-weight:800;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'DM Sans';font-weight:400;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'DM Sans';font-weight:500;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'DM Sans';font-weight:600;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
@font-face{font-family:'DM Sans';font-weight:700;src:url('/fonts/pgt-icons.woff2') format('woff2');unicode-range:U+2139,U+23F0,U+23F1,U+267B,U+2696,U+2699,U+26A0,U+26D4,U+2705,U+2709,U+270F,U+2713,U+2715,U+274C,U+2795,U+2B07,U+1F3C5,U+1F3E0,U+1F3E2,U+1F3E5,U+1F3E6,U+1F464,U+1F465,U+1F477,U+1F4A1,U+1F4AC,U+1F4B0,U+1F4B3,U+1F4B5,U+1F4B8,U+1F4BE,U+1F4C4,U+1F4C5,U+1F4C8,U+1F4CA,U+1F4CB,U+1F4CD,U+1F4D0,U+1F4D2,U+1F4DE,U+1F4E4,U+1F4E5,U+1F4E6,U+1F4F1,U+1F504,U+1F50D,U+1F510,U+1F512,U+1F513,U+1F525,U+1F527,U+1F534,U+1F5A8,U+1F5D1,U+1F5FA,U+1F69B,U+1F6E1,U+1F932,U+1F9ED,U+1F9FE}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--nv:#1B2A4A;--nv2:#243558;--am:#C77700;--am2:#FFB020;--gn:#16A34A;--rd:#DC2626;--bg:#F1F4F9;--wh:#FFF;--bd:#E4E9F1;--tx:#1E293B;--mu:#64748B;--lt:#F8FAFC}
body{font-family:'DM Sans',sans-serif;background:var(--bg);color:var(--tx);font-size:14px}
::-webkit-scrollbar{width:5px;height:5px}::-webkit-scrollbar-thumb{background:#CBD5E1;border-radius:8px}
input,select,textarea,button{font-family:inherit}
.sf{font-family:'Sora',sans-serif}
.app{display:flex;min-height:100vh}
.sb{width:236px;background:#0D1A33;display:flex;flex-direction:column;position:fixed;height:100vh;z-index:100}
.sb-head{padding:18px 14px;border-bottom:1px solid #FFFFFF22}
.sb-logo{display:flex;align-items:center;gap:10px}
.sb-icon{width:36px;height:36px;border-radius:11px;background:#FFB020;color:#1B1300;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0}
.sb-name{font-family:'Sora',sans-serif;font-size:13px;font-weight:800;color:#fff;line-height:1.2}
.sb-sub{font-size:13px;color:#FFFFFF55;font-weight:500}
.sb-nav{flex:1;overflow-y:auto;padding:8px}
.nb-grp{font-size:13px;font-weight:500;color:#94A3B8;padding:14px 10px 5px}
.ni{display:flex;align-items:center;gap:11px;padding:9px 10px;border-radius:8px;cursor:pointer;color:#B6C0D3;font-size:13px;font-weight:500;transition:all .15s;margin-bottom:1px}
.ni:hover{background:#FFFFFF11;color:#fff}
.ni.on{background:#FFFFFF1A;color:#fff;font-weight:600}
.ni.on svg{color:#FFB020}
.nbdg{margin-left:auto;background:#FFB020;color:#1B1300;border-radius:20px;font-size:13px;font-weight:800;padding:2px 7px}
.sb-foot{padding:10px 12px;border-top:1px solid #FFFFFF22}
.sb-user{display:flex;align-items:center;gap:9px;padding:8px;border-radius:9px;background:#FFFFFF11}
.sb-av{width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#C77700,#b45309);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#fff;flex-shrink:0}
.sb-uname{font-size:13px;font-weight:700;color:#FFFFFFDD}
.sb-role{font-size:13px;color:#FFFFFF55}
.mn{margin-left:236px;flex:1;min-width:0;display:flex;flex-direction:column;min-height:100vh}
.topbar{background:#fff;border-bottom:1px solid var(--bd);height:58px;padding:0 24px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:50}
.tb-title{font-family:'Sora',sans-serif;font-size:16px;font-weight:700;color:var(--nv)}
.tb-sub{font-size:13px;color:var(--mu);margin-top:1px}
.page{padding:22px 24px;flex:1}
.btn{display:inline-flex;align-items:center;gap:6px;padding:9px 15px;border-radius:11px;font-size:13px;font-weight:600;cursor:pointer;border:none;transition:all .15s;white-space:nowrap}
.btn:active{transform:scale(.97)}
.b-p{background:#0D1A33;color:#fff}.b-p:hover{background:#243558}
.btn:disabled{opacity:.45;cursor:default}
.btn:focus-visible,.tab:focus-visible{outline:2px solid #FFB020;outline-offset:2px}
.b-o{background:#fff;color:var(--nv);border:1px solid var(--bd)}.b-o:hover{border-color:var(--nv);background:var(--lt)}
.b-g{background:#0B7F63;color:#fff}.b-g:hover{background:#0B7F63}
.b-r{background:#FEF2F2;color:var(--rd);border:1px solid #FECACA}.b-r:hover{background:#FEF2F2}
.b-am{background:#FFB020;color:#1B1300}.b-am:hover{background:#FFC24D}
.b-pu{background:#FFB020;color:#1B1300}.b-pu:hover{background:#FFC24D}
.b-teal{background:#0B7F63;color:#fff}.b-teal:hover{background:#0B7F63}
.b-sm{padding:7px 12px;font-size:13px}
.b-xs{padding:6px 10px;font-size:13px;border-radius:9px}
.kg{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:18px}
.kc{background:#fff;border:1px solid var(--bd);border-radius:18px;padding:18px 20px}
.stat{background:#fff;border:1px solid var(--bd);border-radius:18px;padding:16px 18px;display:flex;align-items:center;gap:13px;min-width:0}
.stat>div:last-child{min-width:0}
.stat>div:last-child>div:first-child{white-space:nowrap;font-size:clamp(14px,1.25vw,18px)!important}
.stat-i{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;font-size:20px;flex-shrink:0}
.stat-l{font-size:13px;color:var(--mu);margin-top:3px}
.ki{width:42px;height:42px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-size:20px;margin-bottom:10px}
.kv{font-family:'Sora',sans-serif;font-size:20px;font-weight:700;letter-spacing:-.5px;color:var(--nv)}
.kl{font-size:13px;color:var(--mu);margin-top:2px}
.kd{font-size:13px;margin-top:4px;color:var(--mu)}
.card{background:#fff;border:1px solid var(--bd);border-radius:18px;overflow:hidden}
.ch{padding:16px 20px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;gap:10px}
.ct{font-family:'Sora',sans-serif;font-size:14px;font-weight:700;color:var(--nv)}
.cp{padding:16px 18px}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse}
thead tr{background:#F8FAFC}
th{text-align:left;padding:11px 14px;font-size:13px;font-weight:500;color:var(--mu);border-bottom:1px solid var(--bd);white-space:nowrap}
td{padding:12px 14px;font-size:13px;border-bottom:1px solid #F1F5F9;white-space:nowrap;vertical-align:middle;font-variant-numeric:tabular-nums}
tbody tr:hover{background:#F8FAFC}
tbody tr:last-child td{border-bottom:none}
.bdg{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:20px;font-size:13px;font-weight:700}
.bdt{width:5px;height:5px;border-radius:50%}
.fstrip{display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.fsel{border:1px solid var(--bd);border-radius:11px;padding:9px 11px;font-size:13px;color:var(--tx);outline:none;background:#fff;cursor:pointer}
.srch{position:relative}
.srch input{border:1px solid var(--bd);border-radius:11px;padding:9px 11px 9px 34px;font-size:13px;outline:none;width:210px;background:#fff;transition:all .15s}
.srch span{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--mu);font-size:13px;pointer-events:none}
.ss{display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.sp{background:#fff;border:1px solid var(--bd);border-radius:16px;padding:14px 18px;min-width:130px;flex:1}
.spl{font-size:13px;color:var(--mu)}
.spv{font-family:'Sora',sans-serif;font-size:20px;letter-spacing:-.4px;font-weight:700;color:var(--nv);margin-top:1px}
.mov{position:fixed;inset:0;background:#00000070;display:flex;align-items:center;justify-content:center;z-index:200;padding:16px;backdrop-filter:blur(2px)}
.mod{background:#fff;border-radius:20px;width:100%;max-width:740px;max-height:90vh;overflow-y:auto;box-shadow:0 24px 60px #0000003A}
.mod-sm{max-width:480px}
.mod-lg{max-width:920px}
.mh{padding:16px 20px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:#fff;z-index:1;border-radius:20px 20px 0 0}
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
.flab{font-size:13px;font-weight:500;color:var(--mu)}
.flab .r{color:var(--rd)}
.fc{border:1px solid #CBD5E1;border-radius:11px;padding:10px 12px;font-size:13px;color:var(--tx);outline:none;transition:border .15s;background:#fff;width:100%}
.fc:focus,.srch input:focus,.fsel:focus,.lin:focus{border-color:#1E40AF;box-shadow:0 0 0 3px #1E40AF22}
.fc-b{background:#EFF6FF;border-color:#BFDBFE;color:#1D4ED8;font-weight:700}
.fc-g{background:#F0FDF4;border-color:#BBF7D0;color:#166534;font-weight:700}
.sec{background:var(--lt);border:1px solid var(--bd);border-radius:14px;padding:16px;margin-bottom:12px}
.sec-t{font-family:'Sora',sans-serif;font-size:13px;font-weight:700;color:var(--nv);margin-bottom:10px}
.lhdr{border-radius:16px;padding:18px 20px;margin-bottom:13px;display:flex;justify-content:space-between;align-items:center}
.lp{font-family:'Sora',sans-serif;font-size:14px;font-weight:700}
.lb{font-family:'Sora',sans-serif;font-size:20px;font-weight:800;color:var(--am2)}
.bars{display:flex;align-items:flex-end;gap:6px;height:120px}
.bg2{display:flex;align-items:flex-end;gap:3px;flex:1}
.bbar{border-radius:4px 4px 0 0;min-width:10px;cursor:pointer}
.blabs{display:flex;justify-content:space-around;margin-top:5px}
.blab{font-size:13px;color:var(--mu);text-align:center;flex:1}
.rg{display:grid;grid-template-columns:repeat(3,1fr);gap:13px}
.rc{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:16px;transition:all .15s}
.rc:hover{border-color:#1D4ED8;box-shadow:0 4px 18px #1D4ED815;transform:translateY(-2px)}
.rci{width:42px;height:42px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:20px;margin-bottom:10px}
.tog{width:38px;height:21px;border-radius:20px;cursor:pointer;position:relative;border:none;transition:background .2s}
.tog::after{content:"";position:absolute;width:15px;height:15px;border-radius:50%;background:#fff;top:3px;left:3px;transition:transform .2s;box-shadow:0 1px 3px #00000033}
.tog.on{background:var(--gn)}.tog.on::after{transform:translateX(17px)}
.tog.off{background:#CBD5E1}
.pp{display:inline-flex;align-items:center;gap:6px;border-radius:8px;padding:5px 11px;margin-bottom:12px;font-size:13px;font-weight:700}
.lw{min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(80% 90% at 85% 0%,#243558 0%,transparent 60%),#0D1A33}
.lc{background:#fff;border-radius:20px;padding:42px;width:420px;box-shadow:0 32px 80px #0000004D}
.lin{width:100%;border:1.5px solid var(--bd);border-radius:9px;padding:11px 13px;font-size:14px;color:var(--tx);outline:none;transition:all .18s;background:var(--bg)}
.lin:focus{border-color:var(--nv);background:#fff}
.lbtn{width:100%;background:#FFB020;color:#1B1300;border:none;border-radius:12px;padding:13px;font-size:16px;font-weight:700;font-family:'Sora',sans-serif;cursor:pointer;transition:all .18s;margin-top:8px}
.lbtn:hover{background:#FFC24D;transform:translateY(-1px)}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.g23{display:grid;grid-template-columns:2fr 1fr;gap:14px}
.c-gn{color:var(--gn)}.c-rd{color:var(--rd)}.c-am{color:var(--am)}.c-nv{color:var(--nv)}.c-mu{color:var(--mu)}
.fw7{font-weight:700}.fw8{font-weight:800}
.mb14{margin-bottom:14px}
.toast{position:fixed;top:18px;right:18px;z-index:999;background:#fff;border:1px solid var(--bd);border-radius:12px;padding:12px 16px;box-shadow:0 8px 24px #00000020;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;border-left:4px solid var(--gn);min-width:280px;animation:tin .25s ease}
@keyframes tin{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}
hr.dv{border:none;border-top:1px solid var(--bd);margin:14px 0}
.tabs{display:flex;gap:4px;margin-bottom:16px;background:#E4E9F1;border-radius:14px;padding:4px;max-width:100%;overflow-x:auto;scrollbar-width:none}
.tab{padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer;border:none;background:none;color:var(--mu);border-radius:11px;white-space:nowrap;flex-shrink:0;transition:background .15s}
.tab:hover{color:var(--nv)}
.tab.on{color:var(--nv);background:#fff;box-shadow:0 1px 3px #0D1A3322}
.adv-warn{background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;padding:4px 9px;font-size:13px;color:#B45309;font-weight:700}
.adv-ok{background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:4px 9px;font-size:13px;color:#166534;font-weight:700}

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
  .stat{padding:13px;gap:10px}
  .stat-i{width:34px;height:34px;border-radius:11px;font-size:16px}
  .spv{font-size:16px}
  .sp{padding:12px 14px}

  /* Report grid: 1 col */
  .rg{grid-template-columns:1fr}

  /* Filter strip: wrap */
  .fstrip{flex-wrap:wrap;gap:6px}
  .fstrip .btn{font-size:13px;padding:7px 11px}
  .srch input{width:100% !important}
  .srch{flex:1 1 100%;min-width:0}
  .fsel{flex:1 1 40%;min-width:0}
  .page input[type="date"]{flex:1 1 38%;min-width:118px}
  .resp-kpi5,.cf-kpi{gap:9px !important}

  /* Stats strip: wrap */
  .ss{flex-wrap:wrap;gap:7px}
  .sp{flex:1;min-width:calc(50% - 7px)}

  /* Forms: 1 col */
  .fg2,.fg3,.fg4{grid-template-columns:1fr}
  .g2,.g23{grid-template-columns:1fr}

  /* Tables: scroll */
  .tw{overflow-x:auto;-webkit-overflow-scrolling:touch}
  td,th{font-size:13px;padding:8px 10px}

  /* Cards */
  .card{border-radius:10px}
  .ch{flex-wrap:wrap;gap:8px;padding:11px 13px}
  .ch .btn{font-size:13px;padding:5px 9px}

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

  .resp-kpi5,.resp-5col{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr !important}
  .resp-6col{grid-template-columns:repeat(2,1fr) !important}
  .resp-report-grid{grid-template-columns:1fr 1fr !important}
  .cf-kpi{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr 1fr !important}
  .resp-6col{grid-template-columns:repeat(3,1fr) !important}

  /* Payroll table action buttons */
  .b-xs{padding:3px 7px;font-size:13px}
  .resp-report-grid .btn{min-height:40px;font-size:13px;border-radius:11px}
  .rep-dl{align-items:flex-start !important}
  .rep-dl>div{text-align:left !important}
}

/* Responsive chart grid */
.resp-chart{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
@media(max-width:900px){.resp-chart{grid-template-columns:1fr !important}}

/* Phones: one report card and one side of the trip form at a time */
@media(max-width:560px){
  .resp-report-grid,.trip-sides{grid-template-columns:minmax(0,1fr) !important}
}

/* Small phones: ≤ 400px */
@media(max-width:400px){
  .resp-kpi5,.resp-5col{grid-template-columns:repeat(2,1fr) !important}
  .resp-3col{grid-template-columns:1fr !important}
  .resp-6col{grid-template-columns:repeat(2,1fr) !important}
  .kg{grid-template-columns:repeat(2,minmax(0,1fr))}
  .sp{min-width:calc(50% - 6px)}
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

  /* Trip filter bar: stack inputs */
  input[type="date"]{min-width:0;flex:1}

  /* Tables: min font */
  td,th{white-space:nowrap}

  /* Action buttons in tables: smaller */
  .b-xs{padding:2px 6px;font-size:13px}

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

/* ── ONE LOOK FOR EVERY PAGE (Dec 2026) ─────────────────────
   Text sizes: 13 small, 14 body, 16 titles, 20 figures, 26 big figures.
   Colours: navy, amber for the main button, blue for client money,
   orange for vendor money, green for profit and paid, red for late and remove. */
:root{--bl:#1D4ED8;--bl-t:#EFF6FF;--or:#C2410C;--or-t:#FFF7ED;--gn-t:#F0FDF4;--rd-t:#FEF2F2;--am-t:#FFFBEB;--sh:0 1px 2px #0D1A330F,0 4px 14px -6px #0D1A331A}
body{line-height:1.45;-webkit-font-smoothing:antialiased}
.sb-sub,.nbdg,.sb-role{font-size:13px}
.nbdg{padding:1px 8px}

/* Page header: title, one plain line, then the page's own buttons */
.topbar{height:auto;min-height:68px;padding:12px 28px;gap:16px}
.tb-title{font-size:20px;line-height:1.25;letter-spacing:-.3px;font-weight:700;margin:0}
.tb-sub{font-size:14px;color:var(--mu);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-date{font-size:13px;color:var(--mu);background:var(--lt);padding:6px 12px;border-radius:999px;border:1px solid var(--bd);white-space:nowrap}
.page{padding:24px 28px 40px}
.b-main{background:#FFB020;color:#1B1300;font-weight:700;padding:10px 18px;box-shadow:0 1px 0 #0D1A331A}.b-main:hover{background:#FFC24D}
.card,.stat,.kc,.sp{box-shadow:var(--sh)}
.card{border-radius:16px}
.ch{padding:14px 20px}
.ct{font-size:16px}
.fstrip{gap:10px;margin-bottom:16px}

/* Calm tables: quiet headings, numbers on the right, one ⋯ menu per row */
th{font-size:13px;font-weight:600;color:var(--mu);background:var(--lt);padding:11px 16px}
td{font-size:14px;padding:12px 16px;border-bottom:1px solid #F1F5F9}
th[data-num],td[data-num]{text-align:right}
tbody tr{transition:background .12s}
tbody tr:hover{background:#F8FAFC}
tr.row-go{cursor:pointer}
tr.row-go:hover td:nth-child(2){color:var(--bl)}
.rm-cell{width:52px;text-align:right}
.rm{display:inline-flex}
.rm-btn{width:34px;height:34px;border-radius:10px;border:1px solid transparent;background:none;color:var(--mu);cursor:pointer;display:grid;place-items:center}
.rm-btn:hover,.rm-btn[aria-expanded="true"]{background:var(--bg);border-color:var(--bd);color:var(--nv)}
.rm-btn:focus-visible{outline:2px solid #FFB020;outline-offset:2px}
.rm-menu{position:fixed;z-index:300;min-width:210px;background:#fff;border:1px solid var(--bd);border-radius:14px;padding:6px;box-shadow:0 18px 40px -16px #0D1A3366;display:flex;flex-direction:column;gap:2px}
.rm-menu .btn,.rm-menu a.btn{width:100%;justify-content:flex-start;background:none;border:0;color:var(--tx);font-size:14px;font-weight:500;padding:9px 12px;border-radius:9px;text-decoration:none}
.rm-menu .btn:hover,.rm-menu .btn:focus-visible{background:var(--bg);outline:none}
.rm-menu .btn.b-r{color:var(--rd)}.rm-menu .btn.b-r:hover{background:var(--rd-t)}
.gst-tag{margin-left:8px;font-size:13px;font-weight:600;color:var(--bl);background:var(--bl-t);border:1px solid #BFDBFE;padding:1px 8px;border-radius:999px;vertical-align:1px}

/* Phone: bottom bar for the main pages */
.pbar{display:none}
@media(max-width:768px){
  .topbar{min-height:60px;padding:10px 14px}
  .tb-title{font-size:16px}
  .tb-sub{display:block;font-size:13px}
  .tb-date{display:none}
  .page{padding:14px 12px calc(88px + env(safe-area-inset-bottom))}
  .pbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:120;background:#fff;border-top:1px solid var(--bd);padding:6px 6px calc(6px + env(safe-area-inset-bottom));box-shadow:0 -6px 20px -12px #0D1A3340}
  .pbar button{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;border:0;background:none;color:var(--mu);font-size:13px;font-weight:600;padding:6px 2px;border-radius:12px;cursor:pointer;min-height:52px}
  .pbar button.on{color:var(--nv);background:var(--am-t)}
  .pbar button.on svg{color:#C77700}
  .b-main{padding:11px 16px}
  .aq-fab{bottom:calc(84px + env(safe-area-inset-bottom))!important}
  .toast{top:auto;bottom:calc(84px + env(safe-area-inset-bottom));left:12px;right:12px}

  /* Tables become cards: one card per row, the column name on the left */
  table[data-cards],table[data-cards] tbody,table[data-cards] tr,table[data-cards] td{display:block;width:100%}
  table[data-cards] thead{display:none}
  table[data-cards] tbody tr{position:relative;background:#fff;border:1px solid var(--bd);border-radius:14px;margin:0 0 10px;padding:10px 14px;box-shadow:var(--sh)}
  .tw:has(table[data-cards]){padding:10px 10px 0;background:var(--bg)}
  table[data-cards] td{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:5px 0;border:0;white-space:normal;text-align:right;font-size:14px}
  table[data-cards] td::before{content:attr(data-label);flex-shrink:0;text-align:left;font-size:13px;font-weight:500;color:var(--mu)}
  table[data-cards] td[data-label=""]::before{content:none}
  table[data-cards] td[data-label="#"]{display:none}
  table[data-cards] td:nth-child(2){font-size:16px;font-weight:700;color:var(--nv)}
  table[data-cards] td.rm-cell{position:absolute;top:6px;right:6px;width:auto;padding:0}
  table[data-cards] td:nth-child(2){padding-right:40px}
  table[data-cards] tr:hover{background:#fff}
  table[data-cards] tfoot,table[data-cards] tfoot tr,table[data-cards] tfoot td{display:block;width:100%}
}

`;

// ─── SHARED COMPONENTS ─────────────────────────────────────
const Bdg = ({s,cfg}) => { const c = cfg?.[s]||{bg:"#F1F5F9",c:"#64748B",d:"#94A3B8"}; return <span className="bdg" style={{background:c.bg,color:c.c}}><span className="bdt" style={{background:c.d}}/>{s}</span>; };
const MX = ({onClick}) => <button className="mx" onClick={onClick}>✕</button>;
const Srch = ({v,oc,ph="Search…"}) => <div className="srch"><span>🔍</span><input value={v} onChange={e=>oc(e.target.value)} placeholder={ph}/></div>;
const Tog = ({on,onClick}) => <button className={`tog ${on?"on":"off"}`} onClick={onClick}/>;
// Errors read red with their reason; good news reads green. A delete can carry an Undo.
const BAD_NOTE = /^\s*(❌|⚠)|\b(error|failed|not saved|could not|couldn't|cannot|can't|denied|refused|not allowed|try again)\b/i;
export const noteTone = m => (BAD_NOTE.test(String(m || '')) ? 'bad' : 'ok');
const tidyNote = m => String(m || '').replace(/^\s*(✅|❌|⚠️?|✓)\s*/u, '');
const Toast = ({msg,onClose}) => {
  if (!msg) return null;
  const text = typeof msg === 'string' ? msg : msg.text;
  const tone = (typeof msg === 'object' && msg.tone) || noteTone(text);
  return (
    <div className={`toast ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <span className="t-ic" aria-hidden="true">{tone === 'bad' ? '!' : '✓'}</span>
      <span>{tidyNote(text)}</span>
      {msg.undo && <button type="button" className="t-act" onClick={() => { onClose(); msg.undo(); }}>Undo</button>}
      <button type="button" className="t-x" onClick={onClose} aria-label="Close notice">×</button>
    </div>
  );
};
const ConfirmDel = ({msg,onYes,onNo}) => (
  <div className="mov"><div className="mod mod-sm">
    <div className="mh"><span className="mt">⚠ Confirm Delete</span><MX onClick={onNo}/></div>
    <div className="mb"><p style={{fontSize:14,lineHeight:1.6}}>{msg}</p></div>
    <div className="mft"><button className="btn b-o" onClick={onNo}>Cancel</button><button className="btn b-r" onClick={onYes}>🗑 Delete</button></div>
  </div></div>
);

// Balance formulas live in ./lib/balances.js. Ledger rows live in ./lib/statement.js.

/** A few choices side by side, all in view, one of them chosen. */
const Choices = ({label,options,value,onPick,faded=false}) => (
  <div role="group" aria-label={label} style={{opacity:faded?.5:1,display:"flex",border:"1px solid var(--bd)",borderRadius:11,overflow:"hidden",background:"#fff"}}>
    {options.map(([v,text],i)=>(
      <button key={v} type="button" aria-pressed={value===v} onClick={()=>onPick(v)}
        style={{flex:1,minHeight:42,padding:"0 6px",border:0,borderLeft:i?"1px solid var(--bd)":0,cursor:"pointer",fontSize:13,fontWeight:value===v?700:500,
          background:value===v?"#1B2A4A":"transparent",color:value===v?"#fff":"var(--tx)"}}>{text}</button>
    ))}
  </div>
);

// ─── TRIP MODAL ────────────────────────────────────────────
// Freight modes: lumpSum (direct Rs amount) | perTon (weight × rate)
// Profit = client freight + client halting + client weigh station − vendor freight + munshiyana − vendor halting − vendor weigh station.
// Local / shift charges are passed on to the client, so they do not change profit.
// Halting charges: recorded but NOT deducted from PGT profit (paid by vehicle owner)
/** Per ton or lump sum, for one side of the trip. */
const FreightBy = ({value, onPick}) => (
  <div className="tf-mode" role="group" aria-label="Freight by">
    {[["perTon","Per ton"],["lumpSum","Lump sum"]].map(([m,l])=>
      <button key={m} type="button" aria-pressed={value===m} onClick={()=>onPick(m)}>{l}</button>)}
  </div>
);
/** A new trip like an earlier one: the job and its rates, never what belongs to one vehicle. */
const copyOfTrip = t => {
  const perC = t.freightMode==="perTon", perV = t.vFreightMode==="perTon";
  return {
    date: today(), client: t.client, broker: t.broker, route: t.route||"", product: t.product||"", vtype: t.vtype||"40 Ft Container",
    province: t.province||"Punjab", freightMode: t.freightMode||"lumpSum", cRate: perC ? (t.cRate||"") : "", cFreight: "",
    vFreightMode: t.vFreightMode||"lumpSum", vRate: perV ? (t.vRate||"") : "", vFreight: "", munshiyana: String(t.munshiyana||0),
    isGSTInvoice: !!t.isGSTInvoice, gstPct: t.gstPct||"16", gstDeduct20: !!t.gstDeduct20, status: "Booked",
  };
};
const TripModal = ({init,provinces=null,clients,vendors,vehicles,staff=[],trips=[],customVtypes,setCVT,customProducts,setCPR,customDests,setCDST,addClient,addVendor,onClose,onSave,vendorFunds=false}) => {
  const isEdit = !!init?.id;
  const fromEasy = !isEdit && !!init?.fromEasyForm; // opened with Full form from the easy New Trip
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
    vtype:"40 Ft Container", product:"", route:"", province:provinces?.[0]||"Punjab", weight:"",
    freightMode:"lumpSum", cRate:"", cFreight:"",
    vFreightMode:"lumpSum", vRate:"", vFreight:"",
    munshiyana:"0", localShift:"0", clientHalting:"0", vendorHalting:"0",
    weightStationCharges:"0", vendorWeightStation:"0",
    driverId:"", driverName:"", driverPhone:"",
    isGSTInvoice:false, gstPct:"16", gstDeduct20:false, whtPct:String(whtRateOn(today())),
    gstAmount:0, incomeTax:0, invoiceTotal:0,
    profit:"", status:"Booked"
  };
  const drivers = (staff||[]).filter(e => e.status === "Active");
  const [saving,setSaving] = useState(false);
  const [usedJob,setUsedJob] = useState(null);
  const [f,sf] = useState(init ? {
    ...blank, ...init,
    weight: init.weight||"",
    cRate:  init.cRate||"",   freightMode: init.freightMode||"lumpSum",
    vRate:  init.vRate||"",   vFreightMode: init.vFreightMode||"lumpSum",
    clientHalting:          init.clientHalting!==undefined ? String(init.clientHalting) : String(init.haltingCharges||"0"),
    vendorHalting:          init.vendorHalting!==undefined ? String(init.vendorHalting) : "0",
    weightStationCharges:   init.weightStationCharges||"0",
    // A limited user may add trips of their own provinces only.
    province:               provinces&&!provinces.includes(init.province||"Punjab") ? provinces[0] : (init.province||"Punjab"),
    vendorWeightStation:    init.vendorWeightStation||"0",
    driverId:               init.driverId||"",
    driverName:             init.driverName||"",
    driverPhone:            init.driverPhone||"",
    isGSTInvoice:           init.isGSTInvoice||false,
    gstPct:                 init.gstPct||"16",
    gstDeduct20:            init.gstDeduct20||false,
    // A rate chosen in the easy form stays; otherwise the rate follows the trip date.
    whtPct:                 String(isEdit ? tripWhtRate(init) : (init.whtPicked && init.whtPct) ? init.whtPct : whtRateOn(init.date||today())),
  } : blank);

  const applyCustomDriver = () => {
    const name = customDriverName.trim();
    if (!name) { tell("Enter driver name"); return; }
    sf(p => ({ ...p, driverId: "", driverName: name, driverPhone: customDriverPhone.trim() }));
    sADR(false);
  };

  // The new client or vendor is added to its list first, because a trip can only be saved for one that is there.
  const addParty = async (field, name, list, add, done) => {
    const n = name.trim().replace(/\s+/g," ");
    if (!n) return;
    try {
      const party = list.find(x=>x.name.toLowerCase()===n.toLowerCase()) || await add(n);
      upd(field, party.name); done();
    } catch(e) { tell(e.status===403 ? "Your login cannot add a new name. Ask your manager to add it first." : e.message); }
  };
  const saveNewClient = () => addParty("client", newClientName, clients, addClient, ()=>{sNCL("");sACL(false);});
  const saveNewVendor = () => addParty("broker", newVendorName, vendors, addVendor, ()=>{sNVN("");sAVN(false);});

  // upd("field", value), or upd({several: values})
  const upd = (k,v) => {
    const n = typeof k==='object' ? {...f,...k} : {...f,[k]:v};
    // A filled-in rate belongs to that client, so it is cleared when another client is chosen.
    if(k==='client' && v!==f.client && !isEdit && (usedJob||init)) {
      if(n.freightMode==="perTon"){ n.cRate=""; n.cFreight=""; }
      if(n.vFreightMode==="perTon"){ n.vRate=""; n.vFreight=""; }
      setUsedJob(null);
    }
    // Auto-apply client GST settings when client is selected
    if(k==='client' && v) {
      const cl = clients.find(c=>c.name===v);
      // Moving from a GST client to one without GST must not leave the tax switched on.
      if(!cl?.isGSTClient && clients.find(c=>c.name===f.client)?.isGSTClient) { n.isGSTInvoice=false; n.gstDeduct20=false; }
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
    // Step 4: incomeTax = totalInvoice × 6% or 7%, as chosen
    // Step 5: gstDeduction = gstRaw × 20% (only if gstDeduct20, applied separately at end)
    // Step 6: netReceivable = totalInvoice − incomeTax − gstDeduction
    {
      // On a new trip the tax rate follows the trip date until someone chooses one.
      if(k==='whtPct') n.whtPicked = true;
      else if(!isEdit && !n.whtPicked) n.whtPct = String(whtRateOn(n.date));
      const tax = computeGstInvoice({
        cFreight: cf, clientHalting: ch, gstPct: n.gstPct,
        gstDeduct20: n.gstDeduct20, isGSTInvoice: n.isGSTInvoice, whtPct: n.whtPct,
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
  const jobs = useMemo(()=>isEdit||init?[]:usualJobs(trips,f.client,vendors),[isEdit,init,trips,f.client,vendors]);
  // An old number is not questioned again when the trip is only edited.
  const builtyNote = isEdit&&builtyKey(init.builty)===builtyKey(f.builty) ? "" : builtyMessage(f.builty,tripsWithBuilty(trips,f.builty,isEdit?f.id:null));
  // Freight mode toggle helper
  const ModeBtn = ({mode, current, onChange, labels}) => (
    <div style={{display:"flex",gap:0,marginBottom:10,borderRadius:7,overflow:"hidden",border:"1.5px solid #E4E9F1"}}>
      {["lumpSum","perTon"].map(m=>(
        <button key={m} type="button"
          style={{flex:1,padding:"5px 0",fontSize:13,fontWeight:700,cursor:"pointer",border:"none",
            background:current===m?"#1B2A4A":"#F8FAFC",
            color:current===m?"#fff":"#64748B",transition:"all .15s"}}
          onClick={()=>onChange(m)}>
          {m==="lumpSum"?"💰 Lump Sum":"⚖ Per Ton"}
        </button>
      ))}
    </div>
  );

  // ── Saving ─────────────────────────────────────────────
  // What every trip needs, in the order the boxes appear.
  const missingNow = () => [
    !f.date && "Date", !f.client && "Client", !f.broker && "Vendor", !f.route?.trim() && "Route",
    !f.vehicle?.trim() && "Vehicle number",
  ].filter(Boolean);
  const [tried,setTried] = useState(false);
  const needs = k => tried && !String(f[k]??"").trim();
  const saveTrip = async (next=false,vendorPayment=false) => {
    const missing = missingNow();
    if(missing.length){ setTried(true); tell("Please fill in: "+missing.join(", ")); return; }
    const cFr  = parseFloat(f.cFreight)||0;
    const vFr  = parseFloat(f.vFreight)||0;
    if(!cFr && !vFr && !(await ask("Save this trip without freight?\n\nNo freight is written for the client or the vendor.",{yes:"Save without freight",no:"Go back"}))) return;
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
      if (!customDriverName.trim() && !drvName) { tell("Enter driver name or pick staff"); return; }
      if (customDriverName.trim()) {
        drvId = null;
        drvName = customDriverName.trim();
        drvPhone = customDriverPhone.trim() || null;
      }
    }
    const payload = {...f, id:isEdit?f.id:uid(), fromEasyForm:undefined, whtPicked:undefined,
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
      whtPct:Number(f.whtPct),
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
      const ok=(await ask("Save anyway as a confirmed duplicate?\n\n"+blockers.join("\n"),{yes:"Save as duplicate",no:"Go back"}));
      if(!ok) return;
      payload.confirmDuplicate=true;
    } else if(warnings.length){
      const ok=(await ask("Save this trip anyway?\n\n"+warnings.join("\n"),{yes:"Save trip",no:"Go back"}));
      if(!ok) return;
    }
    if(builtyNote){
      if(!(await ask("Save with this builty number anyway?\n\n"+builtyNote,{yes:"Save with this builty",no:"Go back"}))) return;
      payload.confirmBuilty=true;
    }
    // The form closes only after the trip is saved, so nothing typed is lost if saving fails.
    setSaving(true);
    const ok = await onSave(payload,{vendorPayment});
    if(!ok){ setSaving(false); return; }
    if(!next || payload.status==="Paid"){ onClose(); return; }
    // The next vehicle of the same job: everything stays except what belongs to one vehicle.
    setSaving(false); setTried(false); sADR(false); sCDN(""); sCDP("");
    upd({ vehicle:"", weight:"", builty:"", bl:"", driverId:"", driverName:"", driverPhone:"",
      ...(f.freightMode==="perTon"?{cFreight:""}:{}), ...(f.vFreightMode==="perTon"?{vFreight:""}:{}) });
    setAdded(n=>n+1);
    setTimeout(()=>document.querySelector('.tf input[data-first]')?.focus(),40);
  };
  const [added,setAdded] = useState(0);

  const amt = v => parseFloat(v)||0;
  const box = (label, el, {req=false, note=null, wide=false, k=null}={}) => (
    <label className={"tf-box"+(wide?" wide":"")+(k&&needs(k)?" need":"")}>
      <span className="tf-lab">{label}{req&&<i> *</i>}</span>{el}{note}
    </label>
  );
  const plus = (title, onClick) => <button type="button" className="tf-plus" title={title} aria-label={title} onClick={onClick}>+</button>;
  const addOption = async (category, value, setList, field, done) => {
    const v = value.trim(); if(!v) return;
    try{ const r=await API.createOption({category,value:v}); setList(p=>[...p,r.data]); if(field) upd(field,v); done(); }catch(err){ tell(err.message); }
  };
  const smallAdd = (show, value, setValue, onAdd, onCancel, ph) => show && (
    <div className="tf-add"><input className="fc" autoFocus placeholder={ph} value={value} onChange={e=>setValue(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();onAdd();}if(e.key==="Escape")onCancel();}}/>
      <button type="button" className="tf-ok" onClick={onAdd}>Add</button><button type="button" className="tf-no" onClick={onCancel}>✕</button></div>
  );
  const num = (field, ph="0", rest={}) => <input className="fc" type="number" inputMode="decimal" placeholder={ph} value={f[field]} onChange={e=>upd(field,e.target.value)} {...rest}/>;
  const clientBill = f.isGSTInvoice ? amt(f.invoiceTotal)+amt(f.weightStationCharges) : amt(f.cFreight)+amt(f.clientHalting)+amt(f.weightStationCharges);
  const vendorOwed = amt(f.vFreight)+amt(f.vendorHalting)+amt(f.vendorWeightStation)-amt(f.munshiyana);
  const low = amt(f.cFreight)>0 && isLowMarginTrip({cFreight:amt(f.cFreight),profit:pv});
  const checks = (()=>{ const cFr=amt(f.cFreight), vFr=amt(f.vFreight); return findTripAnomalies({...f,cFreight:cFr,vFreight:vFr,profit:pv},trips,isEdit?f.id:null); })();

  return (
    <div className="mov"><div className="mod tf" style={{maxWidth:860}}>
      <style>{TF_CSS}</style>
      <div className="mh" style={{background:HERO}}>
        <span className="mt" style={{color:"#fff"}}>{isEdit?"Edit trip":"New trip"}{added>0&&<small className="tf-added"> · {added} saved</small>}</span>
        <MX onClick={onClose}/>
      </div>

      <div className="mb">
        {!isEdit&&init&&<div className="tf-info">
          {fromEasy
            ? <>Everything you wrote is here, munshiyana included. Check it, add anything else, then save.</>
            : <>Copied from an earlier trip: client, vendor, route, product, vehicle type{(init.cRate||init.vRate)?" and rates per ton. Check that the rates are still right.":"."} Now write the vehicle, weight and builty.</>}
        </div>}

        {/* 1. Trip */}
        <section className="tf-sec">
          <h3><span>1</span>Trip</h3>
          <div className="tf-grid">
            {box("Date", <input className="fc" type="date" value={f.date} onChange={e=>upd("date",e.target.value)}/>, {req:true,k:"date"})}
            {box("Client", <>
              <div className="tf-pick">
                <select className="fc" value={f.client} onChange={e=>upd("client",e.target.value)}>
                  <option value="">Choose client…</option>{clients.map(c=><option key={c.id} value={c.name}>{c.name.split(",")[0]}</option>)}
                </select>{plus("Add a new client",()=>sACL(v=>!v))}
              </div>
              {smallAdd(addingClient,newClientName,sNCL,saveNewClient,()=>{sNCL("");sACL(false);},"New client name")}
            </>, {req:true,k:"client"})}
            {box("Vendor / broker", <>
              <div className="tf-pick">
                <select className="fc" value={f.broker} onChange={e=>upd("broker",e.target.value)}>
                  <option value="">Choose vendor…</option>{vendors.map(v=><option key={v.id} value={v.name}>{v.name}</option>)}
                </select>{plus("Add a new vendor",()=>sAVN(v=>!v))}
              </div>
              {smallAdd(addingVendor,newVendorName,sNVN,saveNewVendor,()=>{sNVN("");sAVN(false);},"New vendor name")}
            </>, {req:true,k:"broker"})}
          </div>
          {jobs.length>0&&<div className="tf-jobs">
            <span className="tf-lab">This client's usual trips. Press one to fill in the vendor, route and rates.</span>
            <div>{jobs.map(({trip:t,details})=>{
              const on=usedJob===t.id;
              return <button key={t.id} type="button" aria-pressed={on} onClick={()=>{setUsedJob(t.id);upd({...details,
                  // Freight worked out from the old rate must not stay behind.
                  ...(f.freightMode==="perTon"?{cFreight:""}:{}),...(f.vFreightMode==="perTon"?{vFreight:""}:{})});}}>
                <strong>{t.route}</strong><span>{[t.product,t.broker].filter(Boolean).join(" · ")}</span>
                <small>Last on {fmtDate(t.date)}{t.freightMode==="perTon"&&t.cRate?`, Rs ${Number(t.cRate).toLocaleString()} per ton`:""}</small>
              </button>;
            })}</div>
          </div>}
          <div className="tf-grid">
            {box("Route", <>
              <div className="tf-pick">
                <input className="fc" list="tf-routes" placeholder="e.g. Kachi Pakki to Karachi" value={f.route} onChange={e=>upd("route",e.target.value)}/>
                {plus("Save this route in the list",()=>sADST(v=>!v))}
              </div>
              <datalist id="tf-routes">{[...new Set([...DESTS,...(trips||[]).slice(-300).map(t=>t.route).filter(Boolean)])].map(d=><option key={d} value={d}/>)}</datalist>
              {smallAdd(addingDest,newDest||f.route,sNDST,()=>addOption("destination",newDest||f.route,setCDST,"route",()=>{sNDST("");sADST(false);}),()=>sADST(false),"Route to save")}
            </>, {req:true,k:"route"})}
            {box("Product", <>
              <div className="tf-pick">
                <select className="fc" value={f.product} onChange={e=>upd("product",e.target.value)}>
                  <option value="">Choose…</option>{[...new Set([...PRODUCTS,f.product])].filter(Boolean).map(p=><option key={p}>{p}</option>)}
                </select>{plus("Add a product",()=>sAPR(v=>!v))}
              </div>
              {smallAdd(addingProduct,newProduct,sNPR,()=>addOption("product",newProduct,setCPR,"product",()=>{sNPR("");sAPR(false);}),()=>sAPR(false),"e.g. Steel coils")}
            </>)}
            {box("Vehicle type", <>
              <div className="tf-pick">
                <select className="fc" value={f.vtype} onChange={e=>upd("vtype",e.target.value)}>
                  {[...new Set([...VTYPES,f.vtype])].filter(Boolean).map(v=><option key={v}>{v}</option>)}
                </select>{plus("Add a vehicle type",()=>sAVT(v=>!v))}
              </div>
              {smallAdd(addingVtype,newVtype,sNVT,()=>addOption("vtype",newVtype,setCVT,"vtype",()=>{sNVT("");sAVT(false);}),()=>sAVT(false),"e.g. 60 Ft Lowbed")}
            </>)}
            {box("Province", <select className="fc" value={f.province} onChange={e=>upd("province",e.target.value)}>
              {(provinces||TRIP_PROVINCES).map(p=><option key={p}>{p}</option>)}</select>)}
          </div>
        </section>

        {/* 2. Vehicle */}
        <section className="tf-sec veh">
          <h3><span>2</span>Vehicle and papers</h3>
          <div className="tf-grid">
            {box("Vehicle number", <>
              <input className="fc" data-first list="tf-vehicles" autoCapitalize="characters" placeholder="JW-6444" value={f.vehicle} onChange={e=>upd("vehicle",e.target.value)}/>
              <datalist id="tf-vehicles">{vehicles.map(v=><option key={v.id} value={v.reg}/>)}</datalist>
            </>, {req:true,k:"vehicle"})}
            {box("Weight (ton)", num("weight","38.05",{step:"0.01"}), {note: (f.freightMode==="perTon"||f.vFreightMode==="perTon")&&!amt(f.weight) ? <span className="tf-hint">Needed for freight per ton</span> : null})}
            {box("Builty number", <input className="fc" inputMode="numeric" placeholder="12688" value={f.builty} onChange={e=>upd("builty",e.target.value)}/>,
              {note: builtyNote ? <span className="tf-warn" role="status">{builtyNote}</span> : (!String(f.builty||"").trim()&&BILLED_STATUSES.includes(f.status) ? <span className="tf-hint">Add it if you have it</span> : null)})}
            {box("BL number", <input className="fc" placeholder="MERA33836900" value={f.bl} onChange={e=>upd("bl",e.target.value)}/>)}
            {box("Driver", !addingDriver ? <>
              <div className="tf-pick">
                <select className="fc" value={f.driverId||""} onChange={e=>{
                  const id=e.target.value; const d=drivers.find(x=>x.id===id);
                  sCDN(""); sCDP(""); sf(p=>({...p, driverId:id, driverName:d?d.name:"", driverPhone:d?.phone||""}));
                }}>
                  <option value="">{!f.driverId&&f.driverName?`Outside driver: ${f.driverName}`:"No driver"}</option>
                  {drivers.map(d=><option key={d.id} value={d.id}>{d.name}{d.pos?` (${d.pos})`:""}</option>)}
                </select>
                {plus("Outside driver, not on the staff list",()=>{sADR(true);sCDN(f.driverId?"":(f.driverName||""));sCDP(f.driverId?"":(f.driverPhone||""));})}
              </div>
            </> : <div className="tf-driver">
              <input className="fc" autoFocus placeholder="Outside driver's name" value={customDriverName} onChange={e=>sCDN(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();applyCustomDriver();} if(e.key==="Escape")sADR(false);}}/>
              <input className="fc" inputMode="tel" placeholder="Phone" value={customDriverPhone} onChange={e=>sCDP(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();applyCustomDriver();} if(e.key==="Escape")sADR(false);}}/>
              <div className="tf-pick"><button type="button" className="tf-ok" onClick={applyCustomDriver}>Use driver</button><button type="button" className="tf-no" onClick={()=>sADR(false)}>✕</button></div>
            </div>)}
            {box("Status", <select className="fc" value={f.status} onChange={e=>upd("status",e.target.value)}>{Object.keys(ST).map(s=><option key={s}>{s}</option>)}</select>)}
          </div>
        </section>

        {/* 3. Money */}
        <section className="tf-sec money">
          <h3><span>3</span>Money</h3>
          <div className="tf-money" role="table" aria-label="Client and vendor amounts">
            <div className="tf-mrow head" role="row"><span/><b role="columnheader">Client pays PGT</b><b role="columnheader">PGT pays vendor</b></div>
            <div className="tf-mrow" role="row"><span className="tf-lab">Freight by</span><FreightBy value={f.freightMode} onPick={m=>upd("freightMode",m)}/><FreightBy value={f.vFreightMode} onPick={m=>upd("vFreightMode",m)}/></div>
            <div className="tf-mrow" role="row">
              <span className="tf-lab">{f.freightMode==="perTon"||f.vFreightMode==="perTon"?"Rate per ton / lump sum":"Lump sum"}</span>
              {f.freightMode==="perTon" ? num("cRate","12,200") : num("cFreight","410,000")}
              {f.vFreightMode==="perTon" ? num("vRate","11,700") : num("vFreight","320,000")}
            </div>
            {(f.freightMode==="perTon"||f.vFreightMode==="perTon")&&<div className="tf-mrow" role="row">
              <span className="tf-lab">Freight</span>
              <output className="tf-auto">{f.freightMode==="perTon"?(amt(f.cFreight)?pkr(amt(f.cFreight)):"—"):pkr(amt(f.cFreight))}</output>
              <output className="tf-auto">{f.vFreightMode==="perTon"?(amt(f.vFreight)?pkr(amt(f.vFreight)):"—"):pkr(amt(f.vFreight))}</output>
            </div>}
            <div className="tf-mrow" role="row"><span className="tf-lab">Weigh station</span>{num("weightStationCharges")}{num("vendorWeightStation")}</div>
            <div className="tf-mrow" role="row"><span className="tf-lab">Halting (waited over 24h)</span>{num("clientHalting")}{num("vendorHalting")}</div>
          </div>
          {[["c","the client pays",f.freightMode],["v","the vendor gets",f.vFreightMode]].map(([side,who,mode])=>{
            const h=rateHint(trips,{client:f.client,route:f.route,mode,side,excludeId:init?.id,
              rate:mode==="perTon"?(side==="c"?f.cRate:f.vRate):(side==="c"?f.cFreight:f.vFreight)});
            if(!h) return null;
            const unit=mode==="perTon"?" a ton":"";
            return <div key={side} className={`tf-smart${side==="v"?" v":""}`} role="note">
              What {who} is {Math.abs(h.pct)}% {h.pct>0?"above":"below"} this client's last {h.n} trips on this route, which averaged {pkr(h.avg)}{unit}. Check before saving.
            </div>;
          })}
          <div className="tf-grid">
            {box("Munshiyana / bank charge", num("munshiyana"), {note:<span className="tf-hint">Taken from the vendor, adds to PGT profit</span>})}
            {box("Local / shift charges", num("localShift"), {note:<span className="tf-hint">Charged to client and paid out, not in profit</span>})}
            {box("GST", <>
              <Choices label="GST" value={f.isGSTInvoice?String(f.gstPct):"0"} onPick={v=>upd(v==="0"?{isGSTInvoice:false}:{isGSTInvoice:true,gstPct:v})}
                options={[["0","No GST"],...[...new Set(["15","16",...(f.isGSTInvoice?[String(f.gstPct)]:[])])].map(r=>[r,r+"%"])]}/>
              {f.isGSTInvoice&&<span className="tf-tick"><input type="checkbox" checked={f.gstDeduct20} onChange={e=>upd("gstDeduct20",e.target.checked)}/>Deduct 20% from GST</span>}
            </>)}
            {box("Withholding tax", <Choices label="Withholding Tax" faded={!f.isGSTInvoice} value={f.whtPct} onPick={v=>upd("whtPct",v)} options={WHT_RATES.map(r=>[String(r),r+"%"])}/>,
              {note:<span className="tf-hint">{f.isGSTInvoice?"Taken off the bill after GST":"Counts only with GST"}</span>})}
          </div>
        </section>

        {(checks.warnings.length>0||checks.blockers.length>0)&&<div className="tf-checks" role="status">
          {checks.blockers.map((m,i)=><div key={"b"+i} className="bad">{m}</div>)}
          {checks.warnings.map((m,i)=><div key={"w"+i}>{m}</div>)}
        </div>}
      </div>

      <div className="tf-foot">
        <div className="tf-sum">
          <div><small>Client bill{f.isGSTInvoice?" (after tax)":""}</small><b>{pkr(clientBill)}</b></div>
          <div><small>Vendor gets</small><b>{pkr(vendorOwed)}</b></div>
          <div className={pv<0?"bad":low?"warn":"good"}><small>{pv<0?"Loss":"PGT profit"}{amt(f.cFreight)>0?` · ${margin}%`:""}</small><b>{pkr(pv)}</b></div>
        </div>
        <div className="tf-btns">
          <button className="btn b-o" disabled={saving} onClick={onClose}>Cancel</button>
          {!isEdit&&<button className="btn b-o" disabled={saving} onClick={()=>saveTrip(true)} title="Save, then keep the client, vendor, route and rates for the next vehicle">Save and add next vehicle</button>}
          {vendorFunds&&<button className="btn b-o" disabled={saving} onClick={()=>saveTrip(false,true)}>Save &amp; Vendor Payment</button>}
          <button className="btn b-p" disabled={saving} onClick={()=>saveTrip(false)}>{saving?"Saving…":isEdit?"Save changes":"Save trip"}</button>
        </div>
      </div>
    </div></div>
  );
};

// The one trip form: three numbered parts, the same box sizes everywhere, and the totals always in view.
const TF_CSS = `
.tf .mb{padding:14px 20px 6px}
.tf-added{font-size:13px;font-weight:600;opacity:.85}
.tf-info{background:#EFF6FF;border:1px solid #BFDBFE;color:#1E40AF;border-radius:10px;padding:9px 12px;font-size:13px;line-height:1.5;margin-bottom:12px}
.tf-sec{border:1px solid var(--bd);border-radius:14px;padding:14px 16px 16px;margin-bottom:12px;background:#fff}
.tf-sec h3{display:flex;align-items:center;gap:9px;font:700 14px 'Sora',sans-serif;color:var(--nv);margin:0 0 12px}
.tf-sec h3 span{width:24px;height:24px;border-radius:50%;background:var(--nv);color:#fff;display:grid;place-items:center;font-size:13px}
.tf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 14px;align-items:start}
.tf-grid+.tf-grid,.tf-jobs+.tf-grid,.tf-money+.tf-grid{margin-top:12px}
.tf-box{display:flex;flex-direction:column;gap:5px;min-width:0}
.tf-box.need .fc{border-color:#DC2626;background:#FEF2F2}
.tf-lab{font-size:13px;font-weight:600;color:var(--mu)}
.tf-lab i{color:#DC2626;font-style:normal}
.tf .fc{height:40px;padding:0 11px;font-size:14px}
.tf-pick{display:flex;gap:6px;min-width:0}.tf-pick>.fc{flex:1;min-width:0}
.tf-plus{flex:0 0 40px;height:40px;border:1px solid #CBD5E1;border-radius:11px;background:#F8FAFC;color:var(--nv);font-size:20px;font-weight:700;cursor:pointer}
.tf-plus:hover{border-color:var(--nv)}
.tf-add,.tf-driver{display:flex;gap:6px;flex-wrap:wrap}.tf-add .fc{flex:1;min-width:120px}.tf-driver .fc{flex:1 1 120px}
.tf-ok{height:40px;padding:0 14px;border:0;border-radius:11px;background:var(--gn);color:#fff;font-weight:700;cursor:pointer}
.tf-no{height:40px;width:40px;border:1px solid #CBD5E1;border-radius:11px;background:#fff;cursor:pointer}
.tf-hint{font-size:13px;color:var(--mu);line-height:1.35}
.tf-warn{font-size:13px;color:#B45309;font-weight:600;line-height:1.35}
.tf-tick{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--tx);margin-top:4px}.tf-tick input{width:17px;height:17px;accent-color:#1D4ED8}
.tf-jobs{margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--lt)}
.tf-jobs>div{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin-top:8px}
.tf-jobs button{text-align:start;padding:8px 11px;border:1.5px solid var(--bd);border-radius:10px;background:#fff;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:1px;color:var(--nv)}
.tf-jobs button[aria-pressed=true]{border-color:var(--am);background:#FFFBEB}
.tf-jobs strong{font-size:13px}.tf-jobs span{font-size:13px;color:var(--tx)}.tf-jobs small{font-size:13px;color:var(--mu)}
.tf-money{display:flex;flex-direction:column;gap:8px}
.tf-mrow{display:grid;grid-template-columns:minmax(120px,1fr) minmax(0,1.3fr) minmax(0,1.3fr);gap:10px 14px;align-items:center}
.tf-mrow.head b{font-size:13px;color:var(--nv)}
.tf-mode{display:flex;border:1px solid #CBD5E1;border-radius:11px;overflow:hidden;height:40px}
.tf-mode button{flex:1;border:0;background:#fff;font-size:13px;font-weight:600;color:var(--mu);cursor:pointer}
.tf-mode button+button{border-left:1px solid #CBD5E1}
.tf-mode button[aria-pressed=true]{background:var(--nv);color:#fff}
.tf-auto{height:40px;display:flex;align-items:center;padding:0 11px;border-radius:11px;background:var(--lt);font-weight:700;color:var(--nv);font-variant-numeric:tabular-nums}
.tf-checks{border:1px solid #FDE68A;background:#FFFBEB;border-radius:12px;padding:9px 12px;font-size:13px;color:#92400E;display:flex;flex-direction:column;gap:3px;margin-bottom:8px}
.tf-checks .bad{color:#DC2626;font-weight:700}
.tf-foot{position:sticky;bottom:0;background:#fff;border-top:1px solid var(--bd);padding:10px 20px 12px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;z-index:1}
.tf-sum{display:flex;gap:18px;flex:1;min-width:0;flex-wrap:wrap}
.tf-sum div{display:flex;flex-direction:column}.tf-sum small{font-size:13px;color:var(--mu)}.tf-sum b{font-size:16px;color:var(--nv);font-variant-numeric:tabular-nums}
.tf-sum .good b{color:#166534}.tf-sum .warn b{color:#B45309}.tf-sum .bad b{color:#DC2626}
.tf-btns{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
/* App colours: navy for trip, amber for vehicle, blue for the client, orange for the vendor, green for profit */
.tf .mb{background:var(--bg)}
.tf-sec{border:0;border-top:4px solid var(--nv);box-shadow:0 1px 2px #0D1A3314}
.tf-sec.veh{border-top-color:#FFB020}.tf-sec.veh h3 span{background:#FFB020;color:#1B1300}
.tf-sec.money{border-top-color:var(--gn)}.tf-sec.money h3 span{background:var(--gn)}
.tf-sec h3 span{background:var(--nv)}
.tf-plus{background:#FFB020;border-color:#FFB020;color:#1B1300}.tf-plus:hover{background:#FFC24D;border-color:#FFC24D}
.tf-jobs{background:#FFFBEB;border:1px solid #FED7AA}
.tf-jobs button[aria-pressed=true]{border-color:#FFB020;background:#FFFBEB}
.tf-mrow.head b{padding:6px 10px;border-radius:9px;text-align:center}
.tf-mrow.head b:nth-child(2){background:#DBEAFE;color:#1D4ED8}.tf-mrow.head b:nth-child(3){background:#FFFBEB;color:#B45309}
.tf-mrow>:nth-child(2) .fc,.tf-mrow>.fc:nth-child(2){background:#F1F5F9;border-color:#BFDBFE}
.tf-mrow>:nth-child(3) .fc,.tf-mrow>.fc:nth-child(3){background:#FFF7ED;border-color:#FED7AA}
.tf-mrow>.tf-mode:nth-child(2) button[aria-pressed=true]{background:#1D4ED8}
.tf-mrow>.tf-mode:nth-child(3) button[aria-pressed=true]{background:#C2410C}
.tf-mrow>output:nth-child(2){background:#DBEAFE;color:#1D4ED8}.tf-mrow>output:nth-child(3){background:#FFFBEB;color:#B45309}
.tf-foot{background:linear-gradient(90deg,#0D1A33,#1B2A4A);border-top:0}
.tf-sum small{color:#B6C0D3}.tf-sum b{color:#fff}
.tf-sum .good b{color:#16A34A}.tf-sum .warn b{color:#FFC24D}.tf-sum .bad b{color:#FECACA}
.tf-foot .b-o{background:transparent;color:#fff;border-color:#FFFFFF55}.tf-foot .b-o:hover{background:#FFFFFF1A}
.tf-foot .b-p{background:#FFB020;color:#1B1300}.tf-foot .b-p:hover{background:#FFC24D}
@media(max-width:760px){
  .tf-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tf-mrow{grid-template-columns:minmax(84px,.8fr) minmax(0,1fr) minmax(0,1fr);gap:8px}
  .tf-foot{padding:10px 14px calc(10px + env(safe-area-inset-bottom))}
  .tf-btns{width:100%}.tf-btns .btn{flex:1}
}
@media(max-width:460px){.tf-grid{grid-template-columns:1fr}.tf-sum{gap:12px}}
`;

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
      <div className="mh"><span className="mt">{isEdit?"✏ Edit Payment":(type==="client"?"💰 Record Receipt":"💳 Record Payment")}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div style={{background:"var(--bg)",borderRadius:9,padding:"11px 14px",marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:14,color:"var(--nv)"}}>{party.name}</div>
          <div style={{fontSize:13,color:"var(--mu)",marginTop:2}}>Balance: <strong style={{color:type==="client"?"var(--nv)":"var(--rd)"}}>{pkr(party.balance)}</strong></div>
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
                  onClick={()=>saveBankLocal(f.bank.trim())}
                  style={{padding:"0 9px",background:"var(--am)",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:13,fontWeight:700,flexShrink:0,whiteSpace:"nowrap"}}>
                  + Save
                </button>
              )}
            </div>
            <datalist id="bank-opts-list">
              {allBanks.map(b=><option key={b} value={b}/>)}
            </datalist>
            <div style={{fontSize:13,color:"var(--mu)",marginTop:2}}>Type any bank name. Click "+ Save" to add it to your list permanently.</div>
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
        <button className="btn b-g" onClick={()=>{if(!amt||amt<=0){tell("Enter valid amount");return;} onSave({...f,amount:amt,id:isEdit?initPayment.id:uid(),isEdited:isEdit,oldAmount:isEdit?initPayment.amount:undefined,editedAt:isEdit?new Date().toLocaleString():undefined});onClose();}}>✓ {isEdit?"Update":"Save"} Payment</button>
      </div>
    </div></div>
  );
};

// ─── LEDGER MODAL ──────────────────────────────────────────
const LedgerModal = ({party,entries,type,onClose,onPayment,canPay=true,onEditPayment,trips=[],toast}) => {
  const isC=type==="client";
  const bal=entries.length?entries[entries.length-1].balance:party.balance;
  const [per,setPer]=useState({mo:'',from:'',to:''});
  const led=ledgerForPeriod(entries,periodRange(per)), when=periodName(per), some=when!=='All time';
  const months=[...new Set(entries.map(e=>e.date?.slice(0,7)).filter(Boolean))].sort().reverse();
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
        <div className="lhdr" style={{background:HERO}}>
          <div>
            <div style={{fontSize:13,color:"#FFFFFF88",marginBottom:3}}>{isC?"CLIENT":"VENDOR"} ACCOUNT STATEMENT</div>
            <div className="lp" style={{color:"#fff"}}>{party.name}</div>
            <div style={{fontSize:13,color:"#FFFFFF88",marginTop:2}}>{party.phone||""}{party.bank?` | Bank: ${party.bank}`:""}</div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:13,color:"#FFFFFF88",marginBottom:3}}>{isC?"RECEIVABLE":"PAYABLE"} BALANCE</div>
            <div className="lb">{pkr(Math.abs(bal))}</div>
          </div>
        </div>
        {wa && (
          <div style={{marginBottom:12,padding:"10px 12px",borderRadius:9,border:"1.5px solid #BBF7D0",background:"#F0FDF4",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{flex:1,minWidth:180}}>
              <div style={{fontSize:13,fontWeight:800,color:"#166534"}}>WhatsApp payment reminder</div>
              <div style={{fontSize:13,color:"#64748B",marginTop:2}}>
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
              navigator.clipboard?.writeText(wa.message).then(()=>toast&&toast("Reminder text copied")).catch(()=>tell(wa.message));
            }}>📋 Copy Text</button>
          </div>
        )}
        <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center",marginBottom:10}}>
          <select className="fsel" aria-label="Month" style={{flex:"0 1 170px",marginBottom:0}} value={per.mo} onChange={e=>setPer({mo:e.target.value,from:'',to:''})}>
            <option value="">All months</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <span style={{display:"flex",flex:"0 1 310px",gap:6,alignItems:"center"}}>
            <input type="date" aria-label="From date" className="fsel" style={{flex:"1 1 0",minWidth:0,marginBottom:0}} value={per.from} onChange={e=>setPer({mo:'',from:e.target.value,to:per.to})}/>
            <span style={{fontSize:13,color:"var(--mu)"}}>to</span>
            <input type="date" aria-label="To date" className="fsel" style={{flex:"1 1 0",minWidth:0,marginBottom:0}} value={per.to} onChange={e=>setPer({mo:'',from:per.from,to:e.target.value})}/>
          </span>
          {some&&<button className="btn b-o b-sm" onClick={()=>setPer({mo:'',from:'',to:''})}>✕ Clear</button>}
          {some&&<span style={{fontSize:13,color:"var(--mu)"}}>{led.trips} trips, {led.payments} payments</span>}
        </div>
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
              {(led.opening!==0||!!led.from)&&<tr><td/><td className="c-mu">{led.from}</td><td/><td style={{fontWeight:700}}>Opening balance</td><td/>{!isC&&<td/>}<td/>
                <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:led.opening>=0?"var(--nv)":"var(--rd)"}}>{pkr(led.opening)}</td></tr>}
              {led.rows.map((e,i)=>(
                <tr key={e.id}>
                  <td className="c-mu" style={{fontSize:13}}>{i+1}</td><td className="c-mu">{e.date}</td>
                  <td style={{fontFamily:"monospace",fontSize:13,fontWeight:700,color:isC?"var(--nv)":"#1D4ED8"}}>{e.vno}</td>
                  <td style={{maxWidth:220,whiteSpace:"normal"}}>
                    {e.desc}
                    {e.detail&&<div style={{fontSize:13,color:"var(--mu)",marginTop:2}}>{e.detail}</div>}
                    {e.editedAt&&<div style={{fontSize:13,color:"#94A3B8",marginTop:2}}>✏ Edited {e.editedAt} by {e.editedBy||'user'} (was {pkr(e.oldAmount||0)})</div>}
                  </td>
                  <td className="c-nv fw7" style={{textAlign:"right"}}>
                    {e.debit?pkr(e.debit):"—"}
                    {amountParts(e).length>1&&<div style={{fontSize:13,fontWeight:500,color:"#64748B",marginTop:2,lineHeight:1.45}}>
                      {amountParts(e).map(([l,v],j)=><div key={l} style={{color:v<0?"#B45309":"#64748B"}}>{v<0?"− ":j?"+ ":""}{l}: {pkr(Math.abs(v))}</div>)}
                    </div>}
                  </td>
                  {!isC&&<td style={{textAlign:"right",fontSize:13,color:e.munshiyana?"#B45309":"var(--mu)"}}>{e.munshiyana?pkr(e.munshiyana):"—"}</td>}
                  <td className="c-gn fw7" style={{textAlign:"right"}}>
                    {e.credit?pkr(e.credit):"—"}
                    {e.credit>0&&canPay&&onEditPayment&&<button
                      onClick={()=>onEditPayment(e)}
                      title="Edit this payment"
                      style={{marginLeft:6,background:"var(--am)",border:"none",borderRadius:5,padding:"2px 7px",fontSize:13,cursor:"pointer",color:"#fff",fontWeight:700}}>✏ Edit</button>}
                  </td>
                  <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:e.balance>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.balance)}</td>
                </tr>
              ))}
              {!led.rows.length&&<tr><td colSpan={isC?7:8} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>{some?`No trips or payments in ${when}`:"No entries yet"}</td></tr>}
              {some&&<tr style={{background:"var(--lt)",fontWeight:800}}><td colSpan={4} style={{textAlign:"right"}}>Total, {when}</td><td style={{textAlign:"right"}}>{pkr(led.debit)}</td>{!isC&&<td/>}<td style={{textAlign:"right"}}>{pkr(led.credit)}</td><td style={{textAlign:"right"}}>{pkr(led.closing)}</td></tr>}
            </tbody>
          </table>
          {!isC&&<div style={{padding:"7px 11px",background:"#FFFBEB",borderTop:"1px solid #FDE68A",fontSize:13,color:"#92400E"}}>
            Payable = freight + halting + weigh station − munshiyana
          </div>}
        </div>
      </div>
      <div className="mft">
        {canPay&&<button className="btn b-am b-sm" onClick={()=>{onClose();onPayment(party);}}>💳 Record Payment</button>}
        {wa?.url&&<a href={wa.url} target="_blank" rel="noreferrer" className="btn b-g b-sm" style={{textDecoration:"none"}}>💬 WhatsApp</a>}
        <button className="btn b-o b-sm" onClick={()=>printLedger(type,{...party,balance:bal},led,when)}>🖨 Print PDF</button>
        <button className="btn b-o b-sm" onClick={()=>downloadLedgerExcel(type,{party,...led},when)}>📊 Excel</button>
        <button className="btn b-p" onClick={onClose}>Close</button>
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
          return <line key={i} x1={0} y1={yp} x2={W} y2={yp} stroke="#E4E9F1" strokeWidth="1"/>;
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
const DashStatus = ({s}) => <Bdg s={s} cfg={ST}/>;
const Dashboard = ({trips: recentTrips,clients,vendors,assetBook,expenses=[],payroll=[],staff=[],go,jump=()=>{},userRole="Super Admin"}) => {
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
    let live = true; // ignore a slow reply for a period that is no longer selected
    API.fetchOverview(params).then(r => { if (live) setOverview(r.data); }).catch(() => { if (live) setOverview(null); });
    return () => { live = false; };
  }, [dMo, dYr, dFrom, dTo]);
  const dPeriodLbl = dFrom||dTo ? `${dFrom||'Start'} → ${dTo||'Today'}`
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
  const owned=assetTotals(assetBook.data);

  // Latest 3 calendar months ending this month (e.g. Oct 2026 → Aug, Sep, Oct 2026)
  const MN_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmtAmt = (v) => {
    const n = Number(v)||0;
    if (Math.abs(n) >= 1e6) return (n/1e6).toFixed(1)+"M";
    if (Math.abs(n) >= 1e3) return (n/1e3).toFixed(0)+"K";
    return String(Math.round(n));
  };
  const nowRef = new Date();
  const cashForMonth = key => cashOutflowParts((expenses || []).filter(e => (e.date || '').slice(0,7) === key && (!dFrom || e.date >= dFrom) && (!dTo || e.date <= dTo)));
  const rowCash = row => {
    const assetExp = row.assetExp ?? cashForMonth(row.key).assetExp;
    return { exp: row.exp, assetExp, otherExp: row.otherExp ?? ((row.exp || 0) - assetExp) };
  };
  const monthData = overview?.months?.length >= 2 ? overview.months.slice(-3).map(row => {
    const [y, m] = row.key.split('-');
    return { m: MN_SHORT[(+m || 1) - 1], key: row.key, yr: +y, rev: row.rev, cost: row.cost, prof: row.prof, ...rowCash(row) };
  }) : [2,1,0].map(offset => {
    const d = new Date(nowRef.getFullYear(), nowRef.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const mt = trips.filter(t => isBilled(t) && (t.date||'').slice(0,7) === key);
    const mRev  = mt.reduce((s,t)=>s+(t.cFreight||0),0);
    const mCost = mt.reduce((s,t)=>s+(t.vFreight||0)+(t.vendorHalting||0)+(t.vendorWeightStation||0),0);
    const mProf = mt.reduce((s,t)=>s+(t.profit||0),0);
    return { m: MN_SHORT[d.getMonth()], key, yr: d.getFullYear(), rev: mRev, cost: mCost, prof: mProf, ...cashForMonth(key) };
  });
  const trendLbl = `${monthData[0].m} ${monthData[0].yr} — ${monthData[monthData.length-1].m} ${monthData[monthData.length-1].yr}`;

  const topC=overview?.topClients?.length
    ? overview.topClients.map(c => [c.name, c.revenue])
    : Object.entries(billedTrips.reduce((a,t)=>{a[t.client]=(a[t.client]||0)+t.cFreight;return a},{})).sort((a,b)=>b[1]-a[1]).slice(0,5);
  // The API already returns up to six months of these same totals, limited to the selected period.
  const periodMonths = (overview?.months || []).map(r => {
    const [y, m] = r.key.split('-');
    return { m: MN_SHORT[(+m || 1) - 1], key: r.key, yr: +y, rev: r.rev, cost: r.cost, prof: r.prof, ...rowCash(r) };
  });
  // One month selected: draw that month week by week instead of a single dot.
  const weeksOf = ({ key, m, yr }) => [[1,7],[8,14],[15,21],[22,31]].map(([d1, d2]) => {
    const inWeek = x => (x.date||'').slice(0,7) === key && +x.date.slice(8,10) >= d1 && +x.date.slice(8,10) <= d2 && (!dFrom || x.date >= dFrom) && (!dTo || x.date <= dTo);
    const wt = trips.filter(t => isBilled(t) && inWeek(t));
    return {
      m: d1 === 22 ? `22+ ${m}` : `${d1}–${d2} ${m}`, key: `${key}-${d1}`, yr,
      rev: wt.reduce((s,t)=>s+(t.cFreight||0),0),
      cost: wt.reduce((s,t)=>s+(t.vFreight||0)+(t.vendorHalting||0)+(t.vendorWeightStation||0),0),
      prof: wt.reduce((s,t)=>s+(t.profit||0),0),
      ...cashOutflowParts((expenses||[]).filter(inWeek)),
    };
  });
  const chartMonths = periodMonths.length >= 2 ? periodMonths
    : dHasFilter ? (periodMonths.length ? weeksOf(periodMonths[0]) : [])
    : monthData;
  const stripMonths = dHasFilter ? periodMonths.slice(-3) : monthData;
  // Months whose payroll is not run yet: their salaries are taken from the staff list until it is.
  const due = salariesDue({ staff, payroll, expenses, trips, today: karachiToday(),
    from: dFrom||(dMo?dMo+'-01':dYr?dYr+'-01-01':''), to: dTo||(dMo?monthDays(dMo).to:dYr?dYr+'-12-31':'9999-12-31') });
  const coProfit = companyProfit({ tripProfit: prof, payroll, expenses, due, inPeriod: d =>
    (!dFrom||d>=dFrom)&&(!dTo||d<=dTo)&&(!dMo||d.slice(0,7)===dMo)&&(!dYr||d.slice(0,4)===dYr) });
  const MN_LONG = ["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const lowMarginN = overview ? overview.lowMarginCount : lowMarginActiveTrips(fdTrips).length;
  const tripTotal = overview?.tripCount ?? trips.length;
  const statuses = [["Booked","#3B82F6"],["In Transit","#F59E0B"],["Delivered","#22C55E"],["Invoiced","#8B5CF6"],["Paid","#0F766E"]].map(([l,c])=>{
    const n = overview?.statusCounts ? (overview.statusCounts[l] || 0) : trips.filter(t=>t.status===l).length;
    return { l, c, n, pct: tripTotal ? Math.round(n/tripTotal*100) : 0 };
  });

  return (
    <DashboardView
      filter={{
        month:dMo, year:dYr, from:dFrom, to:dTo, active:dHasFilter, count:fdTrips.length,
        months:[...new Set(trips.map(t=>t.date?.slice(0,7)).filter(Boolean))].sort().reverse().map(m=>{const [yr,mo]=m.split('-');return {v:m,l:MN_LONG[parseInt(mo)]+' '+yr};}),
        years:[...new Set(trips.map(t=>t.date?.slice(0,4)).filter(Boolean))].sort().reverse(),
        setMonth:v=>{setDMo(v);setDYr('');setDFrom('');setDTo('');},
        setYear:v=>{setDYr(v);setDMo('');setDFrom('');setDTo('');},
        setFrom:v=>{setDFrom(v);setDMo('');setDYr('');},
        setTo:v=>{setDTo(v);setDMo('');setDYr('');},
        clear:()=>{setDMo('');setDYr('');setDFrom('');setDTo('');},
      }}
      kpis={{
        profit:{value:pkr(coProfit.net),net:coProfit.net,tripN:prof,neg:coProfit.net<0,trip:pkr(prof),costs:[["Staff salaries",coProfit.salaries],["Directors’ salaries",coProfit.directors],["Office expenses",coProfit.office]],assetPayments:coProfit.loans,beforeAssets:coProfit.net+coProfit.loans,noPayroll:!coProfit.salaries,missing:payrollNote(due),margin:rev?((prof/rev)*100).toFixed(1):0},
        receivable:{label:"Total receivable",value:pkr(recv),sub:clients.filter(c=>c.balance>0).length+" clients outstanding"+(dHasFilter?", as of today":""),pg:"clients"},
        payable:{label:"Total payable",value:pkr(pay),sub:vendors.filter(v=>v.balance>0).length+" vendors pending"+(dHasFilter?", as of today":""),pg:"vendors"},
      }}
      chartMonths={chartMonths}
      monthData={stripMonths}
      statuses={statuses} tripTotal={tripTotal}
      periodLbl={dPeriodLbl} rev={rev} avgTrip={billedTrips.length?pkr(Math.round(prof/billedTrips.length)):"—"}
      expected={expectedProfit(fdTrips)} billedCount={billedTrips.length}
      assets={{items:owned.items,cost:owned.cost,cats:owned.byCategory.filter(c=>c.cost>0).sort((x,y)=>y.cost-x.cost).map(c=>({l:c.name,c:c.cost,n:c.items})),rows:owned.byStatus.map((s,i)=>({l:s.name,n:s.items,c:["#22C55E","#3B82F6","#F59E0B"][i]}))}}
      topClients={topC}
      alerts={[
        ...agentAlerts.map(a => ({ t: a.level === 'err' ? 'err' : 'warn', m: a.message, pg: a.page })),
        {t:lowMarginN?"err":"ok",m:lowMarginN?`${lowMarginN} low-margin trips (<${MARGIN_WARN_PCT}%), review before invoice`:"No low-margin active trips",pg:"trips"},
        {t:"err",m:clients.filter(c=>c.balance>500000).length+" clients over Rs 500K",pg:"clients"},
        {t:"warn",m:vendors.filter(v=>v.balance>500000).length+" brokers over Rs 500K",pg:"vendors"},
        {t:"info",m:(overview?.liveTrips ?? trips.filter(t=>t.status==="In Transit").length)+" trips In Transit",pg:"trips"},
      ]}
      quick={[{l:"New trip",pg:"trips"},{l:"Clients",pg:"clients"},{l:"Vendors",pg:"vendors"},{l:"Assets",pg:"assets"},{l:"Reports",pg:"reports"}].filter(q=>canAccess(userRole,q.pg))}
      recentTrips={[...fdTrips].sort((a,b)=>b.id-a.id).slice(0,6)}
      StatusBadge={DashStatus}
      can={pg=>canAccess(userRole,pg)} go={go} pkr={pkr} fmtAmt={fmtAmt}
    />
  );
};


const TripsPage = ({jump,trips,setTrips,clients,setClients,vendors,setVendors,vehicles,staff=[],toast,customVtypes,setCVT,customProducts,setCPR,customDests,setCDST,addOnly=false,canEdit=!addOnly,canRecordPayments=false,vendorFunds=false,vendorFundsManager=false,provinces=null,canChangeStatus=true,customBanks=[],userId}) => {
  const [paying,setPaying]=useState(null);
  const [vendorPaying,setVendorPaying]=useState(null),[vendorFundsVersion,setVendorFundsVersion]=useState(0);
  const [arriving,setArriving]=useState(null); // the trip that is being marked Delivered
  const [copied,setCopied]=useState(null);
  const [q,sq]=useState(""); const [fCl,sCl]=useState(""); const [fSt,sSt]=useState(""); const [fMo,sFMo]=useState(""); const [fYr,sFYr]=useState(""); const [fFrom,sFFrom]=useState(""); const [fTo,sFTo]=useState("");
  const [fProv,sFProv]=useState("");
  const [modal,sm]=useState(null); const [edit,se]=useState(null); const [del,sd]=useState(null);
  const [showRange,setShowRange]=useState(false);
  // Opened from Search everything or quick add
  useEffect(()=>{
    if(!jump||jump.page!=="trips") return;
    if(jump.q!==undefined) sq(jump.q);
    if(jump.status!==undefined) sSt(jump.status);
    if(jump.open==="new"){se(null);setCopied(null);sm("form");}
  },[jump?.n]);
  const [showBin,setBin]=useState(false); const [binItems,sBin]=useState([]); const [binLoading,sBL]=useState(false);
  const loadBin=async()=>{sBL(true);try{const r=await API.fetchRecycleBin();sBin(r.data||[]);}catch(e){toast("Error: "+e.message);}finally{sBL(false);}};
  const [pageNo, setPageNo] = useState(0);
  const [remoteTrips, setRemoteTrips] = useState(null);
  const [tripTotal, setTripTotal] = useState(trips.length);
  const [reloadKey, setReloadKey] = useState(0);
  const pageSize = 40;
  const filterKey = [q, fCl, fSt, fMo, fYr, fFrom, fTo, fProv].join("\u0001");
  const prevFilter = useRef(filterKey);
  // One definition of the active filters, shared by the table, the totals and the export.
  const filterParams = () => {
    const params = { all: '1' };
    if (q) params.q = q;
    if (fSt) params.status = fSt;
    if (fProv) params.province = fProv;
    if (fCl) params.client = fCl;
    if (fFrom) params.from = fFrom;
    if (fTo) params.to = fTo;
    if (fMo) { params.from = `${fMo}-01`; params.to = `${fMo}-31`; }
    else if (fYr) { params.from = `${fYr}-01-01`; params.to = `${fYr}-12-31`; }
    return params;
  };
  useEffect(() => {
    let cancel = false;
    const handle = setTimeout(async () => {
      if (prevFilter.current !== filterKey) {
        prevFilter.current = filterKey;
        if (pageNo !== 0) { setPageNo(0); return; }
      }
      try {
        const params = { ...filterParams(), limit: String(pageSize), offset: String(pageNo * pageSize) };
        delete params.all;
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
    const txt=(t.vehicle+t.client+t.broker+t.product+(t.route||"")+(t.builty||"")).toLowerCase().includes(q.toLowerCase());
    const cl=!fCl||t.client===fCl;
    const st=!fSt||t.status===fSt;
    const mo=!fMo||t.date?.slice(0,7)===fMo;
    const yr=!fYr||t.date?.slice(0,4)===fYr;
    const from=!fFrom||t.date>=fFrom;
    const to=!fTo||t.date<=fTo;
    const prov=!fProv||(t.province||'Punjab')===fProv;
    return txt&&cl&&st&&mo&&yr&&from&&to&&prov;
  });
  const list = remoteTrips || localList;
  const [matched, setMatched] = useState(null); // every trip that matches the filters, for the totals
  useEffect(() => {
    let cancel = false;
    const handle = setTimeout(() => {
      API.fetchTrips(filterParams()).then(r => { if (!cancel) setMatched(r.data || []); }).catch(() => { if (!cancel) setMatched(null); });
    }, 250);
    return () => { cancel = true; clearTimeout(handle); };
  }, [filterKey, reloadKey, trips]);
  const statList = matched || localList;
  const doneTrips = statList.filter(isBilled);
  const totR=doneTrips.reduce((s,t)=>s+(t.cFreight||0),0), totP=doneTrips.reduce((s,t)=>s+(t.profit||0),0);

  const refreshParties = async () => {
    try {
      const parties = await API.fetchParties();
      setClients(parties.clients);
      setVendors(parties.vendors);
    } catch { /* keep the balances already on screen */ }
  };
  const billedNote = t => `✅ ${t.vehicle}: Rs ${(t.cFreight||0).toLocaleString()} added to ${t.client.split(',')[0]} receivable · Rs ${(t.vFreight||0).toLocaleString()} added to ${(t.broker||'').split(' ').slice(0,2).join(' ')} payable`;
  // A new client or vendor written in a trip form is added to its list (Operations and above, as on their own pages).
  // One way to change a trip's status, used by the row's list and its menu. Same rules as before.
  const changeStatus=async(t,newStatus)=>{
                      if(newStatus==="Paid"&&canRecordPayments){setPaying(t);return;}
                      if(newStatus==="Delivered"&&!addOnly&&!BILLED_STATUSES.includes(t.status)){setArriving(t);return;}
                      const wasActive=BILLED_STATUSES.includes(t.status);
                      const nowActive=BILLED_STATUSES.includes(newStatus);
                      try{
                        await API.updateTripStatus(t.id,newStatus);
                        setRemoteTrips(prev => prev ? prev.map(x=>x.id===t.id?{...x,status:newStatus}:x) : prev);
                        setTrips(prev => prev.map(x=>x.id===t.id?{...x,status:newStatus}:x));
                        await refreshParties();
                        // Show informative toast
                        if(newStatus==="Paid"){
                          toast(`${t.vehicle} marked Paid. Ask Accounts to record the money received.`);
                        } else if(!wasActive&&nowActive){
                          toast(billedNote(t));
                        } else if(wasActive&&!nowActive){
                          toast(`↩︎ ${t.vehicle}: Status reversed — balances adjusted`);
                        } else {
                          toast(`Status: ${t.vehicle} → ${newStatus}`);
                        }
                      }catch(err){toast("Error: "+err.message);}
  };
  const addClient = async name => { const r = await API.createClient({ name }); setClients(p => [...p, r.data]); return r.data; };
  const addVendor = async name => { const r = await API.createVendor({ name }); setVendors(p => [...p, r.data]); return r.data; };
  // Counts for the status chips follow every other filter, so they add up to what the list shows.
  const chipBase=trips.filter(t=>{
    const txt=(t.vehicle+t.client+t.broker+t.product+(t.route||"")+(t.builty||"")).toLowerCase().includes(q.toLowerCase());
    return txt&&(!fCl||t.client===fCl)&&(!fMo||t.date?.slice(0,7)===fMo)&&(!fYr||t.date?.slice(0,4)===fYr)&&(!fFrom||t.date>=fFrom)&&(!fTo||t.date<=fTo)&&(!fProv||(t.province||'Punjab')===fProv);
  });
  const chipN=statusCounts(chipBase,Object.keys(ST));
  return (
    <div>
      {(vendorFunds||vendorFundsManager)&&<VendorFundsBar manager={vendorFundsManager} toast={toast} reloadKey={vendorFundsVersion} onChange={()=>refreshParties()}/>}
      <div className="chips" role="group" aria-label="Trip status">
        <button type="button" className="chip" aria-pressed={!fSt} onClick={()=>sSt("")}>All<b>{chipBase.length.toLocaleString("en-PK")}</b></button>
        {Object.keys(ST).map(st=><button key={st} type="button" className="chip" aria-pressed={fSt===st} onClick={()=>sSt(fSt===st?"":st)}>{st}<b>{chipN[st].toLocaleString("en-PK")}</b></button>)}
      </div>
      <div className="fstrip" style={{flexWrap:"wrap",gap:7}}>
        <Srch v={q} oc={sq} ph="Vehicle, client, product, builty…"/>
        <select className="fsel" value={fCl} onChange={e=>sCl(e.target.value)}>
          <option value="">All Clients</option>{[...new Set(trips.map(t=>t.client))].map(c=><option key={c} value={c}>{c.split(",")[0]}</option>)}
        </select>
        <select className="fsel" aria-label="Period" value={fMo?`m:${fMo}`:fYr?`y:${fYr}`:(fFrom||fTo||showRange)?"range":""}
          onChange={e=>{const v=e.target.value;sFMo("");sFYr("");sFFrom("");sFTo("");setShowRange(v==="range");
            if(v.startsWith("m:"))sFMo(v.slice(2)); else if(v.startsWith("y:"))sFYr(v.slice(2));}}>
          {periodOptions(trips).map(o=><option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
        {(showRange||fFrom||fTo)&&<>
          <input type="date" className="fsel" aria-label="From date" value={fFrom} onChange={e=>{sFFrom(e.target.value);sFMo("");sFYr("");}}/>
          <span style={{fontSize:13,color:"var(--mu)"}}>to</span>
          <input type="date" className="fsel" aria-label="To date" value={fTo} onChange={e=>{sFTo(e.target.value);sFMo("");sFYr("");}}/>
        </>}
        {(fCl||fSt||fMo||fYr||fFrom||fTo||fProv)&&<button className="btn b-o" style={{fontSize:13,padding:"4px 10px"}} onClick={()=>{sCl("");sSt("");sFMo("");sFYr("");sFFrom("");sFTo("");sFProv("");setShowRange(false);}}>✕ Clear</button>}
        <select value={fProv} onChange={e=>sFProv(e.target.value)}
          style={{padding:"5px 10px",borderRadius:7,border:"1.5px solid var(--bd)",fontSize:13,background:"var(--bg)",color:"var(--tx)",cursor:"pointer"}}>
          <option value="">All Provinces</option>
          {["Punjab","Karachi","Sindh","KPK","Balochistan","AJK","Other"].map(p=><option key={p} value={p}>{p}</option>)}
        </select>
        <button className="btn b-main" style={{marginLeft:"auto"}} onClick={()=>{se(null);setCopied(null);sm("form");}}>+ New Trip</button>
        {!addOnly&&<button className="btn b-o" style={{position:"relative"}} onClick={()=>{setBin(true);loadBin();}}>🗑 Recycle Bin{binItems.length>0&&<span style={{position:"absolute",top:-5,right:-5,background:"#DC2626",color:"#fff",borderRadius:"50%",width:16,height:16,fontSize:13,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800}}>{binItems.length}</span>}</button>}
        <button className="btn b-o" onClick={async()=>{
          const r = await API.fetchTrips(filterParams()).catch(()=>({ data: localList }));
          const rows = r.data || localList;
          downloadCSV([
            ["#","Date","Vehicle","Type","Client","Broker","Builty","BL#","Product","Route","Weight (T)","Co.Freight","V.Freight","Munshiyana","Local/Shift","Profit","Status"],
            ...rows.map(t=>[t.id,t.date,t.vehicle,t.vtype,t.client,t.broker,t.builty||"",t.bl||"",t.product,t.route,t.weight||"",t.cFreight,t.vFreight,t.munshiyana,t.localShift,t.profit,t.status])
          ],"PGT_LogBook_"+today()+".csv");
          toast("Log Book exported to CSV/Excel!");
        }}>⬇ Export</button>
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center",margin:"8px 0",fontSize:13,color:"var(--mu)"}}>
        <span>{tripTotal} trips · page {pageNo + 1} of {Math.max(1, Math.ceil(tripTotal / pageSize))}</span>
        <button className="btn b-o b-xs" disabled={pageNo===0} onClick={()=>setPageNo(p=>Math.max(0,p-1))}>Previous</button>
        <button className="btn b-o b-xs" disabled={(pageNo+1)*pageSize>=tripTotal} onClick={()=>setPageNo(p=>p+1)}>Next</button>
      </div>
      <div className="ss">
        {[["Trips",statList.length,""],["Revenue",pkr(totR),"var(--nv)"],["Trip Profit",pkr(totP),"var(--gn)"],["Expected Profit",pkr(expectedProfit(statList)),"var(--am)"],["In Transit",statList.filter(t=>t.status==="In Transit").length,"var(--am)"],["Paid",statList.filter(t=>t.status==="Paid").length,"var(--gn)"]].map(([l,v,c],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:c||"var(--nv)"}}>{v}</div></div>
        ))}
      </div>
      <div className="card">
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Type</th><th>Client</th><th>Broker</th><th>Builty</th><th>Product</th><th>Route</th><th>Province</th><th style={{textAlign:"right"}}>Wt(T)</th><th style={{textAlign:"right"}}>Co.Freight</th><th style={{textAlign:"right"}}>V.Freight</th><th style={{textAlign:"right"}}>Munsh.</th><th style={{textAlign:"right"}}>Profit</th><th>Status</th><th className="rm-cell" aria-label="Actions"></th></tr></thead>
            <tbody>
              {!list.length&&<tr><td colSpan={17} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No trips found</td></tr>}
              {list.map(t=>(
                <tr key={t.id}>
                  <td className="c-mu" style={{fontSize:13}}>{t.id}</td><td className="c-mu">{t.date}</td>
                  <td className="sf c-nv fw8">{t.vehicle}</td>
                  <td><span style={{fontSize:13,background:"var(--bg)",padding:"2px 7px",borderRadius:5,color:"var(--mu)",fontWeight:700}}>{(t.vtype||"").split(" ")[0]}</span></td>
                  <td style={{maxWidth:110,overflow:"hidden",textOverflow:"ellipsis"}}>{t.client.split(",")[0]}</td>
                  <td className="c-mu" style={{maxWidth:90,overflow:"hidden",textOverflow:"ellipsis"}}>{(t.broker||"").split(" ").slice(0,2).join(" ")}</td>
                  <td style={{fontFamily:"monospace",fontSize:13}}>{t.builty||"—"}</td><td>{t.product}</td>
                  <td className="c-mu" style={{maxWidth:130,overflow:"hidden",textOverflow:"ellipsis"}}>{t.route}</td>
                  <td><span style={{fontSize:13,fontWeight:700,padding:"2px 8px",borderRadius:10,whiteSpace:"nowrap",
                    background:t.province==="Karachi"?"#FEF2F2":t.province==="Punjab"?"#EFF6FF":"#F1F5F9",
                    color:t.province==="Karachi"?"#DC2626":t.province==="Punjab"?"#1D4ED8":"#64748B"}}>
                    {t.province||"Punjab"}</span></td>
                  <td style={{textAlign:"right"}}>{t.weight||"—"}</td>
                  <td style={{textAlign:"right"}}>
                    <div style={{fontWeight:800,color:"var(--nv)"}}>{pkr(t.cFreight)}</div>
                    <div style={{fontSize:13,color:"#64748B",marginTop:1}}>{t.freightMode==="perTon"?`⚖ ${t.cRate?.toLocaleString()}/T`:"💰 Lump Sum"}</div>
                  </td>
                  <td style={{textAlign:"right"}}>
                    <div style={{color:"#64748B"}}>{pkr(t.vFreight)}</div>
                    {t.haltingCharges>0&&<div style={{fontSize:13,color:"#B45309",marginTop:1}}>⏱ Halt: {pkr(t.haltingCharges)}</div>}
                  </td>
                  <td style={{textAlign:"right",color:"#64748B",fontSize:13}}>{pkr(t.munshiyana)}</td>
                  <td style={{textAlign:"right",fontWeight:800,color:t.profit>=0?"var(--gn)":"var(--rd)"}}>
                    <div>{pkr(t.profit)}</div>
                    {isLowMarginTrip(t)&&(
                      <div style={{fontSize:13,color:"#B45309",fontWeight:700,marginTop:1}} title={`Margin ${tripMarginPct(t).toFixed(1)}%`}>⚠ {tripMarginPct(t).toFixed(0)}%</div>
                    )}
                  </td>
                  <td>
                    {canChangeStatus?<select value={t.status} onChange={e=>changeStatus(t,e.target.value)}
                      style={{border:"1px solid var(--bd)",borderRadius:7,padding:"3px 7px",fontSize:13,cursor:"pointer",background:"#fff",fontFamily:"inherit"}}>
                      {Object.keys(ST).map(s=><option key={s}>{s}</option>)}
                    </select>:<span style={{fontSize:13,fontWeight:700}}>{t.status}</span>}
                  </td>

                  <td className="rm-cell"><RowMenu label={`Actions for ${t.vehicle||"this trip"}`}>
                    {canChangeStatus&&(()=>{const order=Object.keys(ST),nx=order[order.indexOf(t.status)+1];return nx&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>changeStatus(t,nx)}>→ Mark as {nx}</button>;})()}
                    {canEdit&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>{se(t);sm("form");}}>✏ Edit trip</button>}
                    {vendorFunds&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>setVendorPaying(t)}>Vendor payment</button>}
                    <button className="btn b-o b-xs" role="menuitem" onClick={()=>{se(null);setCopied(copyOfTrip(t));sm("form");}}>📋 Copy as a new trip</button>
                    {!addOnly&&<button className="btn b-r b-xs" role="menuitem" onClick={()=>sd(t.id)}>🗑 Delete</button>}
                  </RowMenu></td>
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
      {vendorPaying&&<TripVendorPayment trip={vendorPaying} close={()=>setVendorPaying(null)} toast={toast} onChange={()=>{setVendorFundsVersion(k=>k+1);refreshParties()}}/>}
      {modal==="form"&&<TripModal vendorFunds={vendorFunds} provinces={provinces} init={edit||copied} addClient={addClient} addVendor={addVendor} clients={clients} vendors={vendors} vehicles={vehicles} staff={staff} trips={trips} customVtypes={customVtypes} setCVT={setCVT} customProducts={customProducts} setCPR={setCPR} customDests={customDests} setCDST={setCDST} onClose={()=>{sm(null);se(null);setCopied(null);}} onSave={async (t,{vendorPayment=false}={})=>{
        // Paid is set in the next step, together with the money received.
        const askPayment=canRecordPayments&&t.status==="Paid"&&edit?.status!=="Paid";
        if(askPayment) t={...t,status:edit?.status||"Invoiced"};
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
              const ok=(await ask('This looks like a trip that is already saved. Save anyway?\n\n'+(e.blockers||[e.message]).join('\n'),{yes:'Save anyway',no:'Go back'}));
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
          if(askPayment){setPaying(r.data||t);return true;}
          if(vendorPayment&&vendorFunds){setVendorPaying(r.data||t);return true;}
          if(BILLED_STATUSES.includes(t.status)){
            toast(`💰 Auto-posted: ${t.vehicle} → ${t.client.split(',')[0]} +${pkr(t.cFreight)} receivable, ${(t.broker||'').split(' ')[0]} +${pkr(t.vFreight)} payable`);
          }
          return true;
        }catch(e){toast("Error: "+e.message);return false;}
      }}/>}
      {arriving&&<DeliveredDialog trip={arriving} onClose={()=>setArriving(null)} onDone={async t=>{
        const now=x=>x.id===t.id?t:x;
        setRemoteTrips(prev=>prev?prev.map(now):prev);
        setTrips(prev=>prev.map(now));
        await refreshParties();
        toast(billedNote(t));
      }}/>}
      {paying&&<PaidDialog trip={paying} client={clients.find(c=>c.name===paying.client)} banks={[...new Set([...DEFAULT_BANKS,...customBanks])]} onClose={()=>setPaying(null)} onDone={async amount=>{
        const paid=x=>x.id===paying.id?{...x,status:"Paid"}:x;
        setRemoteTrips(prev=>prev?prev.map(paid):prev);
        setTrips(prev=>prev.map(paid));
        await refreshParties();
        toast(amount?`✅ ${pkr(amount)} received from ${paying.client}. ${paying.vehicle} is marked Paid.`:`${paying.vehicle} marked Paid`);
      }}/>}
      {del&&<ConfirmDel msg="Move this trip to Recycle Bin? You can restore it later." onYes={async()=>{try{await API.deleteTrip(del);setTrips(p=>p.filter(x=>x.id!==del));setRemoteTrips(p=>p?p.filter(x=>x.id!==del):p);setReloadKey(k=>k+1);await refreshParties();const gone=del;sd(null);sBin(prev=>[...prev,{id:Date.now()}]);loadBin();
        toast("Trip moved to the recycle bin",canRecordPayments?{undo:async()=>{
          try{const r=await API.fetchRecycleBin();const it=(r.data||[]).find(b=>b.tripId===gone);if(!it)throw new Error("it is no longer in the recycle bin");
            await API.restoreTrip(it.id);const t=await API.fetchTrips({all:"1"});setTrips(t.data||[]);setReloadKey(k=>k+1);await refreshParties();loadBin();toast("Trip brought back");}
          catch(e){toast("Could not bring the trip back: "+e.message);}}}:undefined);}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
      {showBin&&(
        <div className="mov"><div className="mod mod-lg">
          <div className="mh" style={{background:HERO}}>
            <span className="mt" style={{color:"#fff"}}>♻ Recycle Bin — Deleted Trips</span>
            <MX onClick={()=>setBin(false)}/>
          </div>
          <div className="mb">
            <div style={{padding:"8px 11px",background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:8,fontSize:13,color:"#B45309",marginBottom:14}}>
              ⚠ Trips are kept here indefinitely. Restore to bring them back, or permanently delete to clear.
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
                      <td style={{fontSize:13,color:"var(--mu)"}}>{item.id}</td>
                      <td style={{fontSize:13,fontFamily:"monospace",color:"var(--mu)"}}>#{s.id}</td>
                      <td>{s.date}</td>
                      <td className="sf c-nv fw8">{s.vehicle}</td>
                      <td>{(s.client||"").split(",")[0]}</td>
                      <td>{s.product}</td>
                      <td style={{fontSize:13,color:"var(--mu)",maxWidth:110,overflow:"hidden",textOverflow:"ellipsis"}}>{s.route}</td>
                      <td style={{textAlign:"right",fontWeight:700}}>{pkr(s.cFreight||0)}</td>
                      <td style={{fontSize:13,color:"var(--mu)"}}>{delDate}</td>
                      <td><div style={{display:"flex",gap:5}}>
                        <button className="btn b-p b-xs" title="Restore trip" onClick={async()=>{try{
                          const r=await API.restoreTrip(item.id);
                          setTrips(p=>[r.data,...p]);
                          setReloadKey(k=>k+1);
                          await refreshParties();
                          sBin(p=>p.filter(x=>x.id!==item.id));
                          toast("✅ Trip restored: "+s.vehicle);
                        }catch(e){toast("Restore failed: "+e.message);}}}>↩︎ Restore</button>
                        <button className="btn b-r b-xs" title="Permanently delete" onClick={async()=>{if(!(await ask("Delete this trip for good?\n\nIt cannot be brought back.",{yes:"Delete for good",danger:true})))return;try{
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

const ClientsPage = ({jump,clients,setClients,trips,toast,addOnly=false,customBanks=[],setCustomBanks=()=>{}}) => {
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
  useEffect(()=>{
    if(!jump||jump.page!=="clients") return;
    if(jump.q!==undefined) sq(jump.q);
    const c=jump.ledgerId&&clients.find(x=>x.id===jump.ledgerId);
    if(c) openLedger(c);
    if(jump.hint==="pay") toast("Press ⋯ on the client's row, then Record payment");
  },[jump?.n]);
  const list=clients.filter(c=>c.name.toLowerCase().includes(q.toLowerCase()));
  const total=list.reduce((s,c)=>s+(Number(c.balance)||0),0);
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
      <div className="mh"><span className="mt">{isE?"✏ Edit Client":"➕ Add Client"}</span><MX onClick={onClose}/></div>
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
        <div style={{marginTop:14,borderRadius:10,border:`2px solid ${f.isGSTClient?"#1D4ED8":"#E4E9F1"}`,overflow:"hidden",transition:"all .2s"}}>
          <div style={{background:f.isGSTClient?"#1B2A4A":"var(--bg)",padding:"10px 14px",display:"flex",alignItems:"center",gap:10,cursor:"pointer"}}
            onClick={()=>sf2(p=>({...p,isGSTClient:!p.isGSTClient}))}>
            <div style={{width:20,height:20,borderRadius:4,background:f.isGSTClient?"var(--am)":"#fff",border:`2px solid ${f.isGSTClient?"var(--am)":"#CBD5E1"}`,
              display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all .15s"}}>
              {f.isGSTClient&&<span style={{color:"#fff",fontSize:13,fontWeight:900,lineHeight:1}}>✓</span>}
            </div>
            <div style={{flex:1}}>
              <div style={{fontSize:13,fontWeight:800,color:f.isGSTClient?"#fff":"var(--nv)"}}>GST Client</div>
              <div style={{fontSize:13,color:f.isGSTClient?"#94A3B8":"var(--mu)"}}>
                {f.isGSTClient?"GST will be applied on all invoices for this client":"Click to enable GST invoicing for this client"}
              </div>
            </div>
            {f.isGSTClient&&<span style={{fontSize:13,background:"var(--am)",color:"#1B2A4A",padding:"3px 10px",borderRadius:20,fontWeight:800}}>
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
                      {f.gstDeduct20&&<span style={{color:"#fff",fontSize:13,fontWeight:900}}>✓</span>}
                    </div>
                    <div>
                      <div style={{fontSize:13,fontWeight:700,color:"#1e40af"}}>Deduct 20% from GST</div>
                      <div style={{fontSize:13,color:"var(--mu)"}}>Reduces GST by 20% before adding</div>
                    </div>
                  </div>
                </div>
                <div className="fgp" style={{display:"flex",flexDirection:"column",justifyContent:"center"}}>
                  <div style={{background:"#fff",borderRadius:7,padding:"8px 10px",border:"1px solid #BFDBFE",fontSize:13}}>
                    <div style={{color:"var(--mu)",marginBottom:2}}>Example on Rs 100,000</div>
                    {(()=>{const x=computeGstInvoice({cFreight:100000,gstPct:f.gstPct,gstDeduct20:f.gstDeduct20,isGSTInvoice:true,whtPct:whtRateOn(today())});return <>
                      <div style={{color:"#166534"}}>+ GST: {pkr(x.gstAmount)}</div>
                      <div style={{color:"#DC2626"}}>− Tax {whtRateOn(today())}%: {pkr(x.incomeTax)}</div>
                      {x.gstDeduction>0&&<div style={{color:"#DC2626"}}>− 20% of GST: {pkr(x.gstDeduction)}</div>}
                      <div style={{fontWeight:700}}>Net: {pkr(x.invoiceTotal)}</div></>;})()}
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
              <div style={{fontSize:13,color:"#1e40af",marginTop:8}}>Province is the FBR province, not the trip city. Karachi is Sindh. NTN is required for a registered buyer.</div>
            </div>
          )}
        </div>
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){tell("Name required");return;} onSave({...f,ob:f.ob||0,id:isE?f.id:uid()});onClose();}}>✓ Save</button></div>
    </div></div>);
  };
  return (
    <div>
      {!addOnly&&<PaidTripsCard toast={toast} compact/>}
      <div className="fstrip">
        <Srch v={q} oc={sq} ph="Search client name…"/>
        <div style={{display:"flex",gap:4,background:"var(--bg)",borderRadius:8,padding:3,border:"1px solid var(--bd)"}}>
          {[["list","📋 List"],["heat","🔥 Credit Heat"]].map(([k,l])=>(
            <button key={k} type="button" onClick={()=>setView(k)}
              style={{padding:"5px 12px",borderRadius:6,border:"none",cursor:"pointer",fontSize:13,fontWeight:700,fontFamily:"inherit",
                background:view===k?"#1B2A4A":"transparent",color:view===k?"#fff":"var(--mu)"}}>{l}</button>
          ))}
        </div>
        <button className="btn b-main" style={{marginLeft:"auto"}} onClick={()=>{sEC(null);sf(true);}}>+ Add Client</button>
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
        {[["Clients",list.length],["With Balance",list.filter(c=>c.balance>0).length],["Total Receivable",pkr(total)],
          ["Critical",heatRows.filter(r=>r.band==="critical").length],
          ["Late / Watch",heatRows.filter(r=>r.band==="late"||r.band==="watch").length],
        ].map(([l,v],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:i===2?"var(--nv)":i>=3?"#DC2626":undefined}}>{v}</div></div>
        ))}
      </div>
      {view==="heat" ? (
        <div className="card">
          <div className="ch" style={{background:HERO}}>
            <div>
              <div className="ct sf" style={{color:"#fff",fontSize:14}}>Client credit heat map</div>
              <div style={{fontSize:13,color:"#FFFFFF88"}}>Balance × aging vs credit days — click a row to open ledger</div>
            </div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {Object.entries(bandStyle).map(([k,s])=>(
                <span key={k} style={{fontSize:13,fontWeight:700,padding:"3px 8px",borderRadius:20,background:s.bg,color:s.fg}}>{s.l}</span>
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
                      <td><span style={{fontSize:13,fontWeight:800,padding:"2px 8px",borderRadius:10,background:"#fff",color:bs.fg,border:`1px solid ${bs.fg}33`}}>{bs.l}</span></td>
                      <td style={{textAlign:"right",fontWeight:800,color:r.balance>0?"var(--nv)":"var(--mu)"}}>{r.balance?pkr(r.balance):"—"}</td>
                      <td style={{textAlign:"right"}}>{r.balance>0?r.daysOut:"—"}</td>
                      <td style={{textAlign:"right",fontWeight:700,color:r.overdueBy>0?"#DC2626":"var(--mu)"}}>{r.balance>0?r.overdueBy:"—"}</td>
                      <td style={{textAlign:"right"}}>{r.creditDays}</td>
                      <td style={{textAlign:"right"}}>{r.tripVol}</td>
                      <td style={{minWidth:90}}>
                        <div style={{height:8,background:"#E4E9F1",borderRadius:4,overflow:"hidden"}}>
                          <div style={{height:"100%",width:Math.max(4,r.heatScore)+"%",background:r.band==="critical"?"#DC2626":r.band==="late"?"#C2410C":r.band==="watch"?"#FFB020":"#16A34A",borderRadius:4}}/>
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
        <div className="ch" style={{background:HERO}}>
          <div><div className="ct sf" style={{color:"#fff",fontSize:14}}>Parties balance</div><div style={{fontSize:13,color:"#FFFFFF88"}}>{CO.name} · NTN: {CO.ntn}</div></div>
          <div style={{textAlign:"right"}}><div style={{fontSize:13,color:"#B6C0D3"}}>Total receivable</div><div className="sf fw8" style={{fontSize:20,color:"#fff",letterSpacing:"-.5px"}}>{pkr(total)}</div></div>
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Client Name</th><th>Contact</th><th>Phone</th><th style={{textAlign:"right"}}>Trips</th><th style={{textAlign:"right"}}>Opening Bal.</th><th style={{textAlign:"right"}}>Outstanding</th><th className="rm-cell" aria-label="Actions"></th></tr></thead>
            <tbody>
              {list.map((c,i)=>(
                <tr key={c.id} className="row-go" onClick={()=>openLedger(c)} title="Open ledger">
                  <td className="c-mu">{i+1}</td><td className="c-nv fw7">{c.name}{c.isGSTClient&&<span className="gst-tag">GST {c.gstPct||16}%</span>}</td><td>{c.contact}</td>
                  <td style={{fontFamily:"monospace",fontSize:13,color:"var(--mu)"}}>{c.phone||"—"}</td>
                  <td style={{textAlign:"right",fontWeight:700}}>{c.tripCount ?? "—"}</td>
                  <td style={{textAlign:"right",color:"var(--mu)"}}>{pkr(c.ob)}</td>
                  <td style={{textAlign:"right"}}><span className="sf fw8" style={{fontSize:16,color:(Number(c.balance)||0)>0?"var(--nv)":(Number(c.balance)||0)<0?"var(--rd)":"var(--mu)"}}>{(Number(c.balance)||0)===0?"—":pkr(c.balance)}</span></td>
                  <td className="rm-cell"><RowMenu label={`Actions for ${c.name}`}>
                    <button className="btn b-o b-xs" role="menuitem" onClick={()=>openLedger(c)}>📒 Open ledger</button>
                    {!addOnly&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>sP(c)}>💳 Record payment</button>}
                    {!addOnly&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>{sEC(c);sf(true);}}>✏ Edit client</button>}
                    {!addOnly&&<button className="btn b-r b-xs" role="menuitem" onClick={()=>sd(c.id)}>🗑 Delete</button>}
                  </RowMenu></td>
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

const VendorsPage = ({jump,vendors,setVendors,trips,toast,addOnly=false,canSetOpening=true,customBanks=[],setCustomBanks=()=>{}}) => {
  const [q,sq]=useState(""); const [fTy,sTy]=useState(""); const [ledger,sL]=useState(null);
  const [payP,sP]=useState(null); const [editPay,sEP]=useState(null); const [editV,sEV]=useState(null); const [showForm,sf]=useState(false); const [del,sd]=useState(null);
  const [statement, setStatement] = useState(null);
  useEffect(()=>{
    if(!jump||jump.page!=="vendors") return;
    if(jump.q!==undefined) sq(jump.q);
    const v=jump.ledgerId&&vendors.find(x=>x.id===jump.ledgerId);
    if(v) openLedger(v);
  },[jump?.n]);
  const list=vendors.filter(v=>(v.name+(v.type||"")).toLowerCase().includes(q.toLowerCase())&&(!fTy||v.type===fTy));
  const getBalance=(v)=>Number(v.balance)||0;
  const total=list.reduce((s,v)=>s+getBalance(v),0);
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
      <div className="mh"><span className="mt">{isE?"✏ Edit Vendor":"➕ Add Vendor"}</span><MX onClick={onClose}/></div>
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
{canSetOpening&&<div className="fgp"><label className="flab">Opening Balance (Rs)</label><input className="fc" type="number" placeholder="0" value={f.ob||0} onChange={e=>sf2(p=>({...p,ob:parseFloat(e.target.value)||0}))}/><div style={{fontSize:13,color:"var(--mu)",marginTop:2}}>Amount already owed to vendor before using this system</div></div>}
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){tell("Name required");return;} onSave({...f,ob:f.ob||0,id:isE?f.id:uid()});onClose();}}>✓ Save</button></div>
    </div></div>);
  };
  return (
    <div>
      <div className="fstrip">
        <Srch v={q} oc={sq} ph="Search broker/vendor…"/>
        <select className="fsel" value={fTy} onChange={e=>sTy(e.target.value)}>
          <option value="">All Types</option>{["broker","transporter","local"].map(t=><option key={t}>{t}</option>)}
        </select>
        <button className="btn b-main" style={{marginLeft:"auto"}} onClick={()=>{sEV(null);sf(true);}}>+ Add Vendor</button>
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
        {[["Vendors",list.length],["With Opening Bal.",list.filter(v=>(v.ob||0)>0).length],["Total Opening Bal.",pkr(list.reduce((s,v)=>s+(v.ob||0),0))],["Total Payable",pkr(total)]].map(([l,v],i)=>(
          <div key={i} className="sp"><div className="spl">{l}</div><div className="spv" style={{color:i===2?"#B45309":i===3?"var(--rd)":undefined}}>{v}</div></div>
        ))}
      </div>
      <div className="card">
        <div className="ch" style={{background:HERO}}>
          <div><div className="ct sf" style={{color:"#fff",fontSize:14}}>Broker and vendor payables</div><div style={{fontSize:13,color:"#FFFFFF88"}}>{CO.name}</div></div>
          <div style={{textAlign:"right"}}><div style={{fontSize:13,color:"#B6C0D3"}}>Total payable</div><div className="sf fw8" style={{fontSize:20,color:"#fff",letterSpacing:"-.5px"}}>{pkr(total)}</div></div>
        </div>
        <div className="tw">
          <table>
            <thead><tr><th>#</th><th>Broker / Vendor</th><th>Type</th><th>Phone</th><th>Bank</th><th style={{textAlign:"right"}}>Opening Bal.</th><th style={{textAlign:"right"}}>Payable Balance</th><th className="rm-cell" aria-label="Actions"></th></tr></thead>
            <tbody>
              {list.map((v,i)=>(
                <tr key={v.id} className="row-go" onClick={()=>openLedger(v)} title="Open ledger">
                  <td className="c-mu">{i+1}</td>
                  <td className="fw7 c-nv">{v.name}</td>
                  <td><span style={{fontSize:13,background:"var(--bg)",padding:"3px 8px",borderRadius:7,color:"var(--mu)",fontWeight:600}}>{v.type}</span></td>
                  <td style={{fontFamily:"monospace",fontSize:13,color:"var(--mu)"}}>{v.phone||"—"}</td>
                  <td className="c-mu">{v.bank||"—"}</td>
                  <td style={{textAlign:"right"}}><span className="sf fw7" style={{fontSize:13,color:(v.ob||0)>0?"#B45309":"var(--mu)"}}>{(v.ob||0)===0?"—":pkr(v.ob||0)}</span></td>
                  <td style={{textAlign:"right"}}><span className="sf fw8" style={{fontSize:16,color:getBalance(v)>0?"var(--rd)":"var(--mu)"}}>{getBalance(v)===0?"—":pkr(getBalance(v))}</span></td>
                  <td className="rm-cell"><RowMenu label={`Actions for ${v.name}`}>
                    <button className="btn b-o b-xs" role="menuitem" onClick={()=>openLedger(v)}>📒 Open ledger</button>
                    {!addOnly&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>sP(v)}>💳 Record payment</button>}
                    {!addOnly&&<button className="btn b-o b-xs" role="menuitem" onClick={()=>{sEV(v);sf(true);}}>✏ Edit vendor</button>}
                    {!addOnly&&<button className="btn b-r b-xs" role="menuitem" onClick={()=>sd(v.id)}>🗑 Delete</button>}
                  </RowMenu></td>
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

// One tap used to delete a cash entry with no question, and a deleted entry cannot be brought back.
const okToDelete = e => ask(`Delete this entry?\n\n${fmtDate(e.date)}, ${e.cat}\n${pkr(e.amt)}${e.desc?`\n${e.desc}`:''}\n\nIt cannot be brought back.`,{yes:'Delete',danger:true});

const ExpensesPage = ({jump,expenses,setExpenses,trips=[],clients=[],vendors=[],staff=[],payroll=[],toast,addOnly=false}) => {
  const [tab,setTab]=useState("cashflow");
  const [dirModal,setDirModal]=useState(null); // which head is open for new entry
  const [dirForm,setDirForm]=useState({date:today(),amount:"",desc:"",method:"Cash",bank:""});

  // Director / Special Fund heads — each maps to a category in expenses
  const DIR_HEADS = [
    {id:"dir_faiz",   label:"Faiz Ahmed Faiz",       role:"Director",            color:"#1D4ED8", bg:"#EFF6FF", icon:"👤"},
    {id:"dir_awais",  label:"Muhammad Awais Ch",      role:"Director / CEO",      color:"#1D4ED8", bg:"#EFF6FF", icon:"👤"},
    {id:"dir_home",   label:"Home / Utility Bills",   role:"Household Expenses",  color:"#64748B", bg:"#F0FDF4", icon:"🏠"},
    {id:"dir_charity",label:"Charity / Zakat",        role:"Charitable Funds",    color:"#166534", bg:"#F0FDF4", icon:"🤲"},
    {id:"dir_medical",label:"Mehar Yasin Medical Camp",role:"Free Medical Camp for Poor", color:"#DC2626", bg:"#FEF2F2", icon:"🏥"},
  ];
  const headCategory = {
    dir_faiz:    "Drawing - Faiz Ahmed Faiz",
    dir_awais:   "Drawing - Muhammad Awais Ch",
    dir_home:    "Home / Utility Bills",
    dir_charity: "Charity / Zakat",
    dir_medical: "Mehar Yasin Medical Camp",
  };
  const [modal,sm]=useState(false);
  useEffect(()=>{ if(jump?.page==='expenses'&&jump.open==='new'&&!addOnly){ setTab('cashflow'); sm(true); } },[jump?.n]);
  const [fMo,sFMo]=useState(today().slice(0,7));
  const [fYr,sFYr]=useState(today().slice(0,4));
  const [fFrom,sFFrom]=useState("");
  const [fTo,sFTo]=useState("");
  const [viewMode,setVM]=useState("month"); // "month"|"year"|"all"|"custom"
  const [f,sf]=useState({date:today(),cat:"Guest & Mess",desc:"",amt:"",type:"out",bank:""});

  const CATS=[
    // Office Expenses
    "Guest & Mess","Stationery","Courier","Travelling","Computer","Office Rent","Cleaning","Office Maintenance & Repairs","Salaries","Utilities","Fuel","Bank Charges",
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

  // 4. Payroll runs not already posted to the expense register (salaries count once)
  payrollRunsNotInExpenses(payroll, expenses).filter(r=>inPeriod(r.date)).forEach(r=>{
    allEvents.push({
      date:r.date, id:'pr-'+r.id,
      category:"Salaries",
      description:`Payroll — ${r.month}${r.staffCount?` · ${r.staffCount} staff`:''} · Net Rs ${(r.net||0).toLocaleString()}`,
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
  const months = [...new Set([...allDates.map(d=>d.slice(0,7)), fMo])].filter(Boolean).sort().reverse(); // keep the selected month listed even when it is empty
  const years  = [...new Set([...allDates.map(d=>d.slice(0,4)), fYr])].filter(Boolean).sort().reverse();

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
      <div style={{background:HERO,borderRadius:20,padding:"20px 24px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:12}}>
        <div>
          <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:16,marginBottom:3}}>💵 Cash Flow Management</div>
          <div style={{fontSize:13,color:"#94A3B8"}}>{CO.name} · Period: {PERIOD_LABEL}</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          {["month","year","all","custom"].map(m=>(
            <button key={m} onClick={()=>setVM(m)}
              style={{padding:"5px 12px",borderRadius:7,border:"none",cursor:"pointer",fontSize:13,fontWeight:700,
                background:viewMode===m?"#FFB020":"#FFFFFF22",color:viewMode===m?"#1B2A4A":"#fff"}}>
              {m==="month"?"Monthly":m==="year"?"Yearly":m==="all"?"All Time":"Date Range"}
            </button>
          ))}
          {viewMode==="month"&&<select value={fMo} onChange={e=>sFMo(e.target.value)}
            style={{padding:"5px 10px",borderRadius:7,border:"none",fontSize:13,background:"#FFFFFF22",color:"#fff",cursor:"pointer"}}>
            {months.map(m=>{const[yr,mo]=m.split("-");const mn=["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][parseInt(mo)];return<option key={m} value={m} style={{color:"#1B2A4A"}}>{mn} {yr}</option>;})}
          </select>}
          {viewMode==="year"&&<select value={fYr} onChange={e=>sFYr(e.target.value)}
            style={{padding:"5px 10px",borderRadius:7,border:"none",fontSize:13,background:"#FFFFFF22",color:"#fff",cursor:"pointer"}}>
            {years.map(y=><option key={y} value={y} style={{color:"#1B2A4A"}}>{y}</option>)}
          </select>}
          {viewMode==="custom"&&<>
            <input type="date" value={fFrom} onChange={e=>sFFrom(e.target.value)}
              style={{padding:"4px 8px",borderRadius:7,border:"none",fontSize:13,background:"#FFFFFF22",color:"#fff",cursor:"pointer",colorScheme:"dark"}}/>
            <span style={{color:"#94A3B8",fontSize:13}}>to</span>
            <input type="date" value={fTo} onChange={e=>sFTo(e.target.value)}
              style={{padding:"4px 8px",borderRadius:7,border:"none",fontSize:13,background:"#FFFFFF22",color:"#fff",cursor:"pointer",colorScheme:"dark"}}/>
          </>}
          {!addOnly&&<button className="btn" onClick={()=>sm(true)}
            style={{background:"#FFB020",color:"#1B1300",border:"none",padding:"7px 14px",borderRadius:8,fontWeight:700,fontSize:13,cursor:"pointer"}}>
            ➕ New Entry
          </button>}
        </div>
      </div>

      {/* ── KPI CARDS ── */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:16}} className="cf-kpi">
        {[
          {l:"Total Inflow",v:pkr(totIn),c:"#166534",bg:"linear-gradient(135deg,#F0FDF4,#DCFCE7)",ic:"📥"},
          {l:"Total Outflow",v:pkr(totOut),c:"#DC2626",bg:"linear-gradient(135deg,#FEF2F2,#FECACA)",ic:"📤"},
          {l:"Net Cash Flow",v:pkr(netFlow),c:netFlow>=0?"#1B2A4A":"#DC2626",bg:netFlow>=0?"linear-gradient(135deg,#EFF6FF,#DBEAFE)":"linear-gradient(135deg,#FEF2F2,#FECACA)",ic:netFlow>=0?"💰":"⚠"},
          {l:"Transactions",v:allEvents.length,c:"#B45309",bg:"linear-gradient(135deg,#FFFBEB,#FEF3C7)",ic:"📋"},
        ].map((k,i)=>(
          <div key={i} className="stat">
            <div className="stat-i" style={{color:k.c,background:k.c+"17"}}>{k.ic}</div>
            <div>
              <div style={{fontFamily:"'Sora',sans-serif",fontWeight:700,fontSize:20,letterSpacing:"-.4px",color:"var(--nv)",lineHeight:1.15}}>{typeof k.v==="number"?k.v:k.v}</div>
              <div className="stat-l">{k.l}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── TABS ── */}
      <div className="tabs">
        {[["cashflow","💵 Daily Cash Flow"],["directors","👤 Directors & Funds"],["breakdown","📊 Breakdown"],["register","📒 Expense Register"]].map(([id,lbl])=>(
          <button key={id} onClick={()=>setTab(id)} className={`tab ${tab===id?"on":""}`}>
            {lbl}
          </button>
        ))}
      </div>

      {/* ── TAB: CASH FLOW ── */}
      {tab==="cashflow"&&(
        <div className="card">
          <div className="ch" style={{background:HERO,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{color:"#fff"}}>
              <div className="ct sf" style={{color:"#fff",fontSize:13}}>Cash movements, {PERIOD_LABEL}</div>
              <div style={{fontSize:13,color:"#94A3B8",marginTop:2}}>Client receipts · Vendor payments · Office expenses · Payroll</div>
            </div>
            <button className="btn b-o" style={{background:"#FFFFFF14",color:"#fff",borderColor:"#FFFFFF30",fontSize:13}} onClick={()=>{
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
                <th style={{textAlign:"center",fontSize:13}}>Source</th>
                <th style={{textAlign:"right"}}>Inflow</th>
                <th style={{textAlign:"right"}}>Outflow</th>
                <th style={{textAlign:"right"}}>Period Balance</th>
              </tr></thead>
              <tbody>
                {!eventsDisp.length&&<tr><td colSpan={7} style={{textAlign:"center",padding:30,color:"var(--mu)"}}>No transactions in this period</td></tr>}
                {eventsDisp.map((e,i)=>(
                  <tr key={e.id} style={{background:i%2===0?"transparent":"var(--bg)"}}>
                    <td style={{fontSize:13,color:"var(--mu)",whiteSpace:"nowrap"}}>{e.date}</td>
                    <td><span style={{fontSize:13,background:`${e.sourceColor}18`,color:e.sourceColor,padding:"2px 8px",borderRadius:5,fontWeight:700,whiteSpace:"nowrap"}}>{e.category}</span></td>
                    <td style={{fontSize:13,maxWidth:260,overflow:"hidden",textOverflow:"ellipsis"}}>{e.description}</td>
                    <td style={{textAlign:"center"}}><span style={{fontSize:13,color:"#94A3B8",padding:"1px 6px",background:"var(--bg)",borderRadius:4,border:"1px solid var(--bd)"}}>{e.source}</span></td>
                    <td style={{textAlign:"right",color:"var(--gn)",fontWeight:700}}>{e.type==="in"?pkr(e.amount):"—"}</td>
                    <td style={{textAlign:"right",color:"var(--rd)",fontWeight:700}}>{e.type==="out"?pkr(e.amount):"—"}</td>
                    <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:e.runBal>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.runBal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{padding:"9px 16px",borderTop:"1px solid var(--bd)",display:"flex",gap:20,fontSize:13,flexWrap:"wrap",alignItems:"center"}}>
            <span>📥 Inflow: <strong style={{color:"var(--gn)"}}>{pkr(totIn)}</strong></span>
            <span>📤 Outflow: <strong style={{color:"var(--rd)"}}>{pkr(totOut)}</strong></span>
            <span style={{fontSize:13,color:"var(--mu)",flexShrink:0}}>ℹ Period Balance = cumulative net within selected period only</span>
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
              const allEntries=expenses.filter(e=>e.cat===headCategory[h.id]);
              const entries=allEntries.filter(e=>inPeriod(e.date));
              const total=paidOut(entries);
              const thisMonth=paidOut(allEntries.filter(e=>e.date?.slice(0,7)===today().slice(0,7)));
              return(
                <div key={h.id} style={{background:h.bg,borderRadius:13,padding:"16px 18px",borderLeft:`4px solid ${h.color}`,boxShadow:"0 2px 8px #00000011"}}>
                  <div style={{fontSize:20,marginBottom:6}}>{h.icon}</div>
                  <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:20,color:h.color}}>{pkr(total)}</div>
                  <div style={{fontSize:13,fontWeight:700,color:"#64748B",marginTop:2}}>{h.label}</div>
                  <div style={{fontSize:13,color:"#94A3B8",marginTop:2}}>{h.role}</div>
                  <div style={{fontSize:13,color:h.color,marginTop:4,fontWeight:600}}>This month: {pkr(thisMonth)}</div>
                </div>
              );
            })}
          </div>

          {/* Individual ledgers */}
          {DIR_HEADS.map(h=>{
            const cat = headCategory[h.id];
            const entries = [...expenses.filter(e=>e.cat===cat&&inPeriod(e.date))].sort((a,b)=>a.date.localeCompare(b.date));
            let run=0;
            const rows=entries.map(e=>{run+=paidOut([e]);return{...e,runBal:run};}).reverse();
            const total=paidOut(entries);
            const count=entries.length;
            return(
              <div key={h.id} className="card" style={{marginBottom:18}}>
                {/* Card header */}
                <div style={{background:HERO,borderRadius:"18px 18px 0 0",padding:"14px 20px",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
                  <div style={{display:"flex",alignItems:"center",gap:12}}>
                    <div style={{width:44,height:44,borderRadius:11,background:h.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>{h.icon}</div>
                    <div>
                      <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:"#fff",fontSize:16}}>{h.label}</div>
                      <div style={{fontSize:13,color:"#94A3B8",marginTop:1}}>{h.role} · {count} entries</div>
                    </div>
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:16}}>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,fontSize:20,color:"#FFB020"}}>{pkr(total)}</div>
                      <div style={{fontSize:13,color:"#94A3B8"}}>Total Disbursed</div>
                    </div>
                    {!addOnly&&<button onClick={()=>{setDirModal(h.id);setDirForm({date:today(),amount:"",desc:"",method:"Cash",bank:""}); }}
                      style={{padding:"8px 16px",borderRadius:9,background:h.color,border:"none",color:"#fff",fontWeight:700,fontSize:13,cursor:"pointer",whiteSpace:"nowrap"}}>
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
                          <td style={{fontSize:13,color:"var(--mu)"}}>{rows.length-i}</td>
                          <td style={{fontSize:13,color:"var(--mu)",whiteSpace:"nowrap"}}>{e.date}</td>
                          <td style={{fontWeight:500}}>{e.desc||"—"}</td>
                          <td style={{textAlign:"right",fontWeight:800,color:e.type==="in"?"var(--gn)":"#DC2626",fontSize:14}}>{e.type==="in"?"Returned "+pkr(e.amt):pkr(e.amt)}</td>
                          <td><span style={{fontSize:13,background:"var(--bg)",padding:"2px 9px",borderRadius:5,fontWeight:600,color:"var(--mu)"}}>{e.bank||"Cash"}</span></td>
                          <td style={{textAlign:"right",fontWeight:800,fontFamily:"'Sora',sans-serif",color:h.color}}>{pkr(e.runBal)}</td>
                          <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{
                            if(!(await okToDelete(e))) return;
                            try{await API.deleteExpense(e.id);setExpenses(p=>p.filter(x=>x.id!==e.id));toast("Entry deleted");}catch(err){toast("Error: "+err.message);}
                          }} title="Delete" aria-label="Delete">🗑</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Footer summary */}
                {rows.length>0&&<div style={{padding:"10px 18px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",fontSize:13,flexWrap:"wrap",gap:8}}>
                  <span style={{color:"var(--mu)"}}>Entries: <strong>{count}</strong></span>
                  <span style={{color:"var(--mu)"}}>This Month: <strong style={{color:h.color}}>{pkr(paidOut(expenses.filter(e=>e.cat===cat&&e.date?.slice(0,7)===today().slice(0,7))))}</strong></span>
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
                    <div style={{fontSize:13,fontWeight:600,color:"var(--nv)",marginBottom:3}}>{cat}</div>
                    <div style={{height:6,borderRadius:3,background:"var(--bd)",overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:3,background:`hsl(${200+i*25},70%,45%)`,width:`${totOut>0?Math.round(amt/totOut*100):0}%`}}/>
                    </div>
                  </div>
                  <div style={{textAlign:"right",minWidth:90}}>
                    <div style={{fontWeight:800,color:"var(--rd)",fontSize:13}}>{pkr(amt)}</div>
                    <div style={{fontSize:13,color:"var(--mu)"}}>{totOut>0?Math.round(amt/totOut*100):0}%</div>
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
                    <div style={{fontSize:13,fontWeight:600,color:"var(--nv)",marginBottom:3}}>{s.l}</div>
                    <div style={{height:6,borderRadius:3,background:"var(--bd)",overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:3,background:s.c,width:`${totIn>0?Math.round(s.v/totIn*100):0}%`}}/>
                    </div>
                  </div>
                  <div style={{textAlign:"right",minWidth:90}}>
                    <div style={{fontWeight:800,color:s.c,fontSize:13}}>{pkr(s.v)}</div>
                    <div style={{fontSize:13,color:"var(--mu)"}}>{totIn>0?Math.round(s.v/totIn*100):0}%</div>
                  </div>
                </div>
              ))}
              <div style={{padding:"12px 16px",background:"var(--bg)",margin:"8px 12px",borderRadius:8}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,fontSize:13}}><span>Total Inflow</span><strong style={{color:"var(--gn)"}}>{pkr(totIn)}</strong></div>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,fontSize:13}}><span>Total Outflow</span><strong style={{color:"var(--rd)"}}>{pkr(totOut)}</strong></div>
                <div style={{display:"flex",justifyContent:"space-between",fontSize:13,paddingTop:6,borderTop:"1px solid var(--bd)"}}><span style={{fontWeight:700}}>Net Flow</span><strong style={{color:netFlow>=0?"var(--nv)":"var(--rd)",fontSize:16}}>{pkr(netFlow)}</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: EXPENSE REGISTER ── */}
      {tab==="register"&&(
        <div className="card">
          <div className="ch" style={{background:HERO}}>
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
                    <td><span style={{fontSize:13,padding:"2px 7px",borderRadius:5,fontWeight:700,background:e.type==="in"?"#F0FDF4":"#FEF2F2",color:e.type==="in"?"#166534":"#DC2626"}}>{e.type==="in"?"IN":"OUT"}</span></td>
                    <td><span style={{fontSize:13,background:"var(--bg)",padding:"2px 8px",borderRadius:5,color:"var(--mu)",fontWeight:700}}>{e.cat}</span></td>
                    <td>{e.desc}</td>
                    <td style={{textAlign:"right",color:"var(--gn)",fontWeight:700}}>{e.type==="in"?pkr(e.amt):"—"}</td>
                    <td style={{textAlign:"right",color:"var(--rd)",fontWeight:700}}>{e.type==="out"?pkr(e.amt):"—"}</td>
                    <td style={{textAlign:"right",fontWeight:800,color:e.runBal>=0?"var(--nv)":"var(--rd)"}}>{pkr(e.runBal)}</td>
                    <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{if(!(await okToDelete(e))) return;try{await API.deleteExpense(e.id);se(p=>p.filter(x=>x.id!==e.id));toast("Entry deleted");}catch(err){toast("Error: "+err.message);}}} title="Delete" aria-label="Delete">🗑</button>}</td>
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
                  <div style={{fontSize:13,color:"#64748B"}}>{h.role} — recorded as cash outflow</div>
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
                if(!amt||amt<=0){tell("Enter a valid amount");return;}
                if(!dirForm.desc.trim()){tell("Enter a description");return;}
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
                  <option>Cleaning</option>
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
            if(!parseFloat(f.amt)){tell("Enter amount");return;}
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
const StaffPage = ({staff,setStaff:ss,payroll,setPayroll,expenses=[],setExpenses,trips=[],toast,addOnly=false,userRole="Super Admin"}) => {
  const [history,sh]=[payroll,setPayroll];
  const [tab,st]=useState("staff");
  const [q,sq]=useState("");
  const [modal,sm]=useState(null);
  const [editS,sES]=useState(null);
  const [del,sd]=useState(null);
  const [advModal,sAM]=useState(null);
  const [payrollMonth,sPM]=useState(null);  // null = closed, "" = this month, or a past month
  const [record,setRecord]=useState(null);
  const canRunPayroll=['Super Admin','Manager Finance'].includes(userRole);
  const byDate=(a,b)=>String(b.date).localeCompare(String(a.date))||b.id-a.id;
  const pkDay=karachiToday();
  const gaps=payrollGaps({payroll,expenses,trips,from:shiftMonth(pkDay.slice(0,7),-12)+'-01',today:pkDay});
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
      <div className="mh"><span className="mt">{isE?"✏ Edit Staff Member":"👤 Add Staff Member"}</span><MX onClick={onClose}/></div>
      <div className="mb">
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Employee ID</label>
            <input className="fc" value={isE?f.id:"Auto (EMP001…)"} readOnly style={{background:"var(--bg)",color:"var(--mu)"}}/>
            {!isE&&<div style={{fontSize:13,color:"var(--mu)",marginTop:3}}>Assigned automatically when you save — safe after deletes / 20+ staff</div>}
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
        <button className="btn b-p" onClick={()=>{if(!f.name.trim()){tell("Name required");return;} onSave(f);onClose();}}>✓ {isE?"Update":"Add Staff"}</button>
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
          <div style={{fontWeight:700}}>{emp.name} <span style={{fontSize:13,color:"var(--mu)"}}>{emp.id}</span></div>
          <div style={{fontSize:13,color:"var(--mu)",marginTop:2}}>Gross Salary: <strong>{pkr(emp.salary)}</strong> · Current Advance Balance: <strong style={{color:emp.advance>emp.salary?"var(--rd)":"var(--am)"}}>{pkr(emp.advance)}</strong></div>
        </div>
        <div style={{display:"flex",gap:0,marginBottom:12,borderRadius:7,overflow:"hidden",border:"1.5px solid #E4E9F1"}}>
          {[["advance","💵 Give Advance","#C77700"],["repayment","↩︎ Repayment","#166534"]].map(([t,l,c])=>(
            <button key={t} type="button" onClick={()=>sf2(p=>({...p,type:t}))} style={{flex:1,padding:"7px 0",fontSize:13,fontWeight:700,cursor:"pointer",border:"none",
              background:f.type===t?c:"#F8FAFC",color:f.type===t?"#fff":"#64748B"}}>{l}</button>
          ))}
        </div>
        <div className="fg fg3 mb14">
          <div className="fgp"><label className="flab">Date</label><input className="fc" type="date" value={f.date} onChange={e=>sf2(p=>({...p,date:e.target.value}))}/></div>
          <div className="fgp" style={{gridColumn:"span 2"}}><label className="flab">Amount (Rs) *</label><input className="fc" type="number" placeholder="10000" value={f.amount} onChange={e=>sf2(p=>({...p,amount:e.target.value}))}/></div>
        </div>
        <div className="fgp"><label className="flab">Note / Description</label><input className="fc" value={f.note} onChange={e=>sf2(p=>({...p,note:e.target.value}))}/></div>
        {amt>0&&<div style={{marginTop:11,padding:"9px 13px",background:isRepay?"#F0FDF4":"#FFFBEB",border:`1px solid ${isRepay?"#BBF7D0":"#FDE68A"}`,borderRadius:8,fontSize:13}}>
          {isRepay?"✅ Repayment — New balance: ":"💵 New advance total: "}<strong style={{color:isRepay?"#166534":"var(--am)"}}>{pkr(Math.max(0,emp.advance+(isRepay?-amt:amt)))}</strong>
          {!isRepay&&emp.advance+amt>emp.salary&&<span style={{color:"var(--rd)",fontSize:13,marginLeft:8}}>⚠ Exceeds monthly salary!</span>}
        </div>}
      </div>
      <div className="mft"><button className="btn b-o" onClick={onClose}>Cancel</button>
        <button className="btn b-am" onClick={()=>{if(!amt){tell("Enter amount");return;} onSave(f);onClose();}}>{isRepay?"↩︎ Record Repayment":"💵 Record Advance"}</button>
      </div>
    </div></div>);
  };

  return (
    <div>
      <div className="kg">
        {[
          {em:"👥",l:"Total Staff",v:staff.length,d:`${staff.filter(e=>e.status==="Active").length} active`,ib:"#1D4ED8"},
          {em:"💵",l:"Total Advances",v:pkr(totalAdv),d:`${highAdv} exceed monthly salary`,ib:"#B45309"},
          {em:"💰",l:"Monthly Payroll",v:pkr(totalSalary),d:`Net: ${pkr(totalSalary-totalDed)}`,ib:"#0B7F63"},
          {em:"⚠",l:"High Advances",v:highAdv,d:"Above salary limit",ib:"#C8323C"},
        ].map((k,i)=>(
          <div key={i} className="kc">
            <div className="ki" style={{color:k.ib,background:k.ib+"17"}}>{k.em}</div>
            <div className="kv">{k.v}</div><div className="kl">{k.l}</div><div className="kd">{k.d}</div>
          </div>
        ))}
      </div>

      <div style={{display:"flex",flexWrap:"wrap",gap:10,justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <div className="tabs" style={{marginBottom:0}}>
          <button className={`tab ${tab==="staff"?"on":""}`} onClick={()=>st("staff")}>👥 Staff Management</button>
          <button className={`tab ${tab==="history"?"on":""}`} onClick={()=>st("history")}>📋 Payroll History</button>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
          {tab==="staff"&&<><Srch v={q} oc={sq} ph="Search by name, ID, position…"/>{!addOnly&&<button className="btn b-main" onClick={()=>{sES(null);sm("staff");}}>+ Add Staff</button>}</>}
          {!addOnly&&<button className="btn b-am" onClick={()=>sPM("")}>⚙ Process Payroll</button>}
        </div>
      </div>

      {gaps.length>0&&canRunPayroll&&<PayrollGaps gaps={gaps} onRun={sPM} onOpen={setRecord}/>}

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
                        {highA&&<span style={{fontSize:13}}>⚠</span>}
                        <div>
                          <div style={{fontWeight:700,fontSize:13}}>{e.name}</div>
                          <div style={{fontSize:13,color:"var(--mu)",fontFamily:"monospace"}}>{e.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>{e.pos}</td>
                    <td><span style={{fontSize:13,background:"var(--bg)",padding:"2px 8px",borderRadius:5,fontWeight:700,color:"var(--mu)"}}>{e.dept}</span></td>
                    <td style={{textAlign:"right",fontWeight:700,color:"var(--nv)"}}>{pkr(e.salary)}</td>
                    <td style={{textAlign:"right"}}>
                      <span className={highA?"adv-warn":"adv-ok"}>{pkr(e.advance)}</span>
                    </td>
                    <td style={{textAlign:"right",fontWeight:600,color:e.deduction?"var(--rd)":"var(--mu)"}}>{e.deduction?pkr(e.deduction):"—"}</td>
                    <td><span style={{fontSize:13,background:e.status==="Active"?"#F0FDF4":"#FEF2F2",color:e.status==="Active"?"var(--gn)":"var(--rd)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{e.status}</span></td>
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
          <div style={{padding:"9px 13px",borderTop:"1px solid var(--bd)",display:"flex",justifyContent:"space-between",fontSize:13,color:"var(--mu)"}}>
            <span>{staff.filter(e=>e.status==="Active").length} active · {staff.filter(e=>e.status!=="Active").length} inactive</span>
            <span>Monthly Payroll: <strong style={{color:"var(--nv)"}}>{pkr(totalSalary)}</strong> · Net (after deductions): <strong style={{color:"var(--gn)"}}>{pkr(totalSalary-totalDed)}</strong></span>
          </div>
        </div>
      )}

      {tab==="history"&&(
        <div className="card">
          <div className="ch"><div className="ct">Payroll History</div><button className="btn b-o b-sm" onClick={()=>{
            downloadCSV([["Month","Paid On","Gross","Deductions","Net","Staff Paid","Status"],...history.map(h=>[h.month,h.date,h.gross,h.gross-h.net,h.net,h.staffCount??"",h.status])],"PGT_Payroll_History.csv");
            toast("Payroll history exported!");
          }}>⬇ Export CSV</button></div>
          <div className="tw">
            <table>
              <thead><tr><th>Month</th><th>Paid On</th><th style={{textAlign:"right"}}>Gross Payroll</th><th style={{textAlign:"right"}}>Deductions</th><th style={{textAlign:"right"}}>Net Paid</th><th style={{textAlign:"right"}}>Staff</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {history.map(h=>(
                  <tr key={h.id}>
                    <td className="fw7" style={{color:"var(--nv)"}}>{h.month}</td>
                    <td className="c-mu">{fmtDate(h.date)}</td>
                    <td className="c-nv fw7" style={{textAlign:"right"}}>{pkr(h.gross)}</td>
                    <td style={{textAlign:"right",color:"var(--rd)"}}>{pkr(h.gross-h.net)}</td>
                    <td style={{textAlign:"right",fontWeight:800,color:"var(--gn)"}}>{pkr(h.net)}</td>
                    <td style={{textAlign:"right"}}>{h.staffCount||"—"}</td>
                    <td><span style={{fontSize:13,background:"#F0FDF4",color:"var(--gn)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{h.status}</span></td>
                    <td><button className="btn b-o b-xs" onClick={()=>setRecord(h)}>View</button></td>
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
  toast(rec.type==="repayment"?`↩︎ Repayment of ${pkr(parseFloat(rec.amount))} recorded for ${advModal.name}`:`💵 ${pkr(parseFloat(rec.amount))} advance recorded for ${advModal.name}`);
}catch(e){toast("Error: "+e.message);}}}/>}
      {payrollMonth!==null&&<PayrollDialog payroll={payroll} startMonth={payrollMonth} missing={gaps.filter(g=>!g.maybe).map(g=>g.ym)} canRun={canRunPayroll} toast={toast} printHTML={printHTML} downloadCSV={downloadCSV} onClose={()=>sPM(null)} onDone={run=>{
        sh(p=>[run,...p].sort(byDate));
        const taken=new Map((run.lines||[]).map(l=>[l.staffId,l.advanceDeducted||0]));
        ss(p=>p.map(e=>taken.get(e.id)?{...e,advance:Math.max(0,(e.advance||0)-taken.get(e.id))}:e));
      }}/>}
      {record&&<PayrollRecord run={record} payroll={history} onMoved={r=>{
        sh(p=>p.map(x=>x.id===r.id?{...x,month:r.month}:x));
        if(r.expenseId) setExpenses?.(p=>p.map(x=>x.id===r.expenseId?{...x,desc:r.desc}:x));
      }} canUndo={userRole==="Super Admin"} toast={toast} printHTML={printHTML} onClose={()=>setRecord(null)} onUndone={r=>{
        sh(p=>p.filter(x=>x.id!==r.id));
        const back=new Map(r.restored.map(x=>[x.staffId,x.amount]));
        ss(p=>p.map(e=>back.get(e.id)?{...e,advance:(e.advance||0)+back.get(e.id)}:e));
        if(r.expenseId) setExpenses?.(p=>p.filter(x=>x.id!==r.expenseId));
      }}/>}
      {del&&<ConfirmDel msg="Remove this staff member?" onYes={async()=>{try{await API.deleteStaff(del);ss(p=>p.filter(x=>x.id!==del));sd(null);toast("Staff removed");}catch(e){toast("Error: "+e.message);}}} onNo={()=>sd(null)}/>}
      {showAdvDetail&&advStaff&&(
        <div className="mov"><div className="mod mod-lg">
          <div className="mh" style={{background:HERO}}>
            <span className="mt" style={{color:"#fff"}}>📒 Advance Ledger — {advStaff.name}</span>
            <MX onClick={()=>{sAD(false);sAS(null);sAH([]);}}/>
          </div>
          <div className="mb">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <div style={{background:"var(--bg)",borderRadius:8,padding:"8px 13px",fontSize:13}}>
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
                    <td style={{fontSize:13,color:"var(--mu)"}}>{i+1}</td>
                    <td>{rec.date}</td>
                    <td><span style={{fontSize:13,fontWeight:700,background:rec.type==="repayment"?"#F0FDF4":"#FFFBEB",color:rec.type==="repayment"?"#166534":"#B45309",padding:"2px 8px",borderRadius:20}}>{rec.type==="repayment"?"↩︎ Repayment":"💵 Advance"}</span></td>
                    <td style={{color:"var(--mu)"}}>{rec.note||"—"}</td>
                    <td style={{textAlign:"right",fontWeight:700,color:rec.type==="repayment"?"var(--gn)":"var(--am)"}}>{rec.type==="repayment"?"-":""}{pkr(rec.amount)}</td>
                    <td>{!addOnly&&<button className="btn b-r b-xs" onClick={async()=>{if(!(await ask("Remove this record?",{yes:"Remove",danger:true})))return;try{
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

const esc = s => String(s??'').replace(/[&<>]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const tilesHTML = list => `<div class="kpig" style="grid-template-columns:repeat(${Math.min(list.length,4)},1fr)">${list.map(([v,l,c='#1B2A4A'])=>`<div class="kpic" style="border-color:${c}"><div class="kpiv" style="color:${c}">${v}</div><div class="kpil">${l}</div></div>`).join('')}</div>`;

/** One client's or vendor's ledger. `led` is what ledgerForPeriod returns and `when` is its period in words. */
function printLedger(type, party, led, when, notes=[]) {
  const isC = type==='client', past = !!led.to && led.to < today();
  const sums = p => p.map(([l,v],i)=>`${v<0?'− ':i?'+ ':''}${l} ${pkr(Math.abs(v))}`).join(' ');
  const parts = e => { const p=amountParts(e); return p.length<2?'':`<div style="font-size:9.5px;color:#64748B;margin-top:2px">${sums(p)}</div>`; };
  const weight = Math.round(led.rows.reduce((s,e)=>s+(e.weight||0),0)*100)/100;
  const says = [led.trips>0&&`<strong>${led.trips} trip${led.trips===1?'':'s'}</strong>${weight?`, ${weight} tons`:''}: ${sums(partsTotal(led.rows))} = <strong>${pkr(led.debit)}</strong>`, ...notes, past&&`Balance today: <strong>${pkr(party.balance)}</strong>`].filter(Boolean);
  printHTML(`
    ${buildLH(`${isC?'CLIENT':'VENDOR'} LEDGER — ${esc(party.name.toUpperCase())}`,[{l:'Trips',v:led.trips},{l:'Payments',v:led.payments},{l:'Closing Balance',v:pkr(led.closing)}],`Period: ${when}`)}
    ${tilesHTML([[pkr(led.opening),'Opening balance'],[pkr(led.debit),isC?'Billed in this period':'Payable for this period’s trips','#B45309'],[pkr(led.credit),isC?'Received in this period':'Paid in this period','#166534'],[pkr(led.closing),`Closing balance${past?` on ${fmtDate(led.to)}`:''}`,'#1D4ED8']])}
    <div style="font-size:11px;color:#475569;margin:2px 0 4px"><strong style="color:#1B2A4A">${esc(party.name)}</strong>${[party.contact,party.phone,isC?party.creditDays&&`Credit days: ${party.creditDays}`:party.bank&&`Bank: ${party.bank}`].filter(Boolean).map(x=>` &nbsp;·&nbsp; ${esc(x)}`).join('')}</div>
    <div class="tw"><table><thead><tr><th>#</th><th>Date</th><th>Voucher</th><th>Description</th><th class="r">${isC?'Billed':'Payable'}</th><th class="r">${isC?'Received':'Paid'}</th><th class="r">Balance</th></tr></thead><tbody>
    ${led.opening||led.from?`<tr style="background:#FFFBEB"><td></td><td class="nowrap">${led.from||'—'}</td><td></td><td><strong>Opening balance</strong>${led.from?' (everything before this date)':''}</td><td class="r">—</td><td class="r">—</td><td class="r" style="font-weight:800">${pkr(led.opening)}</td></tr>`:''}
    ${led.rows.map((e,i)=>`<tr${e.credit?' style="background:#F0FDF4"':''}><td class="nowrap" style="font-size:10px;color:#94A3B8">${i+1}</td><td class="nowrap">${e.date}</td><td style="font-family:monospace;font-size:10px">${esc(e.vno)}</td><td style="font-size:10.5px">${esc(e.desc)}${e.bank?` · ${esc(e.bank)}`:''}${e.detail?`<div style="font-size:9.5px;color:#475569;margin-top:2px">${esc(e.detail)}</div>`:''}${parts(e)}</td><td class="r nv">${e.debit?pkr(e.debit):'—'}</td><td class="r gn">${e.credit?pkr(e.credit):'—'}</td><td class="r" style="font-weight:800">${pkr(e.balance)}</td></tr>`).join('')
      ||`<tr><td colspan="7" style="text-align:center;padding:20px;color:#64748B">No trips or payments in this period</td></tr>`}
    <tr class="tot"><td colspan="4" class="r">TOTAL, ${when.toUpperCase()}</td><td class="r am">${pkr(led.debit)}</td><td class="r am">${pkr(led.credit)}</td><td class="r am" style="font-size:14px">${pkr(led.closing)}</td></tr></tbody></table></div>
    ${says.length?`<div style="margin-top:10px;font-size:10.5px;color:#475569">${says.map(x=>`<div style="margin-top:3px">${x}</div>`).join('')}</div>`:''}
    ${isC?`<div style="margin-top:12px;padding:9px 13px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:7px;font-size:10px;color:#1e40af">🏦 <strong>Payment to PGT:</strong> ${CO.bankName} &nbsp;·&nbsp; Account: <strong>${CO.bankAccount}</strong> &nbsp;·&nbsp; Acc# <strong>${CO.bankNum}</strong></div>`
      :'<div style="margin-top:10px;font-size:10px;color:#64748B">Payable = freight + halting + weigh station − munshiyana</div>'}
    <div class="wm">${CO.name} · Confidential</div>`,`Ledger — ${party.name} — ${when}`,'landscape');
}

function buildLH(title, kpis=[], scope='') {
  return `<div class="lh">
    <div class="lh-top">
      <div class="lh-logo">
        <div class="lh-icon">🚛</div>
        <div class="lh-co"><div class="lh-name">${CO.name}</div><div class="lh-sub">NTN: ${CO.ntn} &nbsp;·&nbsp; ${CO.phone} &nbsp;·&nbsp; ${CO.email}</div></div>
      </div>
      ${kpis.length?`<div class="lh-kpi">${kpis.map(k=>`<div class="kpi-b"><div class="kpi-l">${k.l}</div><div class="kpi-v">${k.v}</div></div>`).join('')}</div>`:''}
    </div>
    <div class="lh-bar"><span class="lh-rtitle">${title}</span><span class="lh-rdate">Generated: ${fmtDate(today())}</span></div>
    ${scope?`<div class="lh-scope">${scope}</div>`:''}
    <div class="lh-addr"><span>📍 ${CO.address}</span><span style="margin-left:18px">🏦 ${CO.bankName} &nbsp;·&nbsp; Acct: <strong>${CO.bankAccount}</strong> &nbsp;·&nbsp; ${CO.bankNum}</span></div>
  </div>`;
}

// One-table reports. Column kinds: t text, b bold, s small, n number, m rupees, g profit, d amount owed, p percent, i days left.
const CELL = {
  t:v=>`<td${/^(PGT-\d+|\d\d? \w{3} \d{4})$/.test(v)?' class="nowrap"':''}>${esc(v||'—')}</td>`, b:v=>`<td class="nv">${esc(v||'—')}</td>`, s:v=>`<td${/^[\d\s+-]+$/.test(v||'')?' class="nowrap"':''} style="font-size:10px;color:#64748B">${esc(v||'—')}</td>`,
  n:v=>`<td class="r">${v??'—'}</td>`, m:v=>`<td class="r nowrap">${v===null?'—':pkr(v)}</td>`, g:v=>`<td class="r nowrap ${v<0?'rd':'gn'}">${pkr(v)}</td>`,
  d:v=>`<td class="r nowrap ${v>0?'rd':''}">${pkr(v)}</td>`, p:v=>`<td class="r am">${(v||0).toFixed(1)}%</td>`,
  i:v=>`<td class="r ${v!=null&&v<60?'rd':''}">${v??'—'}</td>`, // days left, red under 60
};
const tableHTML = ({cols,rows,total}) => `<div class="tw"><table><thead><tr><th>#</th>${cols.map(([h,k])=>`<th${'tbs'.includes(k)?'':' class="r"'}>${h}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((r,i)=>`<tr><td class="nowrap">${i+1}</td>${r.map((v,c)=>CELL[cols[c][1]](v)).join('')}</tr>`).join('')||`<tr><td colspan="${cols.length+1}" style="text-align:center;padding:20px;color:#64748B">Nothing to show for this filter</td></tr>`}
  ${total&&rows.length?`<tr class="tot"><td></td>${total.map((v,c)=>{const k=cols[c][1];return `<td class="${'tbs'.includes(k)?'':'r nowrap am'}">${v===''||v==null?'':'mgd'.includes(k)?pkr(v):k==='p'?v.toFixed(1)+'%':v}</td>`;}).join('')}</tr>`:''}</tbody></table></div>`;
const sumOf = (list,k) => list.reduce((s,x)=>s+(Number(x[k])||0),0);
const marginOf = (profit,revenue) => revenue>0?(profit/revenue)*100:0;
const FILTER_PARTS = ['province','client','vendor']; // what the reports filter holds besides the dates

// ─── ASSET PAPERS ──────────────────────────────────────────
// The register, and the slip a person signs when a thing is given to them.
const signFor = (text,person) => `<p style="margin:22px 0 46px;font-size:12px;line-height:1.7">${text}</p>
  <div class="sig-row"><div class="sig" style="min-width:200px"><div class="sig-line">Received by: ${esc(person)}</div></div><div class="sig" style="min-width:200px"><div class="sig-line">Given by, for PGT International</div></div></div>`;
const printAssetList = (list,scope='',person='') => {
  const t=assetTotals(list), here=list.some(isHere);
  printHTML(`${buildLH('PGT ASSETS',here?[{l:'Items',v:t.items},{l:'Bought For',v:pkr(t.cost)}]:[{l:'Records',v:list.length},{l:'Money Received',v:pkr(sumOf(list,'goneAmount'))}],`Position on ${fmtDate(today())}${scope?` · ${esc(scope)}`:''}`)}
    ${here?tilesHTML([[t.items,'Items'],...t.byStatus.map((s,i)=>[s.items,s.name,['#166534','#1D4ED8','#B45309'][i]])]):''}
    <div class="dense">${tableHTML(assetTable(list))}</div>
    ${person&&here?signFor('I have received the things listed above from PGT International (Private) Limited. I will take care of them and return them when the company asks.',person):''}
    <div class="wm">${CO.name} · Confidential</div>`,'PGT Assets','landscape');
};
const printAssetSlip = a => {
  const row=(l,v)=>v?`<div class="vch-row"><div class="vch-l">${l}</div><div class="vch-v">${esc(v)}</div></div>`:'';
  printHTML(`${buildLH('ASSET HANDOVER SLIP',[{l:'Asset No.',v:assetNo(a.id)}],`Given to: ${esc(a.holder)}`)}
    <div class="vch">${row('Asset',a.name+(a.qty>1?` × ${a.qty}`:''))}${row('Brand and model',a.details)}${row('Number',a.serial)}${row('Condition',a.condition)}${row('Place',a.location)}${row('Date',dayText(today()))}</div>
    ${signFor('I have received this from PGT International (Private) Limited. I will take care of it and return it when the company asks.',a.holder)}`,'Asset Handover Slip');
};
const saveAssetExcel = (list,scope='') => downloadTableExcel({title:'PGT ASSETS',file:'Assets',scope:[`Position on ${fmtDate(today())}`,scope].filter(Boolean).join(' · '),...assetTable(list)});

const ReportsPage = ({trips: recentTrips,clients,vendors,assets,staff,expenses,payroll,toast,userRole="Super Admin"}) => {
  const [trips, setReportTrips] = useState(recentTrips);
  // Nothing can be printed until every trip is here, so a report is never short.
  const [loaded,setLoaded] = useState(''); // '' while loading, then 'yes' or 'failed'
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setLoaded('');
    API.fetchTrips({ all: '1' })
      .then(r => { if (live) { setReportTrips(r.data || []); setLoaded('yes'); } })
      .catch(() => { if (live) setLoaded('failed'); });
    return () => { live = false; };
  }, [attempt]);

  // ── One filter for the whole page. Every report and every Excel file follows it ──
  const [rMo,setRMo]   = useState('');  // YYYY-MM
  const [rYr,setRYr]   = useState('');  // YYYY
  const [rFrom,setRFrom]= useState(''); // YYYY-MM-DD
  const [rTo,setRTo]   = useState('');  // YYYY-MM-DD
  const [rProv,setRProv]= useState('');
  const [selClient,setSelClient] = useState('');
  const [selVendor,setSelVendor] = useState('');
  const pickPeriod = (mo='',yr='',from='',to='') => { setRMo(mo); setRYr(yr); setRFrom(from); setRTo(to); };
  // A report is about one client or one vendor, never both.
  const pickParty = (kind,name) => { setSelClient(kind==='client'?name:''); setSelVendor(kind==='vendor'?name:''); };
  const period = {mo:rMo,yr:rYr,from:rFrom,to:rTo};
  const when   = periodName(period);
  const {from,to} = periodRange(period);
  const range  = useMemo(()=>({from,to}),[from,to]);
  const picked = {province:rProv,client:selClient,vendor:selVendor};
  const narrowed  = FILTER_PARTS.some(k=>picked[k]);
  const hasFilter = when!=='All time'||narrowed;
  const inReportPeriod = d => (!from||d>=from)&&(!to||d<=to);
  const ended  = !!to && to<today();
  const fTrips = trips.filter(t=>inReportPeriod(t.date)&&(!rProv||(t.province||'Punjab')===rProv)&&(!selClient||t.client===selClient)&&(!selVendor||t.broker===selVendor));

  // What a report covers, in words. `uses` names the parts of the filter that report can follow.
  const scopeOf = (uses=FILTER_PARTS) => [when,...uses.filter(k=>picked[k]).map(k=>k==='province'?rProv:`${k==='client'?'Client':'Vendor'}: ${picked[k]}`)].join(' · ');
  const LH = (title,kpis,uses=FILTER_PARTS) => {
    const left = FILTER_PARTS.filter(k=>picked[k]&&!uses.includes(k));
    return buildLH(title,kpis,`Report for: ${esc(scopeOf(uses))}${left.length?`<small>The ${left.join(' and ')} filter does not apply to this report.</small>`:''}`);
  };

  // Papers for a client or vendor say only which trips they cover.
  const docScope = scopeOf(['province'])==='All time'?'':`Trips: ${esc(scopeOf(['province']))}`;

  // Every client's and vendor's opening, billed, paid and closing amounts for the period.
  const cBal = useMemo(()=>partyLedgers('client',clients.filter(c=>!selClient||c.name===selClient),trips,range),[clients,trips,range,selClient]);
  const vBal = useMemo(()=>partyLedgers('vendor',vendors.filter(v=>!selVendor||v.name===selVendor),trips,range),[vendors,trips,range,selVendor]);
  const totRecv  = sumOf(cBal,'closing');
  const totPay   = sumOf(vBal,'closing');
  // Revenue and profit count completed trips only; the rest is shown as expected profit.
  const bTrips   = fTrips.filter(isBilled);
  const totRev   = sumOf(bTrips,'cFreight');
  const totProf  = sumOf(bTrips,'profit');
  const expProf  = expectedProfit(fTrips);
  // The server sends payroll only to finance roles; do not show them a company profit without salaries.
  const canSeeCosts = ['Super Admin','Manager Finance','Accounts Manager'].includes(userRole);
  // Salaries and office expenses belong to the whole company, not to one province, client or vendor.
  const tripOnly = !canSeeCosts||narrowed;
  const due = salariesDue({ staff, payroll, expenses, trips, today: karachiToday(), from, to: to||'9999-12-31' });
  const coProfit = companyProfit({ tripProfit: totProf, payroll, expenses, due, inPeriod: inReportPeriod });
  const missingPay = payrollNote(due);
  const live     = fTrips.filter(t=>t.status==='In Transit').length;

  // The full workbook, or only the sheets a report needs. The same filter as the printed reports.
  const excelFile = (sheets,name,uses) => () => {
    try {
      const fn = downloadFullExcel({trips,logTrips:fTrips,clients:cBal.map(l=>l.party),vendors:vBal.map(l=>l.party),assets,staff,expenses:expenses||[],payroll:payroll||[],range,scope:scopeOf(uses),tripOnly,...(sheets&&{sheets,name})});
      toast('📥 Excel downloaded: '+fn);
    } catch(e) {
      toast('❌ Excel export error: '+e.message);
      console.error('Excel error:', e);
    }
  };

  // ── PRINT FUNCTIONS ─────────────────────────────────────────

  // A report that is one table. The paper copy and the Excel file are made from the same rows.
  const tableReport = (title,uses,build) => {
    const run = excel => () => {
      const r = build();
      if (excel) { toast('📥 Excel downloaded: '+downloadTableExcel({title,scope:scopeOf(uses),...r})); return; }
      printHTML(`${LH(title,r.kpis,uses)}${r.top||''}${tableHTML(r)}<div class="wm">${CO.name} · Confidential</div>`,title,'landscape');
      toast('Report opened!');
    };
    return {uses,action:run(false),excel:run(true)};
  };

  const balanceReport = kind => tableReport(kind==='client'?'PARTIES BALANCE — RECEIVABLE ACCOUNTS':'BROKERS AND VENDORS — PAYABLE ACCOUNTS',[kind],()=>{
    const isC=kind==='client', list=(isC?cBal:vBal).filter(l=>!hasFilter||l.opening||l.rows.length);
    const tot=['opening','trips','debit','credit','closing'].map(k=>sumOf(list,k));
    const closing=`Closing Balance${ended?`, ${fmtDate(to)}`:''}`;
    return {
      file:isC?'Clients_Balance':'Vendors_Balance',
      kpis:[{l:isC?'Clients':'Vendors',v:list.length},{l:isC?'Total Receivable':'Total Payable',v:pkr(tot[4])}],
      top:tilesHTML([[pkr(tot[0]),'Opening balance'],[pkr(tot[2]),isC?'Billed':'Payable for trips','#B45309'],[pkr(tot[3]),isC?'Received':'Paid','#166534'],[pkr(tot[4]),closing,isC?'#1D4ED8':'#DC2626']]),
      cols:[...(isC?[['Client','b'],['Contact','t'],['Phone','s'],['Credit Days','n']]:[['Vendor / Broker','b'],['Type','t'],['Phone','s'],['Bank','s']]),['Opening Balance','m'],['Completed Trips','n'],[isC?'Billed':'Payable for Trips','m'],[isC?'Received':'Paid','m'],[closing,'d']],
      rows:list.map(l=>[...(isC?[l.party.name,l.party.contact,l.party.phone,l.party.creditDays]:[l.party.name,l.party.type||'broker',l.party.phone,l.party.bank]),l.opening,l.trips,l.debit,l.credit,l.closing]),
      total:['TOTAL','','','',...tot],
    };
  });

  const agingReport = () => tableReport('RECEIVABLES AGING',['client'],()=>{
    const asOf=ended?to:today(), list=receivablesAging(cBal.map(l=>l.party),trips,asOf), late=sumOf(list,'total')-sumOf(list,'due');
    return {
      file:'Receivables_Aging',
      kpis:[{l:'Clients Owing',v:list.length},{l:'Late',v:pkr(late)}],
      top:tilesHTML([[pkr(sumOf(list,'due')),'Not due yet','#166534'],[pkr(sumOf(list,'d30')),'1 to 30 days late','#B45309'],[pkr(sumOf(list,'d60')),'31 to 60 days late','#C2410C'],[pkr(sumOf(list,'over')),'More than 60 days late','#DC2626']])
        +`<div style="font-size:10.5px;color:#64748B">Position on ${fmtDate(asOf)}. Payments are taken off the oldest bills first. A bill is late when it is older than the client’s credit days.</div>`,
      cols:[['Client','b'],['Phone','s'],['Credit Days','n'],['Balance','m'],['Not Due Yet','m'],['1–30 Days Late','m'],['31–60 Days Late','m'],['Over 60 Days Late','d'],['Oldest Unpaid Bill','t'],['Days Late','n']],
      rows:list.map(a=>[a.party.name,a.party.phone,a.creditDays,a.total,a.due,a.d30,a.d60,a.over,a.oldest||'Opening balance',a.oldest?a.late:null]),
      total:['TOTAL','','',...['total','due','d30','d60','over'].map(k=>sumOf(list,k)),'',''],
    };
  });

  // Reports about trips: completed trips inside the filter, grouped one way or another.
  const tripReport = (title,file,build) => tableReport(title,FILTER_PARTS,()=>({file,...build()}));

  const printLogBook = () => {
    const body = `
      ${LH('LOG BOOK — TRIP REGISTER',[
        {l:'Total Revenue',v:pkr(totRev)},
        {l:'Trip Profit',v:pkr(totProf)},
        {l:'Live Trips',v:live},
      ])}
      <div class="kpig">
        <div class="kpic"><div class="kpiv">${fTrips.length}</div><div class="kpil">Total Trips</div></div>
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(totRev)}</div><div class="kpil">Total Revenue</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(totProf)}</div><div class="kpil">Trip Profit, completed trips</div><div class="kpis">Expected from other trips: ${pkr(expProf)}</div></div>
        <div class="kpic"><div class="kpiv">${totRev>0?((totProf/totRev)*100).toFixed(1):0}%</div><div class="kpil">Profit Margin</div></div>
      </div>
      <div style="background:#FEF3C7;border:1px solid #FDE68A;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:10px;color:#92400E">
        ℹ️ <strong>Halting Charges</strong> are paid by vehicle owners — not deducted from PGT profit. &nbsp;|&nbsp;
        <strong>Profit Formula:</strong> Client Freight + Weight Station − Vendor Freight + Munshiyana  (Local/Shift &amp; Halting = pass-through)
      </div>
      <div class="tw dense"><table><thead><tr><th>#</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Broker</th><th>Builty</th><th>Product</th><th>Route</th><th>Province</th><th class="r">Wt(T)</th><th class="r">Mode</th><th class="r">Co.Freight</th><th class="r">V.Freight</th><th class="r">Munsh.</th><th class="r">L/Shift</th><th class="r">Halting⚠</th><th class="r">Profit</th><th>Status</th></tr></thead><tbody>
      ${fTrips.map((t,i)=>`<tr><td class="nowrap" style="color:#94A3B8">${i+1}</td><td class="nowrap" style="color:#64748B">${t.date}</td><td class="nv nowrap">${t.vehicle}</td><td style="max-width:100px;overflow:hidden;text-overflow:ellipsis">${t.client.split(',')[0]}</td><td style="font-size:10px;color:#64748B;max-width:70px;overflow:hidden;text-overflow:ellipsis">${(t.broker||'').split(' ').slice(0,2).join(' ')}</td><td style="font-family:monospace;font-size:10px">${t.builty||'—'}</td><td>${t.product}</td><td style="font-size:10px;color:#64748B;max-width:110px;overflow:hidden;text-overflow:ellipsis">${t.route}</td><td style="text-align:center"><span style="font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:8px;background:${t.province==='Karachi'?'#FEF2F2':t.province==='Punjab'?'#EFF6FF':'#F3F4F6'};color:${t.province==='Karachi'?'#DC2626':t.province==='Punjab'?'#1D4ED8':'#6B7280'}">${t.province||'Punjab'}</span></td><td class="r">${t.weight||'—'}</td><td style="font-size:9px;color:#1D4ED8;text-align:center">${t.freightMode==='perTon'?'Per Ton':'Lump Sum'}</td><td class="r nv">${pkr(t.cFreight)}</td><td class="r" style="color:#64748B">${pkr(t.vFreight)}</td><td class="r" style="color:#166534">${pkr(t.munshiyana)}</td><td class="r" style="color:#64748B">${pkr(t.localShift)}</td><td class="r" style="color:#B45309;font-size:10px">${(t.haltingCharges||0)>0?pkr(t.haltingCharges):'—'}</td><td class="r ${(t.profit||0)>=0?'gn':'rd'}">${pkr(t.profit)}</td><td><span style="background:${(({Booked:'#EFF6FF',Paid:'#ECFDF5','In Transit':'#FFFBEB',Delivered:'#F0FDF4',Invoiced:'#F5F3FF'})[t.status]||'#F1F5F9')};color:${(({Booked:'#1D4ED8',Paid:'#065F46','In Transit':'#B45309',Delivered:'#15803D',Invoiced:'#6D28D9'})[t.status]||'#64748B')};padding:2px 7px;border-radius:20px;font-size:9.5px;font-weight:700">${t.status}</span></td></tr>`).join('')}
      <tr class="tot"><td colspan="11" class="r">TOTALS, ALL TRIPS LISTED</td><td class="r am">${pkr(fTrips.reduce((s,t)=>s+(t.cFreight||0),0))}</td><td colspan="3"></td><td class="r" style="color:#FDE68A">${pkr(fTrips.reduce((s,t)=>s+(t.haltingCharges||0),0))}</td><td class="r gn">${pkr(fTrips.reduce((s,t)=>s+(t.profit||0),0))}</td><td></td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Log Book','landscape');
    toast('Log Book opened!');
  };

  // Ledgers, invoices, payment advice and vouchers are for one party, so it has to be chosen first.
  const chosen = kind => {
    const p=(kind==='client'?clients:vendors).find(x=>x.name===picked[kind]);
    if(!p) toast(`Choose a ${kind} first`);
    return p;
  };
  const partyLedger = kind => {
    const get = () => { const p=chosen(kind); return p&&(kind==='client'?cBal:vBal).find(l=>l.party.id===p.id); };
    return {
      uses:[kind],
      action:()=>{
        const led=get(); if(!led) return;
        const waiting=trips.filter(t=>t[kind==='client'?'client':'broker']===led.party.name&&!isBilled(t)&&inReportPeriod(t.date)).length;
        printLedger(kind,led.party,led,when,[
          waiting&&`${waiting} more trip${waiting===1?' of this period is':'s of this period are'} booked or on the road. A trip joins the ledger when it is delivered.`,
          rProv&&`The province filter (${rProv}) is not used in a ledger, because payments are not recorded by province.`,
        ]);
        toast(`${kind==='client'?'Client':'Vendor'} ledger opened!`);
      },
      excel:()=>{ const led=get(); if(led) toast('📥 Excel downloaded: '+downloadLedgerExcel(kind,led,when)); },
    };
  };

  const printVendorPaymentSlip = () => {
    const vn = chosen('vendor'); if(!vn) return;
    const vTrips = bTrips.filter(t=>t.broker===vn.name);
    if(!vTrips.length){toast(`No completed trips for ${vn.name}, ${scopeOf([])}`);return;}
    const totFreight = vTrips.reduce((s,t)=>s+(t.vFreight||0),0);
    const totHalting = vTrips.reduce((s,t)=>s+((t.vendorHalting||0)),0);
    const totMu      = vTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
    const totVWSC    = vTrips.reduce((s,t)=>s+(t.vendorWeightStation||0),0);
    const netPayable = totFreight + totHalting + totVWSC - totMu;
    const body = `
      ${buildLH(`VENDOR PAYMENT ADVICE — ${esc(vn.name.toUpperCase())}`,[
        {l:'Net Payable',v:pkr(netPayable)},
        {l:'Date',v:fmtDate(today())},
      ],docScope)}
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
        const vwsc = t.vendorWeightStation||0;
        const net  = (t.vFreight||0) + halt + vwsc - mu;
        return `<tr>
          <td>${i+1}</td><td>${t.date}</td><td class="nv">${t.vehicle}</td>
          <td style="font-family:monospace;font-size:10px">${t.builty||'—'}</td>
          <td>${t.product}</td><td style="font-size:10px;color:#64748B">${t.route}</td>
          <td class="r rd">${pkr(t.vFreight)}</td>
          <td class="r" style="color:#1D4ED8">${halt>0?'+'+pkr(halt):'—'}</td>
          <td class="r" style="color:#0E7490">${vwsc>0?'+'+pkr(vwsc):'—'}</td>
          <td class="r" style="color:#B45309">${mu>0?'−'+pkr(mu):'—'}</td>
          <td class="r" style="font-weight:800;color:#1B2A4A">${pkr(net)}</td>
        </tr>`;
      }).join('')}
      <tr class="tot">
        <td colspan="6" class="r">TOTALS</td>
        <td class="r am">${pkr(totFreight)}</td>
        <td class="r am">${totHalting>0?'+'+pkr(totHalting):'—'}</td>
        <td class="r am">${totVWSC>0?'+'+pkr(totVWSC):'—'}</td>
        <td class="r am">${totMu>0?'−'+pkr(totMu):'—'}</td>
        <td class="r am" style="font-size:14px">${pkr(netPayable)}</td>
      </tr></tbody></table></div>
      <div style="margin-top:14px;max-width:320px;margin-left:auto;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:14px 18px">
        <div style="font-size:10px;font-weight:800;color:#1B2A4A;margin-bottom:8px;text-transform:uppercase">Payment Summary</div>
        <div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:11px"><span>Vendor Freight</span><span style="font-weight:700">${pkr(totFreight)}</span></div>
        ${totHalting>0?`<div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:11px"><span style="color:#1D4ED8">+ Halting Charges</span><span style="font-weight:700;color:#1D4ED8">+${pkr(totHalting)}</span></div>`:''}
        ${totVWSC>0?`<div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:11px"><span style="color:#0E7490">+ Weigh Station</span><span style="font-weight:700;color:#0E7490">+${pkr(totVWSC)}</span></div>`:''}
        ${totMu>0?`<div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:11px"><span style="color:#B45309">− Munshiyana</span><span style="font-weight:700;color:#B45309">−${pkr(totMu)}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:8px 10px;background:#1B2A4A;color:#F59E0B;border-radius:7px"><span>NET PAYABLE</span><span>${pkr(netPayable)}</span></div>
      </div>
      <div class="sig-row"><div class="sig"><div class="sig-line">Prepared By</div></div><div class="sig"><div class="sig-line">Authorised By — Finance</div></div><div class="sig"><div class="sig-line">Received By (Vendor)</div></div></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,`Payment Advice — ${vn.name}`,'landscape');
    toast('Vendor payment advice opened!');
  };

  const printPnL = () => {
    const rev=totRev, vc=bTrips.reduce((s,t)=>s+(t.vFreight||0),0);
    const mu=bTrips.reduce((s,t)=>s+(t.munshiyana||0),0);
    // Trip profit is the saved profit of each completed trip, the same figure every screen shows.
    const gross=totProf, other=gross-(rev-vc+mu);
    const {recorded,dueSalaries,dueMonths,runs,manualSalaries,directorRows,costs,office,officeRows,loans,heldRows,held,net}=coProfit;
    const pct=v=>(rev>0?((v/rev)*100).toFixed(1):0)+'%';
    const cost=v=>v<0?`+${pkr(-v)}`:`(${pkr(v)})`;
    const salNote=[runs?`${runs} payroll run${runs===1?'':'s'}`:'no payroll recorded',manualSalaries?'plus manual entries':''].filter(Boolean).join(', ');
    const body = `
      ${LH('PROFIT & LOSS STATEMENT',[
        {l:'Revenue',v:pkr(rev)},
        tripOnly?{l:'Trip Profit',v:pkr(gross)}:{l:'Company Profit',v:pkr(net)},
        {l:'Margin',v:pct(tripOnly?gross:net)},
      ])}
      <div class="kpig">
        <div class="kpic" style="border-color:#D97706"><div class="kpiv" style="color:#D97706">${pkr(rev)}</div><div class="kpil">Revenue</div></div>
        <div class="kpic" style="border-color:#166534"><div class="kpiv" style="color:#166534">${pkr(gross)}</div><div class="kpil">Trip Profit</div></div>
        ${tripOnly?`<div class="kpic"><div class="kpiv">${bTrips.length}</div><div class="kpil">Completed Trips</div></div><div class="kpic"><div class="kpiv">${pct(gross)}</div><div class="kpil">Trip Margin</div></div>`:`<div class="kpic" style="border-color:#DC2626"><div class="kpiv" style="color:#DC2626">${pkr(costs)}</div><div class="kpil">${loans?'Salaries, Office, Installments':'Salaries and Office'}</div></div>
        <div class="kpic" style="border-color:#1B2A4A"><div class="kpiv">${pkr(net)}</div><div class="kpil">Company Profit</div></div>`}
      </div>
      <div class="sec-h">1. TRIP PROFIT (${bTrips.length} completed trips)</div>
      <table><thead><tr><th>Description</th><th class="r">Amount (Rs)</th><th class="r">% of Revenue</th></tr></thead><tbody>
      <tr><td>Client Freight</td><td class="r nv">${pkr(rev)}</td><td class="r">100%</td></tr>
      <tr><td>Vendor / Broker Freight</td><td class="r rd">(${pkr(vc)})</td><td class="r">${pct(vc)}</td></tr>
      <tr><td>Munshiyana recovered from vendors</td><td class="r gn">+${pkr(mu)}</td><td class="r">${pct(mu)}</td></tr>
      ${other?`<tr><td>Weigh station and halting, client less vendor</td><td class="r ${other>0?'gn':'rd'}">${other>0?'+'+pkr(other):'('+pkr(-other)+')'}</td><td class="r">${pct(other)}</td></tr>`:''}
      <tr class="tot"><td>TRIP PROFIT</td><td class="r am">${pkr(gross)}</td><td class="r">${pct(gross)}</td></tr></tbody></table>
      ${tripOnly?`<div style="background:#FEF3C7;border:1px solid #FDE68A;border-radius:6px;padding:7px 12px;margin-top:10px;font-size:10.5px;color:#92400E">${canSeeCosts?'Salaries and office expenses belong to the whole company, so company profit is shown only without a province, client or vendor filter.':'Salaries and company profit are visible to finance roles only.'}</div>`:`
      <div class="sec-h">2. COMPANY PROFIT</div>
      <table><thead><tr><th>Description</th><th class="r">Amount (Rs)</th></tr></thead><tbody>
      <tr><td>Staff Salaries (${salNote})</td><td class="r rd">(${pkr(recorded)})</td></tr>
      ${dueSalaries?`<tr><td>Staff salaries due, payroll not run yet: ${monthsText(dueMonths)}</td><td class="r rd">(${pkr(dueSalaries)})</td></tr>`:''}
      ${directorRows.map(r=>`<tr><td>Director salary, ${r.cat.replace('Drawing - ','')}</td><td class="r rd">${cost(r.amount)}</td></tr>`).join('')}
      ${officeRows.map(r=>`<tr><td>${r.cat}</td><td class="r rd">${cost(r.amount)}</td></tr>`).join('')}
      <tr><td><strong>Total office expenses</strong></td><td class="r rd">(${pkr(office)})</td></tr>
      ${loans?`<tr><td>Vehicle installments paid to banks and sellers</td><td class="r rd">${cost(loans)}</td></tr>`:''}
      <tr class="tot" style="background:#0f1c34"><td>COMPANY PROFIT</td><td class="r" style="color:#F59E0B;font-size:15px">${pkr(net)} <span style="font-size:10px;opacity:.8">(${pct(net)} margin)</span></td></tr></tbody></table>
      ${missingPay?`<div style="background:#FEF3C7;border:1px solid #FDE68A;border-radius:6px;padding:7px 12px;margin-top:10px;font-size:10.5px;color:#92400E">${missingPay}</div>`:''}
      ${heldRows.length?`<div class="sec-h">NOT SUBTRACTED YET, WAITING FOR A DECISION</div>
      <table><tbody>${heldRows.map(r=>`<tr><td>${r.cat}</td><td class="r">${pkr(r.amount)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="r nv">${pkr(held)}</td></tr></tbody></table>`:''}`}
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'P&L Statement','landscape');
    toast('P&L statement opened!');
  };

  const printStaff = async () => {
    const runs=(payroll||[]).filter(r=>r.date&&inReportPeriod(salaryDate(r))).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    // Each person's slip is printed when a period is chosen. Runs made before slips were saved have only their totals.
    const slips=when==='All time'?[]:await Promise.all(runs.filter(r=>r.staffCount).map(r=>API.fetchPayrollLines(r.id).then(x=>[r,x.data||[]]).catch(()=>[r,null])));
    const gross=staff.reduce((s,e)=>s+(e.salary||0),0), ded=staff.reduce((s,e)=>s+(e.deduction||0),0), adv=staff.reduce((s,e)=>s+(e.advance||0),0);
    const body = `
      ${LH('STAFF & PAYROLL REPORT',[
        {l:'Payrolls',v:runs.length},
        {l:'Gross Salaries',v:pkr(sumOf(runs,'gross'))},
        {l:'Net Paid',v:pkr(sumOf(runs,'net'))},
      ],[])}
      <div class="sec-h">SALARIES PAID, ${when.toUpperCase()}</div>
      ${tableHTML({cols:[['Salary Month','b'],['Paid On','t'],['Staff','n'],['Gross','m'],['Advances Cut','m'],['Net Paid','m']],rows:runs.map(r=>[r.month,r.date,r.staffCount||null,r.gross,r.advances,r.net]),total:['TOTAL','','',sumOf(runs,'gross'),sumOf(runs,'advances'),sumOf(runs,'net')]})}
      ${slips.map(([r,lines])=>`<div class="sec-h">SALARY SLIPS, ${r.month.toUpperCase()}</div>${lines?tableHTML({cols:[['Name','b'],['Position','t'],['Gross','m'],['Advance Cut','m'],['Other Deduction','m'],['Net Paid','m'],['Bank','s'],['Account','s']],rows:lines.map(l=>[l.staffName,l.position,l.gross,l.advanceDeducted,l.otherDeduction,l.net,l.bank,l.acc]),total:['TOTAL','',...['gross','advanceDeducted','otherDeduction','net'].map(k=>sumOf(lines,k)),'','']}):'<div style="font-size:11px;color:#B91C1C">These slips could not be loaded. Please print again.</div>'}`).join('')}
      <div class="sec-h">STAFF LIST TODAY</div>
      ${tilesHTML([[staff.filter(e=>e.status==='Active').length,'Active Staff'],[pkr(gross),'Monthly Gross','#D97706'],[pkr(adv),'Total Advances','#DC2626'],[pkr(gross-ded),'Net Payroll','#166534']])}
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
    // The register starts from the cash that was there before the period, so its balance is the real one.
    const opening = from ? -paidOut((expenses||[]).filter(e=>e.date&&e.date<from)) : 0;
    const exp = withRunningBalance((expenses||[]).filter(e=>e.date&&inReportPeriod(e.date)),opening);
    const totIn=sumOf(exp.filter(e=>e.type==='in'),'amt'), totOut=sumOf(exp.filter(e=>e.type==='out'),'amt');
    const body = `
      ${LH('OFFICE EXPENSES — CASH REGISTER',[
        {l:'Entries',v:exp.length},
        {l:'Closing Balance',v:pkr(opening+totIn-totOut)},
      ],[])}
      ${tilesHTML([[pkr(opening),'Opening balance'],[pkr(totIn),'Cash in','#166534'],[pkr(totOut),'Cash out','#DC2626'],[pkr(opening+totIn-totOut),'Closing balance','#D97706']])}
      <div class="tw"><table><thead><tr><th>#</th><th>Date</th><th>Office</th><th>Category</th><th>Description</th><th class="r">Cash In</th><th class="r">Cash Out</th><th class="r">Running Balance</th></tr></thead><tbody>
      ${from?`<tr style="background:#FFFBEB"><td></td><td>${from}</td><td></td><td></td><td><strong>Opening balance</strong></td><td class="r">—</td><td class="r">—</td><td class="r nv">${pkr(opening)}</td></tr>`:''}
      ${exp.map((e,i)=>`<tr><td style="color:#94A3B8;font-size:10px">${i+1}</td><td>${e.date}</td><td style="font-weight:700">${e.office||'SWL'}</td><td>${e.cat}</td><td style="color:#64748B">${e.desc}</td><td class="r gn">${e.type==='in'?pkr(e.amt):'—'}</td><td class="r rd">${e.type==='out'?pkr(e.amt):'—'}</td><td class="r nv">${pkr(e.balance||0)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5" class="r">TOTALS</td><td class="r am">${pkr(totIn)}</td><td class="r am">${pkr(totOut)}</td><td class="r am">${pkr(opening+totIn-totOut)}</td></tr></tbody></table></div>
      <div class="wm">${CO.name} · Confidential</div>`;
    printHTML(body,'Office Expenses Report','landscape');
    toast('Expenses report opened!');
  };

  const printInvoice = async () => {
    const cl = chosen('client'); if(!cl) return;
    const clTrips = fTrips.filter(t=>t.client===cl.name&&t.status==='Invoiced');
    if(!clTrips.length){toast(`No trips with status Invoiced for ${cl.name}, ${when}`);return;}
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

    // Worked out trip by trip, exactly as the ledger does: GST on freight + halting of GST trips only.
    const whtPct = whtLabel(clTrips); // '7%', or '6% / 7%' when the trips differ
    const taxes = clTrips.filter(t=>t.isGSTInvoice).map(t=>computeGstInvoice({...t,whtPct:tripWhtRate(t)}));
    const gstRaw       = taxes.reduce((s,x)=>s+x.gstAmount,0);
    const totalInvoice = baseTotal + gstRaw;
    const incomeTx     = taxes.reduce((s,x)=>s+x.incomeTax,0);
    const gstDed20     = taxes.reduce((s,x)=>s+x.gstDeduction,0);
    const grandTotal   = totalInvoice - incomeTx - gstDed20;                            // Step 6: net receivable

    // Has any extra charges?
    const hasExtras = totalWSC > 0 || totalCH > 0;

    // Columns differ for GST vs non-GST
    const gstColSpan = isGST ? 10 : (hasExtras ? 10 : 9);

    const body = `
      ${buildLH(`${isGST?'GST ':''}INVOICE — ${esc(cl.name.toUpperCase())}`,[
        {l:isGST?'Invoice (incl. GST)':'Invoice Total',v:pkr(grandTotal)},
        {l:'Date',v:fmtDate(today())},
      ],docScope)}
      ${isGST?`<div style="background:linear-gradient(135deg,#1D4ED8,#2563EB);color:#fff;padding:6px 16px;font-size:10px;font-weight:700;letter-spacing:.5px">
        🧾 GST INVOICE &nbsp;·&nbsp; GST: ${gstPct}%${ded20?' (20% deduction applied)':''} &nbsp;·&nbsp; Withholding Tax Deducted: ${whtPct}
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
          <div style="font-size:10px;color:#94A3B8">Outstanding today: ${pkr(cl.balance)}</div>
        </div>
      </div>

      <div class="tw dense"><table><thead><tr>
        <th>#</th><th>Date</th><th>Vehicle</th><th>Builty #</th><th>BL #</th><th>Product</th><th>Route</th><th class="r">Weight (T)</th>
        ${totalWSC>0?'<th class="r">Wt.Station</th>':''}
        ${totalCH>0?'<th class="r">Halting</th>':''}
        <th class="r">Freight</th>
        ${isGST?`<th class="r">Sub Total</th><th class="r">GST (${gstPct}%)</th><th class="r">Total (incl.GST)</th><th class="r">Tax ${whtPct}</th>${ded20?'<th class="r">GST Ded 20%</th>':''}<th class="r" style="color:#166534">Net Receivable</th>`:''}
      </tr></thead><tbody>
      ${clTrips.length?clTrips.map((t,i)=>{
        const tWsc    = t.weightStationCharges||0;
        const tCH     = (t.clientHalting||0);
        const tSub    = (t.cFreight||0) + tCH;                                          // Step 1: sub total = freight + halting
        const tGstFull= t.isGSTInvoice ? Math.round(tSub*parseFloat(t.gstPct||16)/100) : 0; // Step 2: full GST on sub total
        const tTotal  = tSub + tGstFull;                                                 // Step 3: total incl GST
        const tRate   = tripWhtRate(t);
        const tTax    = t.isGSTInvoice ? Math.round(tTotal*tRate/100) : 0;             // Step 4: withholding tax on total
        const tGstDed = t.isGSTInvoice && t.gstDeduct20 ? Math.round(tGstFull*0.20) : 0; // Step 5: 20% of GST
        const tNet    = tTotal - tTax - tGstDed;                                         // Step 6: net receivable
        return `<tr>
          <td class="nowrap">${i+1}</td><td class="nowrap">${t.date}</td><td class="nv nowrap">${t.vehicle}</td>
          <td style="font-family:monospace;font-size:9.5px">${t.builty||'—'}</td>
          <td style="font-family:monospace;font-size:9.5px">${t.bl||'—'}</td>
          <td>${t.product}</td>
          <td style="font-size:10px;color:#64748B">${t.route}</td>
          <td class="r">${t.weight||'—'}</td>
          ${totalWSC>0?`<td class="r" style="color:#B45309;font-size:10px">${tWsc>0?pkr(tWsc):'—'}</td>`:''}
          ${totalCH>0?`<td class="r" style="color:#1D4ED8;font-size:10px">${tCH>0?pkr(tCH):'—'}</td>`:''}
          <td class="r nv">${pkr(t.cFreight)}</td>
          ${isGST?`<td class="r" style="color:#1B2A4A">${t.isGSTInvoice?pkr(tSub):'—'}</td>
            <td class="r" style="color:#166534">${t.isGSTInvoice?pkr(tGstFull):'—'}</td>
            <td class="r" style="color:#1D4ED8">${t.isGSTInvoice?pkr(tTotal):'—'}</td>
            <td class="r" style="color:#DC2626">${t.isGSTInvoice?'('+pkr(tTax)+')'+(whtPct.includes('/')?` ${tRate}%`:''):'—'}</td>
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
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px"><span style="color:#DC2626">− Withholding Tax (${whtPct})</span><span style="font-weight:700;color:#DC2626">(${pkr(incomeTx)})</span></div>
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

  const printVoucher = () => {
    const vn=chosen('vendor'); if(!vn) return;
    const amount=pkr(vBal.find(l=>l.party.id===vn.id).closing);
    const body=`${buildLH('PAYMENT VOUCHER',[{l:'Amount',v:amount},{l:'Date',v:fmtDate(today())}])}
    <div class="vch">
    ${[['Paid To:',esc(vn.name)],['Bank Name:',esc(vn.bank||'—')],['Account Type:','Current Account'],['Payment Method:','Online Bank Transfer'],['From Account:','Faysal Bank · FAF-Fays#5130 (Faiz Ahmad Fayyaz)'],['Reference:',ended?`Balance up to ${fmtDate(to)}`:'As per agreement']].map(([l,v])=>`<div class="vch-row"><div class="vch-l">${l}</div><div class="vch-v">${v}</div></div>`).join('')}
    <div class="vch-row" style="background:#1B2A4A;padding:10px;border-radius:6px;margin-top:8px"><div class="vch-l" style="color:#94A3B8">AMOUNT PAID:</div><div class="vch-v" style="color:#F59E0B;font-family:'Sora',sans-serif;font-size:16px;font-weight:800">${amount}</div></div>
    </div>
    <div class="sig-row"><div class="sig"><div class="sig-line">Prepared By</div></div><div class="sig"><div class="sig-line">Authorised By — Management</div></div><div class="sig"><div class="sig-line">Received By (Vendor)</div></div></div>`;
    printHTML(body,'Payment Voucher');toast('Payment voucher opened!');
  };

  const months = [...new Set([...trips,...(expenses||[])].map(x=>x.date?.slice(0,7)).filter(Boolean))].sort().reverse();
  const monthPick = style => <select className="fsel" aria-label="Month" style={{marginBottom:0,...style}} value={rMo} onChange={e=>pickPeriod(e.target.value)}>
    <option value="">{rMo||when==='All time'?'All months':when}</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
  </select>;
  const partyPick = (kind,style,none) => <select className="fsel" aria-label={kind==='client'?'Client':'Vendor'} style={{marginBottom:0,...style}} value={picked[kind]} onChange={e=>pickParty(kind,e.target.value)}>
    <option value="">{none}</option>{(kind==='client'?clients:vendors).map(p=><option key={p.id} value={p.name}>{p.name}{p.isGSTClient?' (GST)':''}</option>)}
  </select>;
  // Ledger, invoice and voucher cards repeat the party and month boxes of the filter, so both can be set right there.
  const forOne = kind => <div style={{display:'grid',gap:6}}>{partyPick(kind,{width:'100%'},`Choose ${kind}…`)}{monthPick({width:'100%'})}</div>;

  // Report card definitions
  const REPORT_SECTIONS = [
    {
      title:'Financial Reports', icon:'💰', color:'#1B2A4A',
      reports:[
        {em:'📈',t:'P&L Statement',d:'Full profit & loss with cost breakdown, GST & pass-through',accent:'#C77700',
          action:printPnL,excel:excelFile(['pnl'],'Profit_and_Loss')},
        {em:'👥',t:'Parties Balance',d:'Opening, billed, received and closing balance of clients',accent:'#1D4ED8',...balanceReport('client')},
        {em:'🏠',t:'Brokers Payable',d:'Opening, payable, paid and closing balance of vendors',accent:'#1D4ED8',...balanceReport('vendor')},
        {em:'⏰',t:'Receivables Aging',d:'Overdue analysis by credit days — identify late payers',accent:'#B45309',...agingReport()},
      ]
    },
    {
      title:'Invoices & Ledgers', icon:'📒', color:'#166534',
      reports:[
        {em:'🧾',t:'Client Invoice',d:'GST or standard invoice on PGT letterhead with full breakdown',accent:'#166534',
          uses:['province','client'],action:printInvoice,extra:forOne('client')},
        {em:'📒',t:'Client Ledger',d:'One client’s trips and payments with running balance',accent:'#1B2A4A',extra:forOne('client'),...partyLedger('client')},
        {em:'📋',t:'Vendor Ledger',d:'One vendor’s trips and payments with running balance',accent:'#1D4ED8',extra:forOne('vendor'),...partyLedger('vendor')},
        {em:'💳',t:'Vendor Payment Advice',d:'Net payable slip: Freight + Halting + Weigh Station − Munshiyana',accent:'#B45309',
          uses:['province','vendor'],action:printVendorPaymentSlip,extra:forOne('vendor')},
      ]
    },
    {
      title:'Operations Reports', icon:'🚛', color:'#B45309',
      reports:[
        {em:'📦',t:'Monthly Log Book',d:'Complete trip register with GST, halting & all charges',accent:'#166534',
          action:printLogBook,excel:()=>toast('📥 Excel downloaded: '+downloadTripsExcel(fTrips,scopeOf()))},
        {em:'🗺',t:'Route Profitability',d:'Best & worst routes by revenue, cost & margin %',accent:'#1D4ED8',...tripReport('ROUTE PROFITABILITY ANALYSIS','Routes',()=>{
          const by={};
          bTrips.forEach(t=>{const k=(t.province?`[${t.province}] `:'')+t.route,r=by[k]??={k,trips:0,rev:0,cost:0,prof:0};r.trips++;r.rev+=t.cFreight||0;r.cost+=t.vFreight||0;r.prof+=t.profit||0;});
          const list=Object.values(by).sort((a,b)=>b.prof-a.prof);
          return {
            kpis:[{l:'Routes',v:list.length},{l:'Best Route Profit',v:pkr(list[0]?.prof||0)}],
            cols:[['Route','b'],['Trips','n'],['Revenue','m'],['Vendor Freight','m'],['Trip Profit','g'],['Margin %','p']],
            rows:list.map(r=>[r.k,r.trips,r.rev,r.cost,r.prof,marginOf(r.prof,r.rev)]),
            total:['TOTAL',bTrips.length,totRev,sumOf(list,'cost'),totProf,marginOf(totProf,totRev)],
          };
        })},
        {em:'📊',t:'Client Wise Revenue',d:'Revenue, trips & balance per client ranked',accent:'#1D4ED8',...tripReport('CLIENT-WISE REVENUE ANALYSIS','Client_Revenue',()=>{
          const by={};
          bTrips.forEach(t=>{const r=by[t.client]??={k:t.client,trips:0,rev:0,prof:0};r.trips++;r.rev+=t.cFreight||0;r.prof+=t.profit||0;});
          const list=Object.values(by).sort((a,b)=>b.rev-a.rev), owed=new Map(cBal.map(l=>[l.party.name,l.closing])), bal=list.map(r=>owed.get(r.k)||0);
          return {
            kpis:[{l:'Clients',v:list.length},{l:'Total Revenue',v:pkr(totRev)}],
            cols:[['Client','b'],['Trips','n'],['Revenue','m'],['Trip Profit','g'],['Margin %','p'],[`Client Balance${ended?`, ${fmtDate(to)}`:''}`,'d']],
            rows:list.map((r,i)=>[r.k,r.trips,r.rev,r.prof,marginOf(r.prof,r.rev),bal[i]]),
            total:['TOTAL',bTrips.length,totRev,totProf,marginOf(totProf,totRev),bal.reduce((a,b)=>a+b,0)],
          };
        })},
        {em:'🗺',t:'Province-wise Report',d:'Revenue, profit & trips breakdown by Punjab / Karachi / Sindh etc.',accent:'#0B7F63',...tripReport('PROVINCE-WISE REVENUE & PROFIT REPORT','Provinces',()=>{
          const by={}, COLORS={Punjab:'#1D4ED8',Karachi:'#DC2626',Sindh:'#C77700',KPK:'#166534',Balochistan:'#1D4ED8',AJK:'#64748B'};
          bTrips.forEach(t=>{const k=t.province||'Punjab',r=by[k]??={k,trips:0,rev:0,cost:0,halt:0,wsc:0,prof:0};r.trips++;r.rev+=t.cFreight||0;r.cost+=t.vFreight||0;r.halt+=t.clientHalting||0;r.wsc+=t.weightStationCharges||0;r.prof+=t.profit||0;});
          const list=Object.values(by).sort((a,b)=>b.rev-a.rev);
          return {
            kpis:[{l:'Total Trips',v:bTrips.length},{l:'Total Revenue',v:pkr(totRev)},{l:'Trip Profit',v:pkr(totProf)}],
            top:list.length?tilesHTML(list.map(r=>[r.trips,`${r.k} trips · ${pkr(r.rev)}`,COLORS[r.k]||'#64748B'])):'',
            cols:[['Province','b'],['Trips','n'],['Share %','p'],['Total Revenue','m'],['Vendor Freight','m'],['Halting (Client)','m'],['Weigh Station','m'],['Trip Profit','g'],['Margin %','p']],
            rows:list.map(r=>[r.k,r.trips,marginOf(r.trips,bTrips.length),r.rev,r.cost,r.halt,r.wsc,r.prof,marginOf(r.prof,r.rev)]),
            total:['TOTAL',bTrips.length,100,totRev,...['cost','halt','wsc'].map(k=>sumOf(list,k)),totProf,marginOf(totProf,totRev)],
          };
        })},
        {em:'🧭',t:'Province × Route Matrix',d:'Margin by province and route — where to push more loads',accent:'#0B7F63',...tripReport('PROVINCE × ROUTE PROFITABILITY MATRIX','Province_Routes',()=>{
          const rows=buildProvinceRouteMatrix(bTrips), prov=buildProvinceSummary(bTrips);
          return {
            kpis:[{l:'Routes',v:rows.length},{l:'Provinces',v:prov.length},{l:'Trip Profit',v:pkr(totProf)}],
            top:`<div class="sec-h">Province Summary</div>${tableHTML({cols:[['Province','b'],['Trips','n'],['Revenue','m'],['Profit','g'],['Margin %','p']],rows:prov.map(p=>[p.province,p.trips,p.rev,p.prof,p.margin])})}<div class="sec-h">Route Detail</div>`,
            cols:[['Province','t'],['Route','b'],['Trips','n'],['Revenue','m'],['Cost','m'],['Profit','g'],['Margin %','p']],
            rows:rows.map(r=>[r.province,r.route,r.trips,r.rev,r.cost,r.prof,r.margin]),
            total:['TOTAL','',bTrips.length,totRev,sumOf(rows,'cost'),totProf,marginOf(totProf,totRev)],
          };
        })},
        {em:'🏅',t:'Vehicle Scorecard',d:'Trips, revenue, profit & margin per hired vehicle',accent:'#B45309',...tripReport('VEHICLE SCORECARD','Vehicle_Scorecard',()=>{
          const rows=buildVehicleScorecard(bTrips);
          return {
            kpis:[{l:'Vehicles',v:rows.length},{l:'Top Profit',v:pkr(rows[0]?.prof||0)}],
            cols:[['Vehicle','b'],['Type','t'],['Trips','n'],['Revenue','m'],['Profit','g'],['Avg/Trip','m'],['Margin %','p']],
            rows:rows.map(r=>[r.reg,r.type,r.trips,r.rev,r.prof,r.avgProfit,r.margin]),
          };
        })},
        {em:'👷',t:'Driver Scorecard',d:'Trips, revenue & profit by assigned driver',accent:'#1D4ED8',...tripReport('DRIVER SCORECARD','Driver_Scorecard',()=>{
          const rows=buildDriverScorecard(staff||[],bTrips).filter(r=>r.trips||!narrowed);
          return {
            kpis:[{l:'Drivers',v:rows.length},{l:'Top Profit',v:pkr(rows[0]?.prof||0)}],
            cols:[['Driver','b'],['Role','t'],['Trips','n'],['Revenue','m'],['Profit','g'],['Avg/Trip','m'],['Margin %','p']],
            rows:rows.map(r=>[r.name,r.pos,r.trips,r.rev,r.prof,r.avgProfit,r.margin]),
          };
        })},
        {em:'⚠',t:'Low-Margin Trips',d:`Active trips under ${MARGIN_WARN_PCT}% margin — review before invoicing`,accent:'#DC2626',...tripReport('LOW-MARGIN TRIP EARLY WARNING','Low_Margin_Trips',()=>{
          const rows=lowMarginActiveTrips(fTrips);
          return {
            kpis:[{l:'At Risk',v:rows.length},{l:'Threshold',v:`Under ${MARGIN_WARN_PCT}%`}],
            cols:[['Date','t'],['Vehicle','b'],['Client','t'],['Route','s'],['Status','t'],['Revenue','m'],['Profit','g'],['Margin %','p']],
            rows:rows.map(t=>[t.date,t.vehicle,t.client,t.route,t.status,t.cFreight,t.profit,tripMarginPct(t)]),
          };
        })},
      ]
    },
    {
      title:'HR & Admin', icon:'👤', color:'#0B7F63',
      reports:[
        {em:'👤',t:'Staff & Payroll',d:'Salaries paid, salary slips, advances & staff list',accent:'#0B7F63',
          uses:[],action:printStaff,excel:excelFile(['staff'],'Staff_Payroll',[])},
        {em:'📦',t:'Asset Register',d:'Things PGT owns: who has them, cost, repairs & status',accent:'#1E40AF',
          now:true,action:()=>{printAssetList(assets);toast('Asset register opened!');},excel:()=>toast('📥 Excel downloaded: '+saveAssetExcel(assets))},
        {em:'💰',t:'Cash Register',d:'Office expenses — cash in/out with running balance',accent:'#166534',
          uses:[],action:printExpenses,excel:excelFile(['cash'],'Cash_Register',[])},
        {em:'🧾',t:'Payment Voucher',d:'Vendor payment receipt for records',accent:'#1B2A4A',
          uses:['vendor'],action:printVoucher,extra:forOne('vendor')},
      ]
    },
  ];

  // With a client, vendor or province chosen, the workbook holds only the sheets that can follow it.
  const fullSheets = narrowed?['log',...(selClient?['clients','clientLedger']:[]),...(selVendor?['vendors','vendorLedger']:[]),'pnl']:null;

  const insightProv = buildProvinceSummary(bTrips).slice(0, 4);
  const insightVeh = buildVehicleScorecard(bTrips).slice(0, 3);
  const insightLow = lowMarginActiveTrips(fTrips);
  const insightHeat = buildClientCreditHeat(clients.filter(c=>!selClient||c.name===selClient), trips).filter(r => r.band === 'critical' || r.band === 'late').slice(0, 3);

  return (
    <div>
      {/* ── HERO HEADER ── */}
      <div style={{background:HERO,borderRadius:20,padding:'22px 26px',marginBottom:16,display:'flex',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:16,boxShadow:'0 4px 24px #1B2A4A33'}}>
        <div>
          <div style={{fontFamily:"'Sora',sans-serif",fontWeight:800,color:'#fff',fontSize:20,marginBottom:5,display:'flex',alignItems:'center',gap:10}}>
            <span style={{background:'#FFB020',color:'#1B1300',borderRadius:11,padding:'5px 9px',fontSize:16}}>📊</span>
            Reports and documents
          </div>
          <div style={{fontSize:13,color:'#94A3B8'}}>{CO.name} · NTN: {CO.ntn}</div>
          <div style={{fontSize:13,color:'#64748B',marginTop:2}}>{CO.address} · {CO.phone}</div>
        </div>
        <div className="rep-dl" style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:8}}>
          <button className="btn" onClick={excelFile(fullSheets,'International_ERP')} disabled={loaded!=='yes'}
            style={{background:'#FFB020',color:'#1B1300',border:'none',padding:'12px 20px',borderRadius:12,fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:8,whiteSpace:'nowrap'}}>
            <span style={{fontSize:20}}>📥</span>Download Full Excel
          </button>
          <div style={{fontSize:13,color:'#94A3B8',textAlign:'right',maxWidth:280}}>{fullSheets?.length||10} sheets for: {scopeOf()}</div>
        </div>
      </div>

      {/* ── FILTER BAR ── */}
      <div className="rep-filter" style={{background:"#fff",border:"1px solid var(--bd)",borderRadius:16,padding:"14px 16px",marginBottom:16}}>
        <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"baseline",marginBottom:10}}>
          <div style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:700,color:"var(--nv)"}}>Filter</div>
          <div style={{fontSize:13,color:"var(--mu)"}}>Every report and Excel file below follows it.</div>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
          {monthPick({flex:"1 1 140px"})}
          <select className="fsel" aria-label="Year" style={{marginBottom:0,flex:"1 1 105px"}} value={rYr} onChange={e=>pickPeriod('',e.target.value)}>
            <option value="">All years</option>{[...new Set(months.map(m=>m.slice(0,4)))].map(y=><option key={y} value={y}>{y}</option>)}
          </select>
          <span style={{display:"flex",flex:"2 1 270px",gap:6,alignItems:"center"}}>
            <input type="date" aria-label="From date" className="fsel" style={{marginBottom:0,flex:"1 1 0",minWidth:0}} value={rFrom} onChange={e=>pickPeriod('','',e.target.value,rTo)}/>
            <span style={{fontSize:13,color:"var(--mu)"}}>to</span>
            <input type="date" aria-label="To date" className="fsel" style={{marginBottom:0,flex:"1 1 0",minWidth:0}} value={rTo} onChange={e=>pickPeriod('','',rFrom,e.target.value)}/>
          </span>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center",marginTop:8}}>
          <select className="fsel" aria-label="Province" style={{marginBottom:0,flex:"1 1 130px"}} value={rProv} onChange={e=>setRProv(e.target.value)}>
            <option value="">All provinces</option>{["Punjab","Karachi","Sindh","KPK","Balochistan","AJK","Other"].map(p=><option key={p} value={p}>{p}</option>)}
          </select>
          {partyPick('client',{flex:"1 1 170px"},'All clients')}
          {partyPick('vendor',{flex:"1 1 170px"},'All vendors')}
        </div>
        {hasFilter&&<div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center",marginTop:10}}>
          <div style={{background:"#0D1A33",borderRadius:20,padding:"6px 14px",fontSize:13,fontWeight:600,color:"#fff"}}>Showing: {scopeOf()} · {fTrips.length} trip{fTrips.length===1?'':'s'}</div>
          <button onClick={()=>{pickPeriod();setRProv('');pickParty('','');}}
            style={{padding:"6px 14px",borderRadius:20,border:"1.5px solid var(--rd)",background:"#FEF2F2",color:"var(--rd)",fontSize:13,cursor:"pointer",fontWeight:700}}>✕ Clear filter</button>
        </div>}
      </div>
      {loaded!=='yes'&&<div role="status" style={{background:loaded?"#FEF2F2":"#FFFBEB",border:`1px solid ${loaded?"#FECACA":"#FDE68A"}`,borderRadius:12,padding:"10px 14px",marginBottom:16,fontSize:13,color:loaded?"#DC2626":"#92400E",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        {loaded?'Could not load all trips, so reports are paused. Please check the internet.':'Loading all trips. Reports open in a moment.'}
        {loaded&&<button className="btn b-o b-sm" onClick={()=>setAttempt(n=>n+1)}>Try again</button>}
      </div>}

      {/* ── KPI BAR ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:24}} className="resp-kpi5">
        {[
          {l:hasFilter?'Revenue':'Total Revenue',v:pkr(totRev),c:'#C77700',ic:'💰',bg:'linear-gradient(135deg,#FFFBEB,#FEF3C7)'},
          {l:'Company Profit'+(!canSeeCosts?' (finance roles only)':narrowed?' (whole company only)':''),v:tripOnly?'—':pkr(coProfit.net),c:'#1D4ED8',ic:'🏦'},
          {l:'Trip Profit',v:pkr(totProf),c:'#166534',ic:'📈',bg:'linear-gradient(135deg,#F0FDF4,#DCFCE7)'},
          {l:(coProfit.loans?'Salaries, Office, Installments':'Salaries and Office')+(!canSeeCosts?' (finance roles only)':narrowed?' (whole company only)':''),v:tripOnly?'—':pkr(coProfit.costs),c:'#991B1B',ic:'👥'},
          {l:'Expected Profit',v:pkr(expProf),c:'#B45309',ic:'⏱'},
          {l:ended?`Receivable, ${fmtDate(to)}`:'Receivable',v:selVendor?'—':pkr(totRecv),c:'#1B2A4A',ic:'👥',bg:'linear-gradient(135deg,#EFF6FF,#DBEAFE)'},
          {l:ended?`Payable, ${fmtDate(to)}`:'Payable',v:selClient?'—':pkr(totPay),c:'#DC2626',ic:'🏠',bg:'linear-gradient(135deg,#FEF2F2,#FECACA)'},
          {l:'Live Trips',v:live,c:'#B45309',ic:'🚛',bg:'linear-gradient(135deg,#FFFBEB,#FED7AA)'},
        ].map((k,i)=>(
          <div key={i} className="stat">
            <div className="stat-i" style={{color:k.c,background:k.c+"17"}}>{k.ic}</div>
            <div>
              <div style={{fontFamily:"'Sora',sans-serif",fontWeight:700,fontSize:20,letterSpacing:"-.4px",color:"var(--nv)",lineHeight:1.15}}>{k.v}</div>
              <div className="stat-l">{k.l}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── LIVE OPS INSIGHTS ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginBottom:22}} className="resp-3col">
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:18,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:700,color:'var(--nv)'}}>⚠ Margin Risk</div>
            <span style={{fontSize:13,fontWeight:800,color:insightLow.length?'#DC2626':'#166534'}}>{insightLow.length} trips</span>
          </div>
          <div style={{padding:12}}>
            {!insightLow.length && <div style={{fontSize:13,color:'#166534'}}>No active trips under {MARGIN_WARN_PCT}% margin.</div>}
            {insightLow.slice(0,4).map(t=>(
              <div key={t.id} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{t.vehicle}</strong> · {(t.client||'').split(',')[0]}</span>
                <span style={{color:'#DC2626',fontWeight:800}}>{tripMarginPct(t).toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:18,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:700,color:'var(--nv)'}}>🗺 Top Provinces</div>
          </div>
          <div style={{padding:12}}>
            {!insightProv.length && <div style={{fontSize:13,color:'var(--mu)'}}>No trip data in period.</div>}
            {insightProv.map(p=>(
              <div key={p.province} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{p.province}</strong> · {p.trips} trips</span>
                <span style={{color:'#166534',fontWeight:800}}>{p.margin.toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{background:'#fff',border:'1px solid var(--bd)',borderRadius:18,overflow:'hidden'}}>
          <div style={{padding:'10px 14px',borderBottom:'1px solid var(--bd)',display:'flex',justifyContent:'space-between'}}>
            <div style={{fontFamily:"'Sora',sans-serif",fontSize:13,fontWeight:700,color:'var(--nv)'}}>🔥 Credit Pressure</div>
            <span style={{fontSize:13,color:'#B45309',fontWeight:700}}>late / critical today</span>
          </div>
          <div style={{padding:12}}>
            {!insightHeat.length && <div style={{fontSize:13,color:'#166534'}}>No late / critical receivables.</div>}
            {insightHeat.map(r=>(
              <div key={r.id} style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13,padding:'5px 0',borderBottom:'1px solid #F1F5F9'}}>
                <span><strong>{r.name.split(',')[0]}</strong> · {r.band}</span>
                <span style={{color:'#DC2626',fontWeight:800}}>{pkr(r.balance)}</span>
              </div>
            ))}
            {!!insightVeh.length && (
              <div style={{marginTop:10,paddingTop:8,borderTop:'1px dashed var(--bd)'}}>
                <div style={{fontSize:13,fontWeight:700,color:'var(--mu)',marginBottom:4}}>Top vehicles by profit</div>
                {insightVeh.map(v=>(
                  <div key={v.reg} style={{display:'flex',justifyContent:'space-between',fontSize:13,padding:'3px 0'}}>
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
            <div style={{color:'var(--nv)',fontFamily:"'Sora',sans-serif",fontWeight:700,fontSize:16,display:'flex',alignItems:'center',gap:8}}>
              <span style={{fontSize:16,color:sec.color}}>{sec.icon}</span>{sec.title}
            </div>
            <div style={{fontSize:13,color:'#94A3B8',marginLeft:10}}>{sec.reports.length} report{sec.reports.length!==1?'s':''}</div>
          </div>
          {/* Cards Grid */}
          <div style={{display:'grid',gridTemplateColumns:`repeat(${Math.min(sec.reports.length,4)},1fr)`,gap:12}} className="resp-report-grid">
            {sec.reports.map((r,i)=>(
              <div key={i} style={{background:'#fff',borderRadius:18,border:'1px solid var(--bd)',overflow:'hidden',transition:'box-shadow .15s'}}
                onMouseEnter={e=>e.currentTarget.style.boxShadow='0 4px 16px #1B2A4A18'}
                onMouseLeave={e=>e.currentTarget.style.boxShadow=''}>
                <div style={{padding:'14px 16px'}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}>
                    <div style={{width:38,height:38,borderRadius:12,color:r.accent||sec.color,background:(r.accent||sec.color)+'17',display:'flex',alignItems:'center',justifyContent:'center',fontSize:20,flexShrink:0}}>
                      {r.em}
                    </div>
                    <div>
                      <div style={{fontWeight:700,fontSize:13,color:'var(--nv)',lineHeight:1.2}}>{r.t}</div>
                      <div style={{fontSize:13,color:'var(--mu)',marginTop:2,lineHeight:1.3}}>{r.d}</div>
                    </div>
                  </div>
                  {r.extra&&<div style={{marginBottom:10}}>{r.extra}</div>}
                  {hasFilter&&<div className="rep-scope" style={{fontSize:13,fontWeight:600,color:'#B45309',marginBottom:8,lineHeight:1.35}}>{r.now?'Position today':`For: ${scopeOf(r.uses)}`}</div>}
                  <div style={{display:'flex',gap:6}}>
                    <button className="btn b-p b-xs" style={{flex:1,justifyContent:'center'}} disabled={loaded!=='yes'} onClick={r.action}>
                      🖨 Print PDF
                    </button>
                    {r.excel&&<button className="btn b-o b-xs" style={{flex:1,justifyContent:'center'}} disabled={loaded!=='yes'} onClick={r.excel}>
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

// What a Limited Entry user may do: which Cash Flow heads, which trip provinces (and whether they may edit them), and the Vendors page.
const LimitsPicker = ({value,onChange}) => {
  const l = cleanLimits(value) || {};
  const heads = l.expenses?.heads || [];
  const provs = l.trips?.provinces || [];
  const edit = !!l.trips?.edit, vend = !!l.vendors, receipts = !!l.receipts, funded=!!l.adminFunds, repairs=!!l.repairs, vendorFunds=!!l.vendorFunds;
  const put = (h,p,e=edit,v=vend,r=receipts,a=funded,rep=repairs,vf=vendorFunds) => onChange(cleanLimits({expenses:{heads:h},trips:{provinces:p,edit:e},vendors:v,receipts:r,adminFunds:a,repairs:rep,vendorFunds:vf}));
  const flip = (arr,x) => arr.includes(x) ? arr.filter(y=>y!==x) : [...arr,x];
  const box = (checked,label,on,key) => (
    <label key={key||label} style={{display:"flex",alignItems:"center",gap:7,fontSize:13,cursor:"pointer",padding:"3px 0"}}>
      <input type="checkbox" checked={checked} onChange={on}/>{label}
    </label>);
  return (
    <div style={{border:"1px solid var(--bd)",borderRadius:8,padding:"10px 12px",marginTop:12}}>
      <div style={{fontWeight:700,fontSize:13,color:"var(--nv)",marginBottom:6}}>Cash Flow: heads this user adds and sees</div>
      {LIMITED_HEAD_GROUPS.map(g=>{
        const all = g.heads.every(h=>heads.includes(h));
        return (
          <div key={g.label} style={{marginBottom:8}}>
            {box(all, <strong>{g.label} (all)</strong>, ()=>put(all?heads.filter(h=>!g.heads.includes(h)):[...new Set([...heads,...g.heads])],provs), g.label)}
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(170px,1fr))",paddingLeft:18}}>
              {g.heads.map(h=>box(heads.includes(h),h,()=>put(flip(heads,h),provs)))}
            </div>
          </div>);
      })}
      <div style={{fontWeight:700,fontSize:13,color:"var(--nv)",margin:"10px 0 4px"}}>Administrative Funds (funded expenses only)</div>
      {box(funded,"Record and manage approved funds, cash out and statements for these heads only. Replaces legacy Cash Flow, receipts, trips and vendors.",()=>put(heads,[],false,false,false,!funded,repairs),"admin-funds")}
      {funded&&box(repairs,"Also allow Office Maintenance & Repairs (ordinary office repairs, not assets/fleet)",()=>put(heads,[],false,false,false,true,!repairs),"admin-repairs")}
      {funded?<div style={{fontSize:12,color:"var(--mu)",padding:"6px 0"}}>Administrative Funds is exclusive; other financial permissions are disabled.</div>:<>
      <div style={{fontWeight:700,fontSize:13,color:"var(--nv)",margin:"6px 0"}}>Trips: provinces this user adds and sees</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(120px,1fr))"}}>
        {TRIP_PROVINCES.map(p=>box(provs.includes(p),p,()=>put(heads,flip(provs,p))))}
      </div>
      {provs.length>0&&box(edit,"Can also edit these trips and change their status (never delete)",()=>put(heads,provs,!edit),"trip-edit")}
      <div style={{fontWeight:700,fontSize:13,color:"var(--nv)",margin:"10px 0 4px"}}>Vendors (Payable)</div>
      {box(vend,"Sees vendors and what PGT owes them, and adds new vendors (no general payment access)",()=>put(heads,provs,edit,!vend),"vendors")}
      {vend&&provs.length>0&&box(vendorFunds,"Trip vendor funds: receive allocated funds and submit trip-linked vendor payments for Accounts approval",()=>put(heads,provs,edit,vend,receipts,false,repairs,!vendorFunds),"vendor-funds")}
      <div style={{fontWeight:700,fontSize:13,color:"var(--nv)",margin:"10px 0 4px"}}>Receive Payments (client receipts only)</div>
      {box(receipts,"Can record money received from clients and see own receipts (no client balances, vendor payments, edits or deletes)",()=>put(heads,provs,edit,vend,!receipts),"receipts")}
      </>}
      <div style={{fontSize:12,color:"var(--mu)",marginTop:6}}>{limitsSummary(cleanLimits(value))}</div>
    </div>);
};

const SettingsPage = ({company,setCompany,users,setUsers,currentUser,toast,trips=[],clients=[],vendors=[],assets=[],staff=[],expenses=[],payroll=[]}) => {
  const [tab,st]=useState("company");
  const [f,sf]=useState(company);
  const [showForm,sF]=useState(false);
  const [editU,sEU]=useState(null);
  const [del,sd]=useState(null);
  const ROLES=["Super Admin","Manager Finance","Accounts Manager","Operations","Data Entry","Report Viewer",LIMITED];
  const BRANCHES=["SWL","KHI","LHR"];
  const isAdmin=currentUser?.role==="Super Admin";

  const roleColors={"Super Admin":{bg:"#FEF2F2",c:"#991B1B",dot:"#DC2626"},"Accounts Manager":{bg:"#EFF6FF",c:"#1D4ED8",dot:"#1E40AF"},"Operations":{bg:"#FFFBEB",c:"#B45309",dot:"#FFB020"},"Data Entry":{bg:"#F0FDF4",c:"#166534",dot:"#16A34A"},"Report Viewer":{bg:"#EFF6FF",c:"#1D4ED8",dot:"#1D4ED8"},[LIMITED]:{bg:"#F5F3FF",c:"#6D28D9",dot:"#7C3AED"}};

  const UserForm=({init,onClose,onSave})=>{
    const isE=!!init?.id;
    const[uf,suf]=useState(init||{name:"",email:"",phone:"",role:"Operations",branch:"SWL",active:true,password:""});
    const initials=uf.name.trim().split(" ").map(w=>w[0]||"").join("").toUpperCase().slice(0,2)||"??";
    return(
      <div className="mov"><div className="mod mod-sm">
        <div className="mh"><span className="mt">{isE?"✏ Edit User":"👤 Add New User"}</span><MX onClick={onClose}/></div>
        <div className="mb">
          {/* Avatar preview */}
          <div style={{display:"flex",alignItems:"center",gap:13,padding:"11px 14px",background:"linear-gradient(135deg,#1B2A4A,#243558)",borderRadius:10,marginBottom:14}}>
            <div style={{width:44,height:44,borderRadius:"50%",background:"linear-gradient(135deg,#C77700,#b45309)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,fontWeight:800,color:"#fff",flexShrink:0}}>{initials}</div>
            <div>
              <div style={{fontWeight:700,fontSize:14,color:"#fff"}}>{uf.name||"New User"}</div>
              <div style={{fontSize:13,color:"#FFFFFF88",marginTop:1}}>{uf.role} · {uf.branch}</div>
            </div>
            <div style={{marginLeft:"auto"}}>
              <span style={{background:roleColors[uf.role]?.bg||"#F1F5F9",color:roleColors[uf.role]?.c||"#64748B",padding:"3px 10px",borderRadius:20,fontSize:13,fontWeight:700}}>{uf.role}</span>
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
          <div style={{background:"#F8FAFC",border:"1px solid var(--bd)",borderRadius:8,padding:"9px 12px",fontSize:13,color:"var(--mu)"}}>
            <strong style={{color:"var(--nv)"}}>Permissions for {uf.role}: </strong>
            {{"Super Admin":"Full access to all modules, users, and settings.","Accounts Manager":"Finance, ledgers, payroll, and the audit trail.","Operations":"Trips, field desk, and assets.","Data Entry":"Can add trips, expenses and assets. Cannot edit or delete.","Report Viewer":"Read-only access to reports.",[LIMITED]:"Sees only what is ticked below. Adds only, unless trip editing is ticked. No dashboard, no other page, never deletes or pays."}[uf.role]}
          </div>
          {uf.role===LIMITED&&<LimitsPicker value={uf.limits} onChange={l=>suf(p=>({...p,limits:l}))}/>}
        </div>
        <div className="mft">
          <button className="btn b-o" onClick={onClose}>Cancel</button>
          <button className="btn b-p" onClick={()=>{
            if(!uf.name.trim()||!uf.email.trim()){tell("Name and email required");return;}
            if(!isE&&!uf.password.trim()){tell("Password required for new users");return;}
            if(uf.role===LIMITED&&!cleanLimits(uf.limits)){tell("Tick at least one Cash Flow head, one trip province, Vendors or Receive Payments");return;}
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
        {["Super Admin","Manager Finance","Accounts Manager"].includes(currentUser?.role)&&<button className={"tab"+(tab==="check"?" on":"")} onClick={()=>st("check")}>✅ Data check</button>}
        {["Super Admin","Manager Finance","Accounts Manager"].includes(currentUser?.role)&&<button className={"tab"+(tab==="audit"?" on":"")} onClick={()=>st("audit")}>Audit</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="agent"?" on":"")} onClick={()=>st("agent")}>Ask PGT</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="backup"?" on":"")} onClick={()=>st("backup")}>💾 Backup</button>}
        {currentUser?.role==="Super Admin"&&<button className={"tab"+(tab==="maintenance"?" on":"")} onClick={()=>st("maintenance")}>Maintenance</button>}
      </div>

      {tab==="check"&&<DataHealth toast={toast} role={currentUser?.role}/>}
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
              <div className="fgp"><label className="flab">NTN Number</label><input className="fc" value={f.ntn} onChange={e=>sf(p=>({...p,ntn:e.target.value}))}/><span style={{fontSize:13,color:"var(--am)"}}>⚠ Appears on all PDFs</span></div>
              <div className="fgp"><label className="flab">Email</label><input className="fc" type="email" value={f.email} onChange={e=>sf(p=>({...p,email:e.target.value}))}/></div>
              <div className="fgp" style={{gridColumn:"1/-1"}}><label className="flab">Office Address</label><input className="fc" value={f.address} onChange={e=>sf(p=>({...p,address:e.target.value}))}/></div>
            </div>
            <hr className="dv"/>
            <div style={{fontFamily:"'Sora',sans-serif",fontWeight:700,color:"var(--nv)",marginBottom:11,fontSize:13}}>🏦 Bank Accounts</div>
            {/* PGT Primary Bank Account */}
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 15px",background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",borderRadius:9,marginBottom:8,border:"1.5px solid #BFDBFE"}}>
              <div style={{width:38,height:38,background:"linear-gradient(135deg,#1D4ED8,#1D4ED8)",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:16,flexShrink:0}}>🏦</div>
              <div style={{flex:1}}>
                <div style={{fontWeight:800,fontSize:13,color:"#1D4ED8"}}>Allied Bank Limited (ABL)</div>
                <div style={{fontSize:13,color:"#1e40af",marginTop:2}}>Account Name: <strong>PGT International Pvt Ltd</strong></div>
                <div style={{fontSize:13,color:"#1e40af"}}>Account #: <strong style={{fontFamily:"monospace",fontSize:13}}>ABL #0016</strong></div>
              </div>
              <div style={{background:"#1D4ED8",color:"#fff",padding:"3px 10px",borderRadius:20,fontSize:13,fontWeight:700}}>PRIMARY</div>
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
            {isAdmin&&<button className="btn b-main" style={{marginLeft:"auto",alignSelf:"center"}} onClick={()=>{sEU(null);sF(true);}}>+ Add User</button>}
          </div>

          {!isAdmin&&(
            <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:9,padding:"10px 14px",marginBottom:14,fontSize:13,color:"#B45309",display:"flex",alignItems:"center",gap:8}}>
              ⚠ <strong>View only.</strong> Only Super Admins can add, edit, or remove users.
            </div>
          )}
          {isAdmin&&(
            <div style={{background:"#F0FDF4",border:"1px solid #BBF7D0",borderRadius:9,padding:"9px 14px",marginBottom:10,fontSize:13,color:"#166534",display:"flex",alignItems:"center",gap:10}}>
              ℹ Users listed here are loaded from the server. If a user cannot login, delete and re-create them.
              <button className="btn b-o b-xs" style={{marginLeft:"auto"}} onClick={async()=>{
                try{const r=await API.fetchAll();if(r.users){setUsers(r.users);toast("✅ User list refreshed from server");}}
                catch(e){toast("❌ Could not refresh: "+e.message);}
              }}>🔄 Refresh from Server</button>
            </div>
          )}

          <div className="card">
            <div className="ch" style={{background:HERO}}>
              <div><div className="ct sf" style={{color:"#fff",fontSize:13}}>👥 System Users & Access Control</div><div style={{fontSize:13,color:"#FFFFFF88"}}>{CO.name}</div></div>
              <div style={{fontSize:13,color:"#FFFFFF88"}}>{users.filter(u=>u.active).length} active · {users.filter(u=>!u.active).length} inactive</div>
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
                            <div style={{width:32,height:32,borderRadius:"50%",background:"linear-gradient(135deg,#1B2A4A,#243558)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:800,color:"#fff",flexShrink:0,border:isSelf?"2px solid #FFB020":undefined}}>{u.initials}</div>
                            <div>
                              <div style={{fontWeight:700,fontSize:13,color:"var(--nv)"}}>{u.name}{isSelf&&<span style={{fontSize:13,background:"#FFFBEB",color:"#B45309",padding:"1px 6px",borderRadius:10,marginLeft:6,fontWeight:700}}>You</span>}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{fontFamily:"monospace",fontSize:13,color:"var(--mu)"}}>{u.email}</td>
                        <td style={{fontFamily:"monospace",fontSize:13,color:"var(--mu)"}}>{u.phone||"—"}</td>
                        <td><span style={{background:rc.bg,color:rc.c,padding:"3px 9px",borderRadius:20,fontSize:13,fontWeight:700,display:"inline-flex",alignItems:"center",gap:4}}><span style={{width:5,height:5,borderRadius:"50%",background:rc.dot}}/>{u.role}</span>
                          {u.role===LIMITED&&<div style={{fontSize:12,color:"var(--mu)",marginTop:3}}>{limitsSummary(cleanLimits(u.limits))}</div>}</td>
                        <td><span style={{background:"var(--bg)",padding:"3px 8px",borderRadius:6,fontSize:13,fontWeight:700,color:"var(--nv)"}}>{u.branch}</span></td>
                        <td>
                          <span style={{fontSize:13,background:u.active?"#F0FDF4":"#F1F5F9",color:u.active?"var(--gn)":"var(--mu)",padding:"3px 9px",borderRadius:20,fontWeight:700}}>{u.active?"Active":"Inactive"}</span>
                        </td>
                        {isAdmin&&(
                          <td><div style={{display:"flex",gap:4}}>
                            <button className="btn b-o b-xs" onClick={()=>{sEU(u);sF(true);}}>✏ Edit</button>
                            <button className="btn b-o b-xs" onClick={()=>{
                              const updated={...u,active:!u.active};
                              API.updateUser(u.id,updated).then(()=>{
                                setUsers(p=>p.map(x=>x.id===u.id?updated:x));
                                toast((u.active?"🔒 Deactivated: ":"🔓 Activated: ")+u.name);
                              }).catch(e=>toast("❌ Failed: "+e.message));
                            }}>{u.active?"🔒 Disable":"🔓 Enable"}</button>
                            {!isSelf&&<button className="btn b-r b-xs" onClick={()=>sd(u.id)} title="Delete" aria-label="Delete">🗑</button>}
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
                  {role:"Operations",color:"#B45309",bg:"#FFFBEB",perms:["Trips (full)","Assets","View dashboard","View reports","No finance"]},
                  {role:"Data Entry",color:"#166534",bg:"#F0FDF4",perms:["Add trips","Add expenses and assets","No edit/delete","No finance","No settings"]},
                  {role:"Report Viewer",color:"#1D4ED8",bg:"#EFF6FF",perms:["Dashboard view","Reports only","No data entry","No finance","Read only"]},
                ].map((r,i)=>(
                  <div key={i} style={{background:r.bg,borderRadius:9,padding:"11px 12px",border:"1px solid "+r.color+"22"}}>
                    <div style={{fontWeight:800,fontSize:13,color:r.color,marginBottom:8}}>{r.role}</div>
                    {r.perms.map((p,j)=>(
                      <div key={j} style={{display:"flex",alignItems:"center",gap:5,marginBottom:4}}>
                        <div style={{width:5,height:5,borderRadius:"50%",background:r.color,flexShrink:0}}/>
                        <span style={{fontSize:13,color:"var(--tx)"}}>{p}</span>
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
          <BackupPanel toast={toast}/>
          <div className="card" style={{maxWidth:680}}>
            <div className="ch" style={{background:HERO}}>
              <div><div className="ct sf" style={{color:"#fff",fontSize:13}}>Excel copy</div><div style={{fontSize:13,color:"#FFFFFF88"}}>Open your records in Excel</div></div>
            </div>
            <div className="cp">
              {/* Excel Backup */}
              <div style={{background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:12,padding:"18px 20px",marginBottom:14}}>
                <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:10}}>
                  <div style={{width:38,height:38,background:"#1D4ED8",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>📊</div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#1D4ED8"}}>Full Excel file</div>
                    <div style={{fontSize:13,color:"#1D4ED8",marginTop:2}}>All sheets: Trips, Clients, Vendors, Assets, Staff, Expenses, Payroll</div>
                  </div>
                  <button className="btn b-p" style={{marginLeft:"auto"}} onClick={async()=>{
                    try{ const all=await API.fetchTrips({all:"1"}); downloadFullExcel({trips:all.data||[],clients,vendors,assets,staff,expenses,payroll}); toast("✅ Full Excel downloaded!"); }
                    catch(e){ toast("❌ Excel not made: "+e.message); }
                  }}>📊 Download Excel</button>
                </div>
                <div style={{fontSize:13,color:"#1D4ED8",background:"#DBEAFE",borderRadius:7,padding:"7px 11px"}}>
                  📋 Downloads a complete Excel workbook with 10 sheets: Summary, Log Book, Clients, Client Ledger, Vendors, Vendor Ledger, Assets, Staff, Expenses, P&L — all new fields included.
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ── MAINTENANCE TAB ── */}
      {tab==="maintenance"&&currentUser?.role==="Super Admin"&&(
        <div>
          <div style={{background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:14,padding:"18px 20px",marginBottom:16,maxWidth:680}}>
            <div style={{fontWeight:800,fontSize:14,color:"#1D4ED8",marginBottom:6}}>🔧 Maintenance — Recompute Trip Profits</div>
            <div style={{fontSize:13,color:"#1E40AF",marginBottom:12}}>
              Recalculates profit for every trip with the correct formula (includes vendor weight station) and refreshes client/vendor balances. Safe to run anytime.
            </div>
            <button className="btn b-p" onClick={async()=>{
              try{
                const r=await API.recomputeProfits();
                toast(r.message||"Profits recomputed");
              }catch(e){toast("Error: "+e.message);}
            }}>↻ Recompute All Profits & Balances</button>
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
  return <LoginView co={CO} em={em} setEm={se} pw={pw} setPw={sp} err={err} loading={loading} onSubmit={doLogin}/>;
};

// ─── NAV ──────────────────────────────────────────────────
const NAV = [
  {id:"dashboard",l:"Dashboard",em:"📊",g:"MAIN"},
  {id:"trips",l:"Log Book / Trips",em:"📦",g:"OPERATIONS"},
  {id:"field",l:"Field desk",em:"📱",g:"OPERATIONS"},
  {id:"clients",l:"Clients (Receivable)",em:"👥",g:"ACCOUNTS"},
  {id:"vendors",l:"Vendors (Payable)",em:"🏠",g:"ACCOUNTS"},
  {id:"expenses",l:"Cash Flow",em:"💵",g:"ACCOUNTS"},
  {id:"receipts",l:"Receive Payments",em:"💰",g:"ACCOUNTS"},
  {id:"adminfunds",l:"Administrative Funds",em:"💵",g:"ACCOUNTS"},
  {id:"staff",l:"Staff & Payroll",em:"👤",g:"HR & ADMIN"},
  {id:"assets",l:"Asset Management",em:"📦",g:"HR & ADMIN"},
  {id:"reports",l:"Reports & Docs",em:"📋",g:"MANAGEMENT"},
  {id:"fbr",l:"FBR invoices",em:"🧾",g:"ACCOUNTS"},
  {id:"settings",l:"Settings",em:"⚙",g:"SYSTEM"},
];
// One plain line under each page title. Only figures the app already has on screen.
const short = n => { const a=Math.abs(n); return a>=1e6?`Rs ${(n/1e6).toFixed(1)}M`:a>=1e3?`Rs ${Math.round(n/1e3)}K`:`Rs ${Math.round(n)}`; };
const plural = (n,w) => `${n.toLocaleString("en-PK")} ${w}${n===1?"":"s"}`;
function pageLine(page,{user,live,clients,vendors}) {
  const owed=list=>list.filter(p=>(Number(p.balance)||0)>0);
  const sum=list=>list.reduce((s,p)=>s+(Number(p.balance)||0),0);
  switch(page){
    case "dashboard": { const h=new Date().getHours(); return `${h<12?"Good morning":h<17?"Good afternoon":"Good evening"}, ${user.name.split(" ")[0]}. ${live?`${plural(live,"trip")} on the road.`:"No trips on the road right now."}`; }
    case "trips": return live?`${plural(live,"trip")} on the road right now.`:"Every trip, from booking to payment.";
    case "clients": { const o=owed(clients); return o.length?`${short(sum(o))} to collect from ${plural(o.length,"client")}.`:"Nothing to collect right now."; }
    case "vendors": { const o=owed(vendors); return o.length?`${short(sum(o))} to pay to ${plural(o.length,"vendor")}.`:"Nothing to pay right now."; }
    case "receipts": return "Record client receipts and view your own entries.";
    case "adminfunds": return "Assigned administrative funds, receipts, expenses and reports.";
    case "expenses": return signedInLimits ? "Expenses you add, under your heads." : "Money in and out, with the running balance.";
    case "staff": return "Salaries, advances and payroll for your team.";
    case "assets": return "Things PGT owns, who has them and what they cost.";
    case "reports": return "Statements, summaries and Excel files.";
    case "fbr": return "Sales tax invoices sent to FBR.";
    case "field": return "Quick updates from the road.";
    case "settings": return "Company details, users, backups and data checks.";
    default: return "";
  }
}
// The pages used most, in thumb reach at the bottom of a phone.
const PHONE_BAR=[["dashboard","Home"],["trips","Trips"],["clients","Clients"],["vendors","Vendors"],["expenses","Cash"],["receipts","Receipts"],["adminfunds","Funds"]];
// What Search everything and the quick add button offer, by role.
const ACTIONS=[
  {id:"a-trip",label:"New trip",words:"add trip booking",page:"trips",glyph:"+",jump:{page:"trips",open:"new"},can:()=>true},
  {id:"a-pay",label:"Record a payment",words:"receive money client pay",page:"clients",glyph:"Rs",jump:{page:"clients",hint:"pay"},can:r=>!isPageAddOnly(r,"clients")},
  {id:"a-exp",label:"Add a cash flow entry",words:"expense spend cash",page:"expenses",glyph:"−",jump:{page:"expenses",open:"new"},can:r=>!isAddOnly(r)},
];
const NAV_GROUP={MAIN:"Overview",OPERATIONS:"Operations",ACCOUNTS:"Accounts","HR & ADMIN":"HR and admin",MANAGEMENT:"Management",SYSTEM:"System"};
const PT={dashboard:"Dashboard",trips:"Trips",field:"Field desk",assets:"Assets",clients:"Clients",vendors:"Vendors",expenses:"Cash Flow",receipts:"Receive Payments",adminfunds:"Administrative Funds",staff:"Staff & Payroll",reports:"Reports",fbr:"FBR invoices",settings:"Settings"};

// ─── ROLE-BASED ACCESS CONTROL ─────────────────────────────
// Each role defines which pages it can reach and where it lands after login.
// addOnly:true means user can add new records but cannot edit or delete existing ones.
const ROLE_ACCESS = {
  "Super Admin":      { pages:["dashboard","trips","field","clients","vendors","expenses","adminfunds","staff","assets","reports","fbr","settings"], default:"dashboard" },
  "Manager Finance":  { pages:["dashboard","trips","field","clients","vendors","expenses","adminfunds","staff","assets","reports","fbr","settings"], default:"dashboard" },
  "Accounts Manager": { pages:["dashboard","clients","vendors","expenses","adminfunds","staff","assets","reports","fbr","settings"],                  default:"clients"   },
  "Operations":       { pages:["trips","field","clients","vendors","assets"],                                                     default:"trips"     },
  "Data Entry":       { pages:["trips","field","expenses","assets"],                                                                      default:"trips", addOnly:true },
  "Report Viewer":    { pages:["reports"],                                                                                default:"reports"   },
};
// A Limited Entry user sees only the pages ticked for them in Users & Roles. They add, and edit trips only when that is ticked.
// App sets this from the signed-in user, so every check below sees the same limits.
let signedInLimits = null;
const accessOf = (role) => role === LIMITED
  ? { pages: limitedPages(signedInLimits), default: limitedPages(signedInLimits)[0] || "trips", addOnly: true }
  : ROLE_ACCESS[role];
const canAccess = (role, pageId) => accessOf(role)?.pages.includes(pageId) ?? false;
const defaultPage = (role) => accessOf(role)?.default ?? "trips";
const isAddOnly  = (role) => accessOf(role)?.addOnly === true;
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
  useTableHelper();
  const [trips,st]=useState([]); const [clients,sc]=useState([]);
  const [customBanks,setCustomBanks]=useState([]);
  const [vendors,sv]=useState([]); const [vehicles,setVehicles]=useState([]);
  const [assetBook,setAssetBook]=useState({data:[],people:[],within:60}); // things PGT owns, and what their form suggests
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
  const toastTimer=useRef(null); // a new message must not be wiped by the timer of the one before it
  const toast=(m,opts)=>{const msg=opts?{text:m,...opts}:m;setToast(msg);clearTimeout(toastTimer.current);
    toastTimer.current=setTimeout(()=>setToast(""),opts?.undo?7000:noteTone(m)==='bad'?6000:3000)};
  const [cmdOpen,setCmdOpen]=useState(false);
  const [quickOpen,setQuickOpen]=useState(false);
  const [jump,setJump]=useState(null); // a page to open with a search, a filter or a form ready
  const goJump=j=>{setJump({...j,n:Date.now()});sp(j.page);setQuickOpen(false);window.scrollTo(0,0);};
  const [themeMode,,setThemeMode]=useTheme();
  useEffect(()=>{
    const key=e=>{
      const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)||e.target?.isContentEditable;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setCmdOpen(o=>!o);}
      else if(e.key==="/"&&!typing&&!document.querySelector(".mov,.ask-ov")){e.preventDefault();setCmdOpen(true);}
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[]);
  const closeSb=()=>setSbOpen(false);

  // Load all data from API after login
  const loadData = useCallback(async () => {
    setDataLoading(true);
    try {
      const d = await API.fetchAll();
      const trips = d.trips || [];
      const clients = d.clients || [];
      const vendors = d.vendors || [];
      st(trips); sc(clients); sv(vendors); setVehicles(d.vehicles); setAssetBook(b=>({...b,...d.assets}));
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
    signedInLimits = limitsOf(userData);
    su(userData);
    sp(defaultPage(userData.role));
  }, []);

  const landedFor = useRef(null);
  useEffect(() => {
    if (!user) return;
    let live = true;
    if (['dashboard', 'reports', 'assets'].includes(page)) API.fetchAssets().then(r => { if (live && r.data) setAssetBook(b => ({ ...b, ...r })); }).catch(() => {});
    if (!['dashboard', 'clients', 'vendors', 'reports'].includes(page)) return () => { live = false; };
    API.fetchParties().then(p => {
      if (!live) return;
      sc(p.clients);
      sv(p.vendors);
    }).catch(() => {});
    // The profit must include the payroll, staff and expenses that others entered since this user signed in.
    if (['dashboard', 'reports'].includes(page)) {
      const fresh = (load, set) => load().then(r => { if (live && r.data) set(r.data); }).catch(() => {});
      fresh(API.fetchExpenses, sExp);
      if (['Super Admin', 'Manager Finance', 'Accounts Manager'].includes(user.role)) { fresh(API.fetchPayrollHistory, sPay); fresh(API.fetchStaff, ss); }
    }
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
  signedInLimits = limitsOf(user);
  const limits = signedInLimits;

  const live=trips.filter(t=>t.status==="In Transit").length;
  const myActions=ACTIONS.filter(a=>canAccess(user.role,a.page)&&a.can(user.role)).map(a=>({...a,kind:"action"}));
  const quickAdd=myActions.map(a=>({...a,run:()=>goJump(a.jump)}));
  const searchData={trips,clients:canAccess(user.role,"clients")?clients:[],vendors:canAccess(user.role,"vendors")?vendors:[],
    actions:myActions,pages:NAV.filter(n=>canAccess(user.role,n.id)).map(n=>({id:"p"+n.id,kind:"page",page:n.id,label:PT[n.id],words:n.l,icon:n.id}))};
  const pickSearch=it=>{
    if(it.kind==="trip") goJump({page:"trips",q:it.trip.vehicle||it.trip.builty||""});
    else if(it.kind==="client") goJump({page:"clients",q:it.party.name,ledgerId:it.party.id});
    else if(it.kind==="vendor") goJump({page:"vendors",q:it.party.name,ledgerId:it.party.id});
    else if(it.kind==="action") goJump(it.jump);
    else if(it.kind==="page") {sp(it.page);window.scrollTo(0,0);}
  };
  // Filter nav items to only what this role can access
  const visibleNav = NAV.filter(n=>canAccess(user.role, n.id));
  const groups=[...new Set(visibleNav.map(n=>n.g))];

  return (
    <>
      <style>{CSS+ASK_CSS+MODERN_CSS}</style>
      <Toast msg={toastMsg} onClose={()=>setToast("")}/>
      <AskHost/>
      <PrintModal doc={printDoc} onClose={()=>setPrintDoc(null)}/>
      <div className="app">
        <div className={`sb-overlay ${sbOpen?"show":""}`} onClick={closeSb}/>
        {sbOpen&&<div className="sb-backdrop" onClick={closeSb}/>}
        <div className={`sb ${sbOpen?"open":""}`}>
          <div className="sb-head">
            <div className="sb-logo">
              <div className="sb-icon"><NavIcon id="truck"/></div>
              <div><div className="sb-name">PGT Int'l</div><div className="sb-sub">(Private) Limited</div></div>
            </div>
          </div>
          <div className="sb-nav">
            {groups.map(g=>(
              <div key={g}>
                <div className="nb-grp">{NAV_GROUP[g]||g}</div>
                {visibleNav.filter(n=>n.g===g).map(n=>(
                  <div key={n.id} className={`ni ${page===n.id?"on":""}`} onClick={()=>{sp(n.id);closeSb();}}>
                    <NavIcon id={n.id}/><span>{n.l}</span>
                    {n.id==="trips"&&live>0&&<span className="nbdg">{live}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="sb-foot">
            <div style={{fontSize:13,color:"#FFFFFF22",padding:"0 8px",marginBottom:6}}>NTN: {company.ntn}</div>
            <div className="sb-user">
              <div className="sb-av">{user.initials}</div>
              <div style={{flex:1}}><div className="sb-uname">{user.name.split(" ")[0]}</div><div className="sb-role">{user.role}</div></div>
              <button style={{background:"none",border:"none",cursor:"pointer",color:"#FFFFFF55",fontSize:16}} onClick={()=>{ API.clearSession(); su(null); }} title="Log out" aria-label="Log out"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg></button>
            </div>
          </div>
        </div>

        <div className="mn">
          <div className="topbar">
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              <button className={`hmb ${sbOpen?"open":""}`} onClick={()=>setSbOpen(o=>!o)} aria-label="Toggle menu">
                <span/><span/><span/>
              </button>
              <div style={{minWidth:0}}>
                <h1 className="tb-title">{PT[page]}</h1>
                <div className="tb-sub">{pageLine(page,{user,live,clients,vendors})}</div>
              </div>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:9}}>
              <button type="button" className="tb-search" onClick={()=>setCmdOpen(true)} aria-label="Search everything">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <span>Search everything</span><kbd>Ctrl K</kbd>
              </button>
              <button type="button" className="tb-icon" onClick={()=>setThemeMode(themeMode==="auto"?"dark":themeMode==="dark"?"light":"auto")}
                aria-label={`Colours: ${themeMode==="auto"?"follow this device":themeMode}. Press to change.`} title={themeMode==="auto"?"Colours follow this device":themeMode==="dark"?"Dark":"Light"}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={themeMode==="dark"?"M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z":themeMode==="light"?"M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19":"M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18"}/>
                </svg>
              </button>
              <div className="tb-date">
                {new Date().toLocaleDateString("en-PK",{day:"2-digit",month:"short",year:"numeric"})}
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
            ) : dataLoading ? <PageSkeleton/> : (<div key={page} className="page-in">
            {page==="dashboard"&&<Dashboard jump={goJump} trips={trips} clients={clients} vendors={vendors} assetBook={assetBook} expenses={expenses} payroll={payroll} staff={staff} go={sp} userRole={user.role}/>}
            {page==="trips"&&<TripsPage vendorFunds={!!limits?.vendorFunds} vendorFundsManager={["Super Admin","Manager Finance","Accounts Manager"].includes(user.role)} provinces={limits?.trips?.provinces||null} canEdit={limits?!!limits.trips?.edit:!isAddOnly(user.role)} canChangeStatus={!limits||!!limits.trips?.edit} jump={jump} userId={user.id} canRecordPayments={["Super Admin","Manager Finance","Accounts Manager"].includes(user.role)} customBanks={customBanks} trips={trips} setTrips={st} clients={clients} setClients={sc} vendors={vendors} setVendors={sv} vehicles={vehicles} staff={staff} toast={toast} customVtypes={customVtypes} setCVT={sCVT} customProducts={customProducts} setCPR={sCPR} customDests={customDests} setCDST={sCDST} addOnly={isAddOnly(user.role)}/>}
            {page==="field"&&<FieldPage toast={toast} canChange={!isAddOnly(user.role)}/>}
            {page==="clients"&&<ClientsPage jump={jump} clients={clients} setClients={sc} trips={trips} toast={toast} addOnly={isPageAddOnly(user.role,"clients")} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
            {page==="vendors"&&<VendorsPage jump={jump} vendors={vendors} setVendors={sv} trips={trips} toast={toast} addOnly={isPageAddOnly(user.role,"vendors")} canSetOpening={!limits} customBanks={customBanks} setCustomBanks={setCustomBanks}/>}
            {page==="expenses"&&limits&&<LimitedCashPage heads={limits.expenses?.heads||[]} expenses={expenses} setExpenses={sExp} toast={toast}/>}
            {page==="adminfunds"&&<AdminFundsPage user={user} toast={toast} onExpenseChange={()=>{if(!limits)API.fetchExpenses().then(r=>sExp(r.data||[])).catch(()=>{});}}/>}
            {page==="receipts"&&limits?.receipts&&<LimitedReceiptsPage banks={[...new Set([...DEFAULT_BANKS,...customBanks])]} toast={toast}/>}
            {page==="expenses"&&!limits&&<ExpensesPage jump={jump} expenses={expenses} setExpenses={sExp} trips={trips} clients={clients} vendors={vendors} staff={staff} payroll={payroll} toast={toast} addOnly={isAddOnly(user.role)}/>}
            {page==="staff"&&<StaffPage staff={staff} setStaff={ss} payroll={payroll} setPayroll={sPay} expenses={expenses} setExpenses={sExp} trips={trips} toast={toast} addOnly={isAddOnly(user.role)} userRole={user.role}/>}
            {page==="assets"&&<AssetsPage book={assetBook} setBook={setAssetBook} toast={toast} can={{edit:!isAddOnly(user.role),remove:["Super Admin","Manager Finance"].includes(user.role),money:["Super Admin","Manager Finance","Accounts Manager"].includes(user.role)}}
              onCash={({add,drop})=>sExp(p=>[...p.filter(x=>x.id!==drop&&x.id!==add?.id),...(add?[add]:[])])}
              printList={printAssetList} printSlip={printAssetSlip} saveExcel={(list,scope)=>toast("📥 Excel downloaded: "+saveAssetExcel(list,scope))}/>}
            {page==="reports"&&<ReportsPage trips={trips} clients={clients} vendors={vendors} assets={assetBook.data} staff={staff} expenses={expenses} payroll={payroll} toast={toast} userRole={user.role}/>}
            {page==="fbr"&&<FbrDesk toast={toast} section="queue"/>}
            {page==="settings"&&<SettingsPage company={company} setCompany={sco} users={sysUsers} setUsers={setSysUsers} currentUser={user} toast={toast} trips={trips} clients={clients} vendors={vendors} assets={assetBook.data} staff={staff} expenses={expenses} payroll={payroll}/>}
            </div>)}
          </div>
        </div>
      </div>
      <CommandBar open={cmdOpen} onClose={()=>setCmdOpen(false)} onPick={pickSearch} data={searchData}/>
      {quickOpen&&<><div className="qa-ov" onClick={()=>setQuickOpen(false)}/>
        <div className="qa" role="menu" aria-label="Quick add">
          {quickAdd.map(a=><button key={a.id} type="button" role="menuitem" onClick={a.run}><i aria-hidden="true">{a.glyph}</i>{a.label}</button>)}
        </div></>}
      <nav className="pbar" aria-label="Main pages">
        {PHONE_BAR.filter(([id])=>canAccess(user.role,id)).slice(0,3).flatMap(([id,l],i)=>[
          ...(i===2&&quickAdd.length?[<button key="plus" type="button" className="p-plus" aria-expanded={quickOpen} aria-label="Quick add" onClick={()=>setQuickOpen(o=>!o)}><span className="pl"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span></button>]:[]),
          <button key={id} type="button" className={page===id?"on":""} aria-current={page===id?"page":undefined} onClick={()=>{sp(id);closeSb();setQuickOpen(false);window.scrollTo(0,0);}}>
            <NavIcon id={id}/><span>{l}</span>
          </button>
        ]).slice(0,5)}
        <button type="button" className={sbOpen?"on":""} onClick={()=>setSbOpen(o=>!o)} aria-label="All pages">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>More</span>
        </button>
      </nav>
      {!limits&&<AskPgt role={user.role} onNavigate={sp} canOpen={(id) => canAccess(user.role, id)} />}
    </>
  );
}

// ─── API INTEGRATION NOTES ────────────────────────────────────
// Vendor save/delete: VendorsPage uses same pattern as ClientsPage
// Staff/Payroll: Uses setStaff and setPayroll from App state
// Expenses: Uses setExpenses from App state
// All mutations call API first, then update local React state on success
// This ensures UI is always in sync with the database

// For checks of the trip form outside the app.
export { TripModal, copyOfTrip, ClientsPage, VendorsPage, Dashboard, TripsPage, Toast, pageLine, CSS, NAV, NAV_GROUP, PT, PHONE_BAR, LoginPage };
