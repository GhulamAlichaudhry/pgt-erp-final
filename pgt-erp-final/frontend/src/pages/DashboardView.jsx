// Dashboard layout only. Every figure arrives as a prop, already calculated in
// App.jsx (Dashboard). Do not add profit, margin or balance formulas here.
import { useEffect, useId, useRef, useState } from 'react';
import NavIcon from '../lib/NavIcon.jsx';
import { useTheme } from '../lib/modern.jsx';

/** The monthly expense figure is what was paid, so it is not the same as the costs taken out of company profit. */
const EXP_TIP = "Cash paid out from the expense register. Other cash outflows exclude asset payments but may include non-operating entries. Staff salaries appear here only after payroll is run.";
const ASSET_CASH_TIP = "Gross cash payments under the existing Vehicle Installment account. History recorded without a cash-flow entry is not counted again.";
const ASSET_PROFIT_TIP = "Net asset payments (payments less refunds) under the existing company-profit calculation. No calculation has changed.";

const DASH_CSS = `
.dv{--p:#fff;--ln:#E4E9F1;--ink:#0D1A33;--t2:#64748B;--soft:#F1F4F9;--link:#1D4ED8;--ok:#0B7F63;--bad:#991B1B;
  max-width:1360px;margin:0 auto;font-variant-numeric:tabular-nums;color:var(--ink)}
html[data-dash=dark] .dv{--p:#0D1A33;--ln:#1B2A4A;--ink:#EFF6FF;--t2:#94A3B8;--soft:#1B2A4A;--link:#BFDBFE;--ok:#BBF7D0;--bad:#FECACA}
html[data-dash=dark] body,html[data-dash=dark] .mn{background:#0D1A33}
html[data-dash=dark] .topbar{background:#0D1A33;border-color:#1B2A4A}
html[data-dash=dark] .tb-title{color:#EFF6FF}
html[data-dash=dark] .tb-sub{color:#94A3B8}
html[data-dash=dark] .topbar>div:last-child>div{background:#1B2A4A!important;border-color:#1B2A4A!important;color:#CBD5E1!important}
.dv button{font-family:inherit;color:inherit;background:none;border:none;text-align:left}
.dv button:not(:disabled){cursor:pointer}
.dv button:focus-visible,.dv select:focus-visible,.dv input:focus-visible{outline:2px solid #FFB020;outline-offset:2px}

.dv-hero{position:relative;overflow:hidden;border-radius:22px;color:#fff;margin-bottom:16px;
  background:radial-gradient(90% 130% at 100% 0%,#243558 0%,transparent 60%),#0D1A33;box-shadow:0 18px 40px -18px #0D1A3399}
html[data-dash=dark] .dv-hero{box-shadow:inset 0 0 0 1px #243558}
.dv-top{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:18px 24px 0}
.dv-act{display:flex;flex-wrap:wrap;gap:6px}
.dv .dv-act button{display:flex;align-items:center;gap:7px;height:36px;padding:0 13px;border-radius:10px;font-size:13px;font-weight:600;color:#CBD5E1;transition:background .15s}
.dv .dv-act button:hover{background:#FFFFFF17}
.dv .dv-act button.go{background:#FFB020;color:#1B1300}
.dv .dv-act button.go:hover{background:#FFC24D}
.dv-flt{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-left:auto}
.dv-in{height:36px;padding:0 10px;border-radius:10px;border:1px solid #FFFFFF24;font-size:13px;background:#FFFFFF12;color:#fff;color-scheme:dark}
.dv-in option{background:#0D1A33;color:#fff}
.dv-dates{display:flex;align-items:center;gap:6px;font-size:13px;color:#B6C0D3}
.dv .dv-clear{height:36px;padding:0 8px;color:#FFC24D;font-size:13px;font-weight:600}
.dv .dv-mode{width:36px;height:36px;border-radius:10px;border:1px solid #FFFFFF24;display:grid;place-items:center;color:#fff}
.dv .dv-mode:hover{background:#FFFFFF17}
.dv-hb{display:grid;grid-template-columns:minmax(320px,38%) minmax(0,1fr);gap:12px 28px;padding:26px 24px 20px;align-items:center}
.dv-lab{font-size:14px;color:#B6C0D3}
.dv .dv-big{display:block;font-family:'Sora',sans-serif;line-height:1.08;font-weight:700;letter-spacing:-1.6px;margin:8px 0 14px;white-space:nowrap}
.dv-chips{display:flex;flex-wrap:wrap;gap:8px}
.dv-chip{padding:6px 12px;border-radius:99px;background:#FFFFFF14;font-size:13px;font-weight:600}
.dv-chip.g{background:#16A34A2B;color:#BBF7D0}
.dv-chip.b{background:#DC262630;color:#FECACA}
.dv-duo{display:grid;grid-template-columns:repeat(2,max-content);gap:14px 28px;margin-top:24px}
.dv-note{margin-top:12px;font-size:13px;color:#FDE68A;max-width:340px}
.dv-duo span{display:block;font-size:13px;color:#B6C0D3;margin-bottom:3px}
.dv-duo b{font-family:'Sora',sans-serif;font-size:16px;font-weight:600}
.dv-key{display:flex;gap:16px;justify-content:flex-end;font-size:13px;color:#CBD5E1;margin-bottom:4px}
.dv-key span{display:flex;align-items:center;gap:7px}
.dv-key i{width:9px;height:9px;border-radius:50%}
.dv-plot{position:relative;touch-action:pan-y}
.dv-tip{position:absolute;top:0;pointer-events:none;background:#fff;color:#0D1A33;border-radius:12px;padding:10px 13px;font-size:13px;min-width:158px;box-shadow:0 10px 30px #00000066}
.dv-tip strong{display:block;margin-bottom:5px;font-size:13px}
.dv-tip div{display:flex;justify-content:space-between;gap:16px;line-height:1.65}
.dv-draw{stroke-dasharray:1;stroke-dashoffset:0;animation:dvdraw 1s ease-out}
@keyframes dvdraw{from{stroke-dashoffset:1}}
.dv-mos{display:grid;grid-template-columns:repeat(var(--n,3),1fr);border-top:1px solid #FFFFFF1A;background:#0000001F}
.dv-mo{padding:13px 24px;font-size:13px;color:#B6C0D3;display:flex;flex-wrap:wrap;gap:3px 14px}
.dv-mo+.dv-mo{border-left:1px solid #FFFFFF1A}
.dv-mo strong{color:#fff;font-weight:600;min-width:64px}
.dv-mo b{color:#fff;font-weight:600}

.dv-c{background:var(--p);border:1px solid var(--ln);border-radius:20px;padding:20px 22px;min-width:0}
.dv-ch{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px}
.dv-ch h2{font-family:'Sora',sans-serif;font-size:16px;font-weight:700;letter-spacing:-.2px}
.dv-ch span{font-size:13px;color:var(--t2)}
.dv .dv-all{color:var(--link);font-size:13px;font-weight:600}
.dv .dv-all:hover{text-decoration:underline}

.dv-road{margin-bottom:16px}
.dv-stops{position:relative;display:grid;grid-template-columns:repeat(5,1fr)}
.dv-lane{position:absolute;left:10%;right:10%;top:20px;height:16px;border-radius:9px;background:#1E293B}
.dv-lane::after{content:"";position:absolute;left:8px;right:8px;top:7px;height:2px;background:repeating-linear-gradient(90deg,#FFB020 0 14px,transparent 14px 28px);background-size:28px 2px;animation:dvroad 1.6s linear infinite}
@keyframes dvroad{to{background-position:28px 0}}
.dv-stop{position:relative;text-align:center}
.dv-node{width:56px;height:56px;margin:0 auto 10px;border-radius:50%;display:grid;place-items:center;font-family:'Sora',sans-serif;font-size:20px;font-weight:700;color:#fff;border:4px solid var(--p);box-sizing:border-box}
.dv-stop b{display:block;font-size:13px;font-weight:600}
.dv-stop small{font-size:13px;color:var(--t2)}

.dv-grid{display:grid;grid-template-columns:1.02fr .92fr 1.1fr 1.2fr;gap:16px;margin-bottom:16px}
.dv-cash{display:grid;gap:16px}
.dv .dv-money{display:flex;flex-direction:column;justify-content:center;border-radius:20px;padding:18px 20px;color:#fff;transition:transform .18s;width:100%}
.dv .dv-money:not(:disabled):hover{transform:translateY(-3px)}
.dv .dv-money.in{background:linear-gradient(140deg,#0B7F63,#0B7F63)}
.dv .dv-money.out{background:linear-gradient(140deg,#991B1B,#991B1B)}
.dv .dv-money.as{background:linear-gradient(140deg,#3730A3,#5B21B6)}
.dv-abar{display:flex;gap:2px;height:8px;border-radius:99px;overflow:hidden;background:#FFFFFF26;margin-top:12px}
.dv-abar i{display:block;height:100%;min-width:3px;animation:dvGrow .9s cubic-bezier(.2,.8,.2,1) both;transform-origin:left}
.dv-aleg{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;font-size:12px;color:#FFFFFFE0;text-align:left}
.dv-aleg span{display:inline-flex;align-items:center;gap:5px}
.dv-aleg i{width:8px;height:8px;border-radius:3px;display:inline-block}
@keyframes dvGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media (prefers-reduced-motion:reduce){.dv-abar i{animation:none}}
.dv-money .l{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:500}
.dv-money .v{font-family:'Sora',sans-serif;font-size:20px;font-weight:700;letter-spacing:-.6px;margin:10px 0 4px;overflow-wrap:anywhere}
.dv-money .s{font-size:13px;color:#FFFFFFD9}
.dv-ring{position:relative;width:142px;height:142px;margin:2px auto 16px}
.dv-ring div{position:absolute;inset:0;display:grid;place-content:center;text-align:center;font-size:13px;color:var(--t2)}
.dv-ring b{font-family:'Sora',sans-serif;font-size:26px;line-height:1.1;color:var(--ink);letter-spacing:-.8px}
.dv-rw{display:flex;align-items:center;gap:9px;font-size:13px;padding:4px 0}
.dv-rw i{width:9px;height:9px;border-radius:3px}
.dv-rw span{flex:1}
.dv-cl{display:flex;align-items:center;gap:11px;padding:7px 0;font-size:13px}
.dv-av{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:13px;font-weight:700;color:#fff;flex-shrink:0}
.dv-cl .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dv .dv-al{display:flex;align-items:center;gap:11px;width:100%;padding:7px 8px;margin:0 -8px;border-radius:12px;font-size:13px;line-height:1.35;box-sizing:content-box}
.dv .dv-al:not(:disabled):hover{background:var(--soft)}
.dv-ic{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;flex-shrink:0}
.dv-mut{font-size:13px;color:var(--t2);line-height:1.5}
.dv .dv-add{height:40px;padding:0 16px;margin-top:14px;border-radius:12px;background:var(--soft);color:var(--link);font-size:13px;font-weight:600}

.dv-tr{padding:20px 0 6px;overflow:hidden}
.dv-tr .dv-ch{padding:0 22px;margin-bottom:8px}
.dv table thead tr{background:none}
.dv table th{font-size:13px;font-weight:500;text-transform:none;letter-spacing:0;color:var(--t2);border-color:var(--ln);padding:9px 14px}
.dv table td{border-color:var(--ln);padding:11px 14px;font-size:13px}
.dv table tbody tr:hover{background:var(--soft)}
.dv table th:first-child,.dv table td:first-child{padding-left:22px}
.dv-who{display:flex;align-items:center;gap:10px}
.dv-who .dv-av{width:28px;height:28px;border-radius:9px;font-size:13px}
.dv .r{text-align:right}

@media(max-width:1240px){
  .dv-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dv-flt{margin-left:0}
}
@media(max-width:900px){.dv-hb{grid-template-columns:minmax(0,1fr)}.dv .dv-big{font-size:clamp(26px,8vw,46px)!important}.dv-key{justify-content:flex-start}}
@media(max-width:640px){
  .dv-top{padding:14px 14px 0}.dv-hb{padding:20px 16px 14px}
  .dv-act{flex-wrap:nowrap;overflow-x:auto;width:100%;scrollbar-width:none}
  .dv .dv-act button{flex-shrink:0}
  .dv-flt{width:100%}.dv-in{flex:1;min-width:0}.dv-dates{order:5;width:100%}
  .dv-mos{grid-template-columns:1fr}.dv-mo{padding:10px 16px}.dv-mo+.dv-mo{border-left:none;border-top:1px solid #FFFFFF1A}
  .dv-c{padding:18px 16px}.dv-tr{padding:18px 0 4px}
  .dv-node{width:46px;height:46px;font-size:16px;border-width:3px}
  .dv-lane{top:16px;height:14px}.dv-lane::after{top:6px}
  .dv-stop b{font-size:13px}
  .dv-grid{grid-template-columns:minmax(0,1fr)}
  .dv-cash{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .dv .dv-money.as{grid-column:1/-1}
  .dv .dv-money{padding:14px}.dv-money .v{font-size:16px}
}
/* Profit block (Dec 2026): one figure, a bar from trip profit to company profit, then three tiles. Layout only. */
.dv-sum{min-width:0}
.dv-lab{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dv-per{font-size:13px;font-weight:600;color:#FFC24D;background:#FFB0201F;border:1px solid #FFB02040;border-radius:999px;padding:2px 10px}
.dv .dv-big{margin:6px 0 12px;letter-spacing:-1.8px}
.dv-chip{display:inline-flex;align-items:center;gap:6px}
.dv-flow{margin-top:20px;padding:16px 16px 12px;border-radius:18px;background:#FFFFFF0D;border:1px solid #FFFFFF1A;backdrop-filter:blur(4px)}
.dv-bar{display:flex;height:10px;border-radius:99px;overflow:hidden;background:#FFFFFF14;margin:0 0 14px;gap:2px}
.dv-bar i{display:block;height:100%;min-width:3px}
.dv-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:14px;color:#CBD5E1}
.dv-row span{display:flex;align-items:center;gap:9px;min-width:0}
.dv-row i{width:8px;height:8px;border-radius:3px;flex-shrink:0}
.dv-row b{font-family:'Sora',sans-serif;font-weight:600;color:#fff;white-space:nowrap;font-size:14px}
.dv-row b.neg{color:#FECACA}
.dv-row.top b{font-size:15px}
.dv-row.total{margin-top:4px;padding-top:11px;border-top:1px dashed #FFFFFF2E}
.dv-row.total span{color:#fff;font-weight:600}
.dv-row.total b{color:#3DE0AC;font-size:16px}
.dv-flow .dv-note{display:flex;gap:8px;align-items:flex-start;margin:10px 0 0;padding:9px 11px;border-radius:12px;background:#FFB02014;color:#FDE68A;font-size:13px;line-height:1.45;max-width:none}
.dv-flow .dv-note svg{flex-shrink:0;margin-top:1px}
.dv-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
.dv-tiles>div:last-child{grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.dv-tiles>div:last-child small{width:100%;order:3}
.dv-tiles>div{padding:12px 14px;border-radius:16px;background:#FFFFFF0D;border:1px solid #FFFFFF1A;min-width:0}
.dv-tiles span{display:block;font-size:13px;color:#B6C0D3}
.dv-tiles b{display:block;margin-top:4px;font-family:'Sora',sans-serif;font-size:16px;font-weight:600;color:#fff;white-space:nowrap}
.dv-tiles small{display:block;margin-top:2px;font-size:13px;color:#94A3B8}
@media(max-width:640px){
  .dv-flow{padding:14px 13px 10px}
  .dv-tiles b{font-size:15px}
  .dv-row,.dv-row b{font-size:14px}
}
/* Phone (Dec 2026): period filters fold into one button, figures sit two to a row,
   months scroll sideways, and recent trips show as cards. Layout only, no figures change. */
.dv .dv-fbtn{display:none}
@media(max-width:640px){
  .dv-act{order:1}
  .dv .dv-fbtn{order:2;display:flex;align-items:center;gap:8px;width:100%;height:44px;padding:0 14px;border-radius:12px;background:#FFFFFF12;border:1px solid #FFFFFF24;color:#fff;font-size:14px;font-weight:600}
  .dv-fbtn-x{margin-left:auto;color:#FFC24D;font-size:13px}
  .dv-flt{order:3;display:none}
  .dv-flt.open{display:flex}
  .dv-in{height:44px;font-size:16px}
  .dv .dv-mode{width:44px;height:44px}
  .dv-lab{font-size:13px}
  .dv-duo{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;margin-top:18px}
  .dv-duo b{font-size:14px;overflow-wrap:anywhere}
  .dv-key{gap:12px;flex-wrap:wrap}
  .dv-mos{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}
  .dv-mo{flex:0 0 80%;scroll-snap-align:start;flex-direction:column;gap:2px}
  .dv-mo+.dv-mo{border-top:none;border-left:1px solid #FFFFFF1A}
  .dv-ch h2{font-size:16px}
  .dv-stops{grid-template-columns:repeat(5,minmax(0,1fr))}
  .dv-node{width:40px;height:40px;font-size:14px}
  .dv-lane{top:13px;height:12px}.dv-lane::after{top:5px}
  .dv-stop b{line-height:1.2}
  .dv-cl,.dv .dv-al{font-size:14px}
  .dv .tw:has(table[data-cards]){background:none;padding:4px 12px 0}
  .dv table[data-cards] tbody tr{background:var(--p);border-color:var(--ln);box-shadow:none}
  .dv table[data-cards] td{padding:4px 0!important;max-width:none!important;font-size:14px}
  .dv table[data-cards] td:first-child{font-size:16px;font-weight:700;padding-bottom:6px!important}
  .dv table[data-cards] td:first-child::before{content:none}
  .dv table[data-cards] td:nth-child(2){font-size:14px;color:inherit;padding-right:0}
}
@media(prefers-reduced-motion:reduce){.dv-draw,.dv-lane::after{animation:none}.dv .dv-money{transition:none}}

/* Hero (Jan 2027): figure and three stats on one line, then two equal glass cards:
   where trip profit goes, and a smaller trend chart. Layout only, no figures change. */
.dv-hb2{padding:24px 24px 20px}
.dv-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:18px 32px}
.dv-head .dv-big{margin:6px 0 12px}
.dv-stats{display:flex;border-radius:18px;background:#FFFFFF0D;border:1px solid #FFFFFF1A}
.dv-stats>div{padding:13px 20px;min-width:0}
.dv-stats>div+div{border-left:1px solid #FFFFFF1A}
.dv-stats span{display:block;font-size:13px;color:#B6C0D3}
.dv-stats b{display:block;margin-top:4px;font-family:'Sora',sans-serif;font-size:17px;font-weight:600;color:#fff;white-space:nowrap}
.dv-stats small{display:block;margin-top:1px;font-size:12px;color:#94A3B8}
.dv-pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:16px;margin-top:20px;align-items:stretch}
.dv-glass{padding:16px 18px;border-radius:18px;background:#FFFFFF0B;border:1px solid #FFFFFF1A;min-width:0;display:flex;flex-direction:column}
.dv-gh{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 14px;margin-bottom:12px}
.dv-gh h3{font-family:'Sora',sans-serif;font-size:14px;font-weight:600;color:#fff;margin:0}
.dv-gh>span{font-family:'Sora',sans-serif;font-size:14px;font-weight:600;color:#E2E8F0}
.dv-gh .dv-key{margin:0;justify-content:flex-start}
.dv-flow2 .dv-bar{margin:0 0 14px}
.dv-costs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.dv-costs>div{padding:9px 11px;border-radius:12px;background:#FFFFFF08;min-width:0}
.dv-costs span{display:flex;align-items:center;gap:7px;font-size:12.5px;color:#B6C0D3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dv-costs i,.dv-keep i{width:8px;height:8px;border-radius:3px;flex-shrink:0;display:inline-block}
.dv-costs b{display:block;margin-top:3px;font-family:'Sora',sans-serif;font-size:14px;font-weight:600;color:#FECACA;white-space:nowrap}
.dv-keep{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;padding-top:12px;border-top:1px dashed #FFFFFF2E}
.dv-flow2 .dv-costs+.dv-keep{margin-top:12px}
.dv-costs .dv-pre-asset b{color:#fff}
.dv-asset-payment{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px;padding:8px 11px;border-radius:12px;background:#C084FC18;border:1px solid #C084FC40;color:#E9D5FF;font-size:12.5px}
.dv-asset-payment span{display:flex;align-items:center;gap:7px}.dv-asset-payment i{width:8px;height:8px;border-radius:3px;background:#C084FC;flex-shrink:0}
.dv-asset-payment b{font-family:'Sora',sans-serif;font-size:14px;white-space:nowrap;color:#E9D5FF}
.dv-flow2 .dv-asset-payment+.dv-keep{margin-top:12px}
.dv-mo .dv-asset-amount,.dv-mo .dv-asset-amount b{color:#E9D5FF}
@media(max-width:640px){.dv-asset-payment b{font-size:13px}}
.dv-keep span{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:#fff}
.dv-keep b{font-family:'Sora',sans-serif;font-size:17px;font-weight:700;color:#3DE0AC;white-space:nowrap}
.dv-flow2 .dv-note{display:flex;gap:7px;align-items:flex-start;margin:10px 0 0;padding:7px 10px;border-radius:10px;background:#FFB02014;color:#FDE68A;font-size:12px;line-height:1.45;max-width:none}
.dv-flow2 .dv-note svg{flex-shrink:0;margin-top:1px}
.dv-trend{justify-content:space-between}
@media(max-width:1100px){.dv-pair{grid-template-columns:minmax(0,1fr)}}
@media(max-width:900px){.dv-head{align-items:flex-start}.dv-stats{width:100%}.dv-stats>div{flex:1}}
@media(max-width:640px){
  .dv-hb2{padding:18px 14px 14px}
  .dv-stats{flex-wrap:wrap}
  .dv-stats>div{flex:1 1 50%;padding:11px 13px}
  .dv-stats>div:last-child{flex-basis:100%;border-left:0;border-top:1px solid #FFFFFF1A}
  .dv-stats b{font-size:15px}
  .dv-glass{padding:14px 13px}
  .dv-costs b{font-size:13px}
}
`;

const SERIES = [
  { k: 'rev', l: 'Revenue', c: '#FFB020' },
  { k: 'cost', l: 'Cost', c: '#8FA6CF' },
  { k: 'prof', l: 'Profit', c: '#3DE0AC' },
];
const AVATAR = ['#2456B8', '#0B7F63', '#A34A0C', '#7A3FB0', '#B0325A', '#0F6B80'];
const STOP = { Booked: '#2F6BE0', 'In Transit': '#B45309', Delivered: '#0E8A5F', Invoiced: '#7C4DD6', Paid: '#0B5E57' };
const TONE = { err: ['#E5484D', '#E5484D1F'], warn: ['#C77700', '#F5A5232B'], info: ['#3B7BEA', '#3B7BEA1F'] };

const hue = name => AVATAR[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length];
const initials = name => name.split(',')[0].split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const Avatar = ({ name }) => <span className="dv-av" style={{ background: hue(name) }} aria-hidden="true">{initials(name)}</span>;

// Light or dark now covers every page, so the dashboard uses the app's own switch.
function useDark() {
  const [, dark, setTheme] = useTheme();
  return [dark, d => setTheme(d ? 'dark' : 'light')];
}

function TrendChart({ data, fmt, height = 232 }) {
  const box = useRef(null);
  const gid = useId().replace(/:/g, '');
  const [w, setW] = useState(600);
  const [at, setAt] = useState(null);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = height, L = 44, R = 20, T = 14, B = 28;
  const vals = data.flatMap(d => SERIES.map(s => Number(d[s.k]) || 0));
  const lo = Math.min(0, ...vals), hi = Math.max(1, ...vals);
  const rough = (hi - lo) / 3;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= rough) || 10 * mag;
  const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
  const ticks = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => y0 + i * step);
  const x = i => L + 12 + (data.length > 1 ? i / (data.length - 1) : 0.5) * (w - L - R - 12);
  const y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const tick = v => (Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : String(+v.toFixed(2)));
  const line = k => data.map((d, i) => {
    const Y = y(d[k] || 0);
    if (!i) return `M${x(0)} ${Y}`;
    const m = (x(i - 1) + x(i)) / 2;
    return `C${m} ${y(data[i - 1][k] || 0)} ${m} ${Y} ${x(i)} ${Y}`;
  }).join(' ');
  const area = k => `${line(k)} L${x(data.length - 1)} ${y(0)} L${x(0)} ${y(0)}Z`;
  const pick = e => {
    const px = e.clientX - box.current.getBoundingClientRect().left;
    let best = 0;
    data.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    setAt(best);
  };
  const cur = at != null ? data[at] : null;
  return (
    <div className="dv-plot" ref={box} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
      <svg width={w} height={H} style={{ display: 'block', maxWidth: '100%' }} role="img"
        aria-label={'Revenue, cost and profit by month: ' + data.map(d => `${d.m} ${d.yr} revenue ${fmt(d.rev)}, cost ${fmt(d.cost)}, profit ${fmt(d.prof)}`).join('; ')}>
        <defs>{['rev', 'prof'].map(k => (
          <linearGradient key={k} id={gid + k} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={SERIES.find(s => s.k === k).c} stopOpacity={k === 'rev' ? 0.3 : 0.42} />
            <stop offset="1" stopColor={SERIES.find(s => s.k === k).c} stopOpacity="0" />
          </linearGradient>
        ))}</defs>
        {ticks.map(v => (
          <g key={v}>
            <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="#fff" strokeOpacity={v === 0 ? 0.28 : 0.09} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11.5" fill="#A9B8D3">{tick(v)}</text>
          </g>
        ))}
        <path d={area('rev')} fill={`url(#${gid}rev)`} />
        <path d={area('prof')} fill={`url(#${gid}prof)`} />
        <path d={line('cost')} fill="none" stroke="#8FA6CF" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
        <path className="dv-draw" pathLength="1" d={line('rev')} fill="none" stroke="#FFB020" strokeWidth="3" />
        <path className="dv-draw" pathLength="1" d={line('prof')} fill="none" stroke="#3DE0AC" strokeWidth="3" />
        {cur && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="#fff" strokeOpacity=".45" />}
        {SERIES.map(s => data.map((d, i) => (i === (at ?? data.length - 1)
          ? <circle key={s.k + d.key} cx={x(i)} cy={y(d[s.k] || 0)} r="5" fill={s.c} stroke="#0D1A33" strokeWidth="2.5" /> : null)))}
        {data.map((d, i) => <text key={d.key} x={x(i)} y={H - 6} textAnchor={data.length > 1 && i === data.length - 1 ? 'end' : 'middle'} dx={data.length > 1 && i === data.length - 1 ? 14 : 0} fontSize="12.5" fill={i === at ? '#fff' : '#A9B8D3'}>{d.m}</text>)}
      </svg>
      {cur && (
        <div className="dv-tip" style={x(at) > w / 2 ? { right: w - x(at) + 14 } : { left: x(at) + 14 }}>
          <strong>{cur.m} {cur.yr}</strong>
          {SERIES.map(s => <div key={s.k}><span>{s.l}</span><b>{fmt(cur[s.k])}</b></div>)}
          <div title={EXP_TIP}><span>Other cash outflows</span><b>{fmt(cur.otherExp)}</b></div>
          <div title={ASSET_CASH_TIP}><span>Asset payments</span><b>{fmt(cur.assetExp)}</b></div>
          <div title={EXP_TIP}><span>Total cash outflow</span><b>{fmt(cur.exp)}</b></div>
        </div>
      )}
    </div>
  );
}

function Ring({ rows, big, small }) {
  const total = rows.reduce((s, r) => s + r.n, 0);
  const r = 58, len = 2 * Math.PI * r;
  let used = 0;
  return (
    <div className="dv-ring">
      <svg viewBox="0 0 142 142" aria-hidden="true">
        <circle cx="71" cy="71" r={r} fill="none" stroke="var(--soft)" strokeWidth="14" />
        {total > 0 && rows.filter(x => x.n > 0).map(x => {
          const part = x.n / total * len, off = used;
          used += part;
          return <circle key={x.l} cx="71" cy="71" r={r} fill="none" stroke={x.c} strokeWidth="14" transform="rotate(-90 71 71)"
            strokeDasharray={`${Math.max(part - 3, 1)} ${len}`} strokeDashoffset={-off} />;
        })}
      </svg>
      <div><b>{big}</b>{small}</div>
    </div>
  );
}

// Total assets card, beside receivable and payable: value at cost, with a small bar of what it is made of.
const ASSET_TONES = ['#FDE68A', '#93C5FD', '#6EE7B7', '#F9A8D4'];
function AssetMoney({ assets, pkr, onClick }) {
  const cats = assets.cats || [];
  const top = cats.slice(0, 3);
  const rest = cats.slice(3).reduce((s, c) => s + c.c, 0);
  const parts = rest > 0 ? [...top, { l: 'Other', c: rest }] : top;
  const total = parts.reduce((s, c) => s + c.c, 0);
  return (
    <button type="button" className="dv-money as" disabled={!onClick} onClick={onClick}>
      <span className="l">Total assets · at cost<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6" /></svg></span>
      <span className="v">{pkr(assets.cost)}</span>
      <span className="s">{assets.items.toLocaleString('en-PK')} {assets.items === 1 ? 'item' : 'items'} PGT owns, at the price paid</span>
      {total > 0 && <>
        <span className="dv-abar" aria-hidden="true">{parts.map((c, i) => <i key={c.l} style={{ width: `${c.c / total * 100}%`, background: ASSET_TONES[i] }} />)}</span>
        <span className="dv-aleg">{parts.map((c, i) => <span key={c.l}><i style={{ background: ASSET_TONES[i] }} />{c.l} {Math.round(c.c / total * 100)}%</span>)}</span>
      </>}
    </button>
  );
}

export default function DashboardView({
  filter, kpis, chartMonths, monthData, statuses, tripTotal, periodLbl, rev, avgTrip, expected, billedCount,
  assets, topClients, alerts, quick, recentTrips, StatusBadge, can, go, pkr, fmtAmt,
}) {
  const [dark, setDark] = useDark();
  const [fltOpen, setFltOpen] = useState(false); // phones keep the period filters folded away
  const { profit, receivable, payable } = kpis;
  // Zero counts and all-clear lines are hidden so only real items show.
  const activeAlerts = alerts.filter(a => a.t !== 'ok' && !/^0 /.test(a.m));
  const open = pg => (pg && can(pg) ? () => go(pg) : undefined);
  const All = ({ pg }) => (can(pg) ? <button type="button" className="dv-all" onClick={() => go(pg)}>View all</button> : null);
  return (
    <div className="dv">
      <style>{DASH_CSS}</style>

      <section className="dv-hero">
        <div className="dv-top">
          <div className="dv-act">
            {quick.map((q, i) => <button type="button" key={q.l} className={i === 0 ? 'go' : ''} onClick={() => go(q.pg)}><NavIcon id={q.pg} />{q.l}</button>)}
          </div>
          <button type="button" className="dv-fbtn" aria-expanded={fltOpen} aria-controls="dv-flt" onClick={() => setFltOpen(o => !o)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            {periodLbl === 'All Time' ? 'All time' : periodLbl}
            <span className="dv-fbtn-x" aria-hidden="true">{fltOpen ? 'Done' : 'Change'}</span>
          </button>
          <div className={`dv-flt${fltOpen ? ' open' : ''}`} id="dv-flt">
            {filter.active && <button type="button" className="dv-clear" onClick={filter.clear}>Clear</button>}
            <select className="dv-in" aria-label="Month" value={filter.month} onChange={e => filter.setMonth(e.target.value)}>
              <option value="">All months</option>
              {filter.months.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}
            </select>
            <select className="dv-in" aria-label="Year" value={filter.year} onChange={e => filter.setYear(e.target.value)}>
              <option value="">All years</option>
              {filter.years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <div className="dv-dates">
              <input className="dv-in" type="date" aria-label="From date" value={filter.from} onChange={e => filter.setFrom(e.target.value)} />
              to
              <input className="dv-in" type="date" aria-label="To date" value={filter.to} onChange={e => filter.setTo(e.target.value)} />
            </div>
            <button type="button" className="dv-mode" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={dark ? 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19' : 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z'} />
              </svg>
            </button>
          </div>
        </div>
        <div className="dv-hb2">
          <div className="dv-head">
            <div className="dv-sum">
              <div className="dv-lab"><span>Company profit · after asset payments</span><span className="dv-per">{periodLbl === 'All Time' ? 'All time' : periodLbl}</span></div>
              <button type="button" className="dv-big" style={{ fontSize: `clamp(30px, ${(45 / Math.max(profit.value.length, 11)).toFixed(2)}vw, 52px)` }} disabled={!open('trips')} onClick={open('trips')}>{profit.value}</button>
              <div className="dv-chips">
                <span className={`dv-chip ${profit.neg ? 'b' : 'g'}`}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={profit.neg ? 'M3 7l7 7 4-4 7 7M21 11v6h-6' : 'M3 17l7-7 4 4 7-7M21 13V7h-6'} /></svg>{profit.margin}% trip margin</span>
                <span className="dv-chip">{billedCount.toLocaleString('en-PK')} of {filter.count.toLocaleString('en-PK')} trips completed</span>
              </div>
            </div>
            <div className="dv-stats">
              <div><span>Revenue</span><b>{pkr(rev)}</b></div>
              <div><span>Profit per trip</span><b>{avgTrip}</b></div>
              <div title="From trips that are booked or in transit"><span>Expected profit</span><b>{pkr(expected)}</b><small>Booked and in transit</small></div>
            </div>
          </div>

          <div className="dv-pair">
            <div className="dv-glass dv-flow2" aria-label="From trip profit to company profit">
              <div className="dv-gh"><h3>Where trip profit goes</h3><span>{profit.trip}</span></div>
              {(() => {
                // Only a picture of the figures below; every amount comes from the dashboard as it is.
                const trip = Number(profit.tripN) || 0, net = Number(profit.net) || 0;
                const parts = [...profit.costs, ['Asset payments (net)', profit.assetPayments]].filter(([, v]) => v > 0);
                const show = trip > 0 && net >= 0 && parts.reduce((s, [, v]) => s + v, 0) + net <= trip * 1.0001;
                const TONES = ['#F87171', '#FB923C', '#FBBF24', '#C084FC'];
                return show && (
                  <div className="dv-bar" role="img" aria-label={`Of ${profit.trip} trip profit, ${parts.map(([l, v]) => `${l} ${pkr(v)}`).join(', ')}, and ${profit.value} stays as company profit`}>
                    {parts.map(([l, v], i) => <i key={l} style={{ width: `${(v / trip) * 100}%`, background: TONES[i % TONES.length] }} />)}
                    <i style={{ width: `${(net / trip) * 100}%`, background: '#3DE0AC' }} />
                  </div>
                );
              })()}
              <div className="dv-costs">
                {profit.costs.map(([label, v], i) => (
                  <div key={label}><span><i style={{ background: ['#F87171', '#FB923C', '#FBBF24', '#C084FC'][i % 4] }} />{label}</span><b>{v < 0 ? '+' : '−'} {pkr(Math.abs(v))}</b></div>
                ))}
                <div className="dv-pre-asset"><span>Profit before asset payments</span><b>{pkr(profit.beforeAssets)}</b></div>
              </div>
              <div className="dv-asset-payment" title={ASSET_PROFIT_TIP}><span><i />Asset payments (net)</span><b>{profit.assetPayments < 0 ? '+' : '−'} {pkr(Math.abs(profit.assetPayments || 0))}</b></div>
              <div className="dv-keep"><span><i style={{ background: '#3DE0AC' }} />Company profit</span><b>{profit.value}</b></div>
              {(profit.missing || profit.noPayroll) && (
                <div className="dv-note"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v5h1" /></svg>
                  <span>{profit.missing || 'No payroll recorded in this period, so no salaries are subtracted.'}</span></div>
              )}
            </div>
            <div className="dv-glass dv-trend">
              <div className="dv-gh"><h3>Revenue, cost and profit</h3><div className="dv-key">{SERIES.map(s => <span key={s.k}><i style={{ background: s.c }} />{s.l}</span>)}</div></div>
              {chartMonths.length ? <TrendChart data={chartMonths} fmt={fmtAmt} height={190} /> : <div style={{ padding: '60px 0', textAlign: 'center', color: '#B6C0D3', fontSize: 14 }}>No trips in this period.</div>}
            </div>
          </div>
        </div>
        <div className="dv-mos" style={{ '--n': Math.max(monthData.length, 1) }}>
          {monthData.map(d => (
            <div className="dv-mo" key={d.key}><strong>{d.m} {d.yr}</strong><span>Trip profit <b title={pkr(d.prof)}>{fmtAmt(d.prof)}</b></span><span title={EXP_TIP}>Other cash outflows <b title={pkr(d.otherExp)}>{fmtAmt(d.otherExp)}</b></span><span className="dv-asset-amount" title={ASSET_CASH_TIP}>Asset payments <b title={pkr(d.assetExp)}>{fmtAmt(d.assetExp)}</b></span><span title={EXP_TIP}>Total cash outflow <b title={pkr(d.exp)}>{fmtAmt(d.exp)}</b></span></div>
          ))}
        </div>
      </section>

      <section className="dv-c dv-road">
        <div className="dv-ch"><h2>Trip journey</h2><span>{tripTotal} trips</span></div>
        <div className="dv-stops">
          <div className="dv-lane" aria-hidden="true" />
          {statuses.map(s => (
            <div className="dv-stop" key={s.l}><div className="dv-node" style={{ background: STOP[s.l] }}>{s.n}</div><b>{s.l}</b><small>{s.pct}%</small></div>
          ))}
        </div>
      </section>

      <div className="dv-grid">
        <div className="dv-cash">
          {[['in', receivable, 'M12 4v14M6 12l6 6 6-6'], ['out', payable, 'M12 20V6M6 12l6-6 6 6']].map(([c, k, d]) => (
            <button type="button" key={c} className={`dv-money ${c}`} disabled={!open(k.pg)} onClick={open(k.pg)}>
              <span className="l">{k.label}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg></span>
              <span className="v">{k.value}</span><span className="s">{k.sub}</span>
            </button>
          ))}
          {assets.items > 0 && <AssetMoney assets={assets} pkr={pkr} onClick={open('assets')} />}
        </div>
        <section className="dv-c">
          <div className="dv-ch"><h2>PGT assets</h2><All pg="assets" /></div>
          {assets.items > 0 ? (
            <>
              <Ring rows={assets.rows} big={assets.items.toLocaleString('en-PK')} small={assets.items === 1 ? 'item' : 'items'} />
              {assets.rows.map(r => <div className="dv-rw" key={r.l}><i style={{ background: r.c }} /><span>{r.l}</span><b>{r.n}</b></div>)}
              <div className="dv-mut" style={{ marginTop: 6 }}>Bought for {pkr(assets.cost)}</div>
            </>
          ) : (
            <>
              <div className="dv-mut">Nothing recorded yet. Keep a list of what PGT owns: computers, furniture, phones, the generator.</div>
              {can('assets') && <button type="button" className="dv-add" onClick={() => go('assets')}>Add the first asset</button>}
            </>
          )}
        </section>
        <section className="dv-c">
          <div className="dv-ch"><h2>Top clients</h2><All pg="clients" /></div>
          {topClients.length === 0 && <div className="dv-mut">No client revenue in this period.</div>}
          {topClients.map(([c, v]) => <div className="dv-cl" key={c}><Avatar name={c} /><span className="n" title={c}>{c.split(',')[0]}</span><b title={pkr(v)}>{(v / 1e6).toFixed(2)}M</b></div>)}
        </section>
        <section className="dv-c">
          <div className="dv-ch"><h2>Needs attention</h2></div>
          {activeAlerts.length === 0 && <div className="dv-mut">Nothing needs attention right now.</div>}
          {activeAlerts.map((a, i) => (
            <button type="button" key={i} className="dv-al" disabled={!open(a.pg)} onClick={open(a.pg)}>
              <span className="dv-ic" style={{ color: TONE[a.t][0], background: TONE[a.t][1] }}><NavIcon id={a.pg || 'reports'} /></span><span>{a.m}</span>
            </button>
          ))}
        </section>
      </div>

      <section className="dv-c dv-tr">
        <div className="dv-ch"><h2>Recent trips</h2><All pg="trips" /></div>
        <div className="tw">
          <table>
            <thead><tr><th>Client</th><th>Vehicle</th><th>Date</th><th>Product</th><th>Route</th><th className="r">Freight</th><th className="r">Profit</th><th>Status</th></tr></thead>
            <tbody>
              {recentTrips.map(t => (
                <tr key={t.id}>
                  <td><div className="dv-who"><Avatar name={t.client} />{t.client.split(',')[0]}</div></td>
                  <td style={{ fontWeight: 700 }}>{t.vehicle}</td>
                  <td className="dv-mut">{t.date}</td><td>{t.product}</td>
                  <td className="dv-mut" style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }} title={t.route}>{t.route}</td>
                  <td className="r">{pkr(t.cFreight)}</td>
                  <td className="r" style={{ fontWeight: 700, color: t.profit >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{pkr(t.profit)}</td>
                  <td><StatusBadge s={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
