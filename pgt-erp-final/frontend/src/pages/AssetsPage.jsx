// Asset Management: the things PGT itself owns, who has each one, and what happened to it.
// Hired vehicles are not here; they belong to the vendors and stay on their trips.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as API from '../api.js';
import { karachiToday } from './PayrollDialog.jsx';
import {
  ASSET_CATEGORIES, assetNeeds, assetNo, assetPaymentSummary, assetPaymentTotals, assetTotals, cleanAsset, cleanRepair, CONDITIONS, dayText, GONE, HERE, isHere, REMINDERS, rupees,
} from '../lib/assets.js';
import { cleanInstallment, cleanLoan, isPerson, loanProgress, nextMonth, paidMonths } from '../lib/installments.js';
import { monthLabel } from '../lib/payrollMonth.js';

const CSS = `
.as{max-width:1360px;margin:0 auto;font-variant-numeric:tabular-nums}
.as button,.as-m button{font-family:inherit}
.as button:focus-visible,.as-m button:focus-visible{outline:2px solid #FFB020;outline-offset:2px}
.as-hero{border-radius:22px;color:#fff;padding:22px 24px;margin-bottom:14px;background:radial-gradient(90% 130% at 100% 0%,#243558 0%,transparent 60%),#0D1A33;box-shadow:0 18px 40px -18px #0D1A3399}
.as-top{display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between;align-items:flex-start}
.as-lab{font-size:14px;color:#B6C0D3}
.as-big{font-family:'Sora',sans-serif;font-size:clamp(28px,4vw,42px);font-weight:700;letter-spacing:-1.4px;line-height:1.12;margin:6px 0}
.as-sub{font-size:13px;color:#CBD5E1}
.as-act{display:flex;flex-wrap:wrap;gap:8px}
.as-act button{height:42px;padding:0 16px;border-radius:12px;border:1px solid #FFFFFF2B;background:#FFFFFF14;color:#fff;font-size:13px;font-weight:600;cursor:pointer}
.as-act button:hover{background:#FFFFFF24}
.as-act .go{background:#FFB020;border-color:#FFB020;color:#1B1300;font-weight:700}
.as-act .go:hover{background:#FFC24D}
.as-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:20px}
.as-tiles button{text-align:left;border:1px solid #FFFFFF1F;background:#FFFFFF0F;color:#fff;border-radius:14px;padding:12px 14px;cursor:pointer}
.as-tiles button:hover{background:#FFFFFF1F}
.as-tiles button[aria-pressed=true]{background:#fff;color:#0D1A33;border-color:#fff}
.as-tiles b{display:block;font-family:'Sora',sans-serif;font-size:20px;line-height:1.2}
.as-tiles span{font-size:13px;opacity:.82}
.as-tiles .warn b{color:#FFC24D}.as-tiles .warn[aria-pressed=true] b{color:#B45309}
.as-chips{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 10px;scrollbar-width:none}
.as-chips button{display:flex;align-items:center;gap:7px;flex-shrink:0;height:38px;padding:0 14px;border-radius:99px;border:1px solid var(--bd);background:#fff;color:var(--tx);font-size:13px;font-weight:500;cursor:pointer}
.as-chips button[aria-pressed=true]{background:#1B2A4A;border-color:#1B2A4A;color:#fff}
.as-chips i{font-style:normal;font-size:13px;opacity:.65}
.as-bar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.as-bar input,.as-bar select{height:42px;border:1px solid var(--bd);border-radius:12px;padding:0 12px;font:inherit;font-size:13px;background:#fff;color:var(--tx);min-width:0}
.as-bar input{flex:1 1 220px}.as-bar select{flex:0 1 190px;cursor:pointer}
.as-list{background:#fff;border:1px solid var(--bd);border-radius:20px;overflow:hidden}
.as-hd,.as-row{display:grid;grid-template-columns:44px minmax(0,1.9fr) minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.5fr) minmax(130px,1fr);gap:4px 14px;align-items:center;padding:12px 18px}
.as-hd{font-size:13px;color:var(--mu);background:#F8FAFC;padding-block:10px}
.as-row{width:100%;border:0;border-top:1px solid #F1F5F9;background:none;text-align:left;color:var(--tx);cursor:pointer}
.as-row:hover{background:#F8FAFC}
.as-row b{display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-row small,.as-dim{font-size:13px;color:var(--mu)}
.as-row small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
.as-ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;flex-shrink:0}
.as-st{display:flex;flex-wrap:wrap;gap:5px}
.as-bd{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:99px;font-size:13px;font-weight:600;white-space:nowrap}
.as-bd::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.as-why{display:inline-block;padding:4px 10px;border-radius:99px;font-size:13px;font-weight:600;background:#FEF3C7;color:#92400E}
.as-why.late,.as-why.left{background:#FEF2F2;color:#991B1B}
.as-none{padding:44px 20px;text-align:center}
.as-none h3{font-family:'Sora',sans-serif;font-size:16px;color:var(--nv);margin:14px 0 6px}
.as-none p{font-size:13px;color:var(--mu);max-width:420px;margin:0 auto 16px;line-height:1.6}
.as-quick{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-width:560px;margin:0 auto}
.as-quick button,.as-do button{display:flex;align-items:center;gap:7px;min-height:40px;padding:0 14px;border-radius:12px;border:1px solid var(--bd);background:#fff;color:var(--nv);font-size:13px;font-weight:600;cursor:pointer}
.as-quick button:hover,.as-do button:hover{border-color:#94A3B8;background:#F8FAFC}
.as-do{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
.as-do button[aria-pressed=true]{background:#1B2A4A;border-color:#1B2A4A;color:#fff}
.as-do .bad{color:#991B1B}
.as-head{display:flex;gap:14px;align-items:center}
.as-head h2{font-family:'Sora',sans-serif;font-size:20px;color:var(--nv);line-height:1.25}
.as-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px 18px;background:#F8FAFC;border:1px solid var(--bd);border-radius:16px;padding:16px}
.as-facts span{display:block;font-size:13px;color:var(--mu);margin-bottom:2px}
.as-facts b{font-size:14px;font-weight:600;overflow-wrap:anywhere}
.as-panel{border:1px solid #CBD5E1;border-radius:16px;padding:16px;margin:0 0 16px;background:#fff}
.as-panel h3,.as-hist h3{font-family:'Sora',sans-serif;font-size:14px;color:var(--nv);margin-bottom:12px}
.as-hist{margin-top:20px}
.as-ev{display:grid;grid-template-columns:14px minmax(0,1fr) auto;gap:0 12px;padding-bottom:14px;position:relative}
.as-ev::before{content:"";width:10px;height:10px;border-radius:50%;background:#94A3B8;margin:5px 0 0 2px}
.as-ev.repair::before{background:#C77700}.as-ev.added::before{background:#0B7F63}
.as-ev:not(:last-child)::after{content:"";position:absolute;left:6px;top:18px;bottom:-3px;width:2px;background:#E4E9F1}
.as-ev p{font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.as-ev b{font-size:13px;white-space:nowrap}
.as-cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:14px}
.as-cats button{display:flex;align-items:center;gap:9px;text-align:left;min-height:50px;padding:7px 10px;border-radius:13px;border:1px solid var(--bd);background:#fff;color:var(--tx);font-size:13px;font-weight:500;line-height:1.25;cursor:pointer}
.as-cats button[aria-pressed=true]{border-color:#1B2A4A;box-shadow:inset 0 0 0 1px #1B2A4A;font-weight:700}
.as-cats .as-ic{width:32px;height:32px;border-radius:10px}
.as-seg{display:flex;border:1px solid #CBD5E1;border-radius:11px;overflow:hidden;background:#fff}
.as-seg button{flex:1;min-height:42px;padding:0 6px;border:0;background:none;color:var(--tx);font-size:13px;font-weight:500;cursor:pointer}
.as-seg button+button{border-left:1px solid #CBD5E1}
.as-seg button[aria-pressed=true]{background:#1B2A4A;color:#fff;font-weight:700}
.as-hint{font-size:13px;color:var(--mu);line-height:1.5}
.as-err{flex:1 1 200px;font-size:13px;font-weight:600;color:#991B1B;align-self:center}
.as-loan{border:1px solid #CBD5E1;border-radius:16px;padding:16px;margin-top:16px;background:#fff}
.as-loan h3{font-family:'Sora',sans-serif;font-size:14px;color:var(--nv);margin-bottom:4px}
.as-loan .as-facts{margin:12px 0}
.as-payment-summary{display:flex;flex-wrap:wrap;gap:12px 24px;padding:13px 16px;border:1px solid var(--bd);border-radius:14px;background:var(--card,#fff);margin:0 0 12px;font-size:13px}
.as-payment-summary b{display:block;font-size:15px}.as-paystatus{font-weight:600}.as-paystatus.complete{color:#0B7A5B}.as-paystatus.review{color:#B42318}.as-paystatus.unrecorded{color:var(--mu)}
.as-pay{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:10px 2px;border-top:1px solid #F1F5F9;font-size:13px}
.as-pay.hd{font-size:13px;color:var(--mu);border-top:0;padding-top:4px}
.as-pay .r{text-align:right;font-weight:600}
.as-tag{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:99px;font-size:13px;font-weight:600;background:#F1F4F9;color:#475569}
.as-tick{display:flex;align-items:center;gap:8px;font-size:13px;margin-top:12px;cursor:pointer}
.as-m .mft{position:sticky;bottom:0;background:#fff;flex-wrap:wrap}
.as-m .mft .btn{min-height:42px}
@media(max-width:760px){
  .as-hero{padding:18px 16px;border-radius:18px}
  .as-act{width:100%}.as-act button{flex:1}.as-act .go{flex:1 0 100%}
  .as-tiles{grid-template-columns:1fr 1fr;margin-top:16px}
  .as-hd{display:none}
  .as-row{grid-template-columns:42px minmax(0,1fr) auto;padding:13px 14px;align-items:start}
  .as-row .who{grid-column:2;grid-row:2}.as-row .cost{grid-column:3;grid-row:2;text-align:right}
  .as-row .as-st{grid-column:2/4;grid-row:3;margin-top:4px}
  .as-row .main{grid-column:2/4}.as-row>.as-ic{grid-row:1/4}
  .as-row .cost small,.as-row .nil{display:none}
  .as-row .payment{grid-column:2/4;grid-row:3}.as-row .as-st{grid-row:4}.as-row>.as-ic{grid-row:1/5}
  .as-cats{grid-template-columns:1fr 1fr}
  .as-bar select{flex:1 1 40%}
  .as-do button{flex:1 1 44%;justify-content:center}
  .as-pay{grid-template-columns:minmax(0,1fr) auto;padding:10px 0}
  .as-pay .when{grid-column:1}.as-pay .r{grid-column:2;grid-row:1}.as-pay .act{grid-column:1/3}
  .as-pay.hd{display:none}
}
`;

const LOOK = {
  'Car & motorcycle': ['#2456B8', 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2.5M17 16v2.5M7.5 14h.01M16.5 14h.01'],
  'Computers & printers': ['#0B7F63', 'M5 5h14v10H5zM3 19h18l-2-4H5z'],
  'Mobile phones & SIMs': ['#7A3FB0', 'M8 3h8v18H8zM11 18h2'],
  Furniture: ['#A34A0C', 'M7 3h10v9H7zM5 12h14M7 12v9M17 12v9'],
  'AC, generator & electrical': ['#B07A00', 'M13 3 5 14h6l-1 7 8-11h-6z'],
  'Office equipment': ['#0F6B80', 'M7 8V3h10v5M5 8h14v8h-3M8 16H5V8M8 13h8v8H8z'],
  'Tools & machinery': ['#B0325A', 'M15 4a4.5 4.5 0 0 0-5.6 5.9L4 15.3l4.7 4.7 5.4-5.4A4.5 4.5 0 0 0 20 9l-3 3-3-2-2-3z'],
  'Building & land': ['#475569', 'M4 21V5l8-2v18M12 9h8v12H4M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2'],
  Other: ['#64748B', 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'],
};
const TONE = { 'In use': ['#E7F7F0', '#0B7A5B'], 'In store': ['#E8F0FE', '#1D4ED8'], 'Under repair': ['#FEF3C7', '#92400E'], Sold: ['#EEF1F6', '#475569'], Lost: ['#FEE7E8', '#B4232C'], Scrapped: ['#EEF1F6', '#475569'] };
const NUMBER = { 'Car & motorcycle': 'Registration number', 'Mobile phones & SIMs': 'IMEI or SIM number', 'Building & land': 'Document number' };
const EXAMPLE = {
  'Car & motorcycle': 'Honda motorcycle', 'Computers & printers': 'Dell laptop', 'Mobile phones & SIMs': 'Samsung phone', Furniture: 'Office chairs',
  'AC, generator & electrical': 'Generator', 'Office equipment': 'CCTV cameras', 'Tools & machinery': 'Weighing scale', 'Building & land': 'PGT Building, Sahiwal',
};
const REMIND = { 'Car & motorcycle': 'Insurance', 'Computers & printers': 'Warranty', 'Mobile phones & SIMs': 'Warranty', 'AC, generator & electrical': 'Service' };
const QUICK = [['Laptop', 0], ['Printer', 0], ['Mobile phone', 1], ['Office chairs', 2], ['AC', 3], ['Generator', 3], ['CCTV cameras', 4], ['Motorcycle', 6]].map(([name, c]) => ({ name, category: ASSET_CATEGORIES[c] }));
const EMPTY = { category: ASSET_CATEGORIES[0], name: '', details: '', serial: '', qty: 1, buyDate: '', cost: '', supplier: '', location: '', holder: '', condition: 'Good', status: 'In use', dueKind: '', dueDate: '', goneDate: '', goneAmount: '', notes: '' };
const SHOW = { here: 'What we have', use: 'In use', store: 'In store', repair: 'Under repair', needs: 'Need attention', gone: 'Sold, lost or scrapped', removed: 'Removed' };

const Icon = ({ category, size = 20 }) => {
  const [c, d] = LOOK[category] || LOOK.Other;
  return (
    <span className="as-ic" style={{ color: c, background: `${c}1A` }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </span>
  );
};
const Status = ({ a }) => <span className="as-bd" style={{ background: TONE[a.status]?.[0], color: TONE[a.status]?.[1] }}>{a.status}</span>;
const Seg = ({ label, options, value, onPick }) => (
  <div className="as-seg" role="group" aria-label={label}>{options.map(o => <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)}>{o}</button>)}</div>
);
const Field = ({ label, children }) => <label className="fgp"><span className="flab">{label}</span>{children}</label>;
const Suggest = ({ id, list }) => <datalist id={id}>{list.map(v => <option key={v} value={v} />)}</datalist>;

function Sheet({ title, onClose, wide, children, footer }) {
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="mov as-m">
      <div className={`mod ${wide ? 'mod-lg' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mh"><span className="mt">{title}</span><button type="button" className="mx" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mft">{footer}</div>}
      </div>
    </div>
  );
}

/** Add or change a record. */
function AssetForm({ start, people, places, types, onClose, onSaved, toast }) {
  const editing = !!start.id;
  const [f, setF] = useState(() => ({ ...EMPTY, ...Object.fromEntries(Object.entries(start).filter(([, v]) => v != null)), cost: start.cost || '', goneAmount: start.goneAmount || '' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef(null);
  const set = (k, v) => { setF(p => ({ ...p, [k]: v })); setError(''); };
  const put = k => ({ className: 'fc', value: f[k] ?? '', onChange: e => set(k, e.target.value) });
  const known = types.includes(f.category);
  const about = f.dueKind || REMIND[f.category] || 'Other';
  const save = async again => {
    const checked = cleanAsset(f, { today: karachiToday() });
    if (checked.error) { setError(checked.error); return; }
    setBusy(true);
    try {
      const { data } = editing ? await API.updateAsset(start.id, f) : await API.createAsset(f);
      onSaved(data);
      toast(editing ? `${data.name} saved` : `${assetNo(data.id)} added: ${data.name}`);
      if (!again) { onClose(); return; }
      setF(p => ({ ...EMPTY, category: p.category, location: p.location, buyDate: p.buyDate, supplier: p.supplier }));
      first.current?.focus();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <Sheet title={editing ? `Change ${assetNo(start.id)}` : 'Add asset'} onClose={onClose} footer={<>
      {error && <span className="as-err" role="alert">{error}</span>}
      <button type="button" className="btn b-o" onClick={onClose}>Cancel</button>
      {!editing && <button type="button" className="btn b-o" disabled={busy} onClick={() => save(true)}>Save and add another</button>}
      <button type="button" className="btn b-p" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save'}</button>
    </>}>
      <div className="as-cats" role="group" aria-label="Type of asset">
        {types.map(c => <button key={c} type="button" aria-pressed={f.category === c || (c === 'Other' && !known)} onClick={() => set('category', c)}><Icon category={c} size={17} />{c}</button>)}
      </div>
      {(f.category === 'Other' || !known) && <div className="mb14"><Field label="What type is it? (optional)"><input {...put('category')} value={f.category === 'Other' ? '' : f.category} onChange={e => set('category', e.target.value || 'Other')} placeholder="Safe, signboard, water pump" /></Field></div>}
      <div className="fg fg2 mb14">
        <Field label="Name *"><input ref={first} {...put('name')} placeholder={EXAMPLE[f.category] || 'Safe'} autoFocus={!editing && window.innerWidth > 760} /></Field>
        <Field label="Brand and model"><input {...put('details')} /></Field>
      </div>
      <div className="fg fg3 mb14">
        <Field label={NUMBER[f.category] || 'Serial number'}><input {...put('serial')} /></Field>
        <Field label="Quantity"><input {...put('qty')} type="number" inputMode="numeric" min="1" /></Field>
        <div className="fgp"><span className="flab">Condition</span><Seg label="Condition" options={CONDITIONS} value={f.condition} onPick={v => set('condition', v)} /></div>
      </div>
      <div className="sec">
        <div className="sec-t">Where it is now</div>
        <div className="fg fg2 mb14">
          <Field label="Given to"><input {...put('holder')} list="as-people" placeholder="Name of the person" /></Field>
          <Field label="Place"><input {...put('location')} list="as-places" placeholder="Sahiwal office" /></Field>
        </div>
        <Suggest id="as-people" list={people} /><Suggest id="as-places" list={places} />
        <Seg label="Status" options={HERE} value={f.status} onPick={v => set('status', v)} />
        {!HERE.includes(f.status) && <div className="as-hint" style={{ marginTop: 8 }}>{f.status}{f.goneDate ? ` on ${dayText(f.goneDate)}` : ''}. Choose one of these if PGT has it again.</div>}
      </div>
      <div className="sec">
        <div className="sec-t">When it was bought</div>
        <div className="fg fg3">
          <Field label="Date"><input {...put('buyDate')} type="date" max={karachiToday()} /></Field>
          <Field label={Number(f.qty) > 1 ? 'Cost of all, Rs' : 'Cost, Rs'}><input {...put('cost')} type="number" inputMode="numeric" min="0" /></Field>
          <Field label="Bought from"><input {...put('supplier')} /></Field>
        </div>
        <div className="as-hint" style={{ marginTop: 10 }}>This is a record only. It does not change Cash Flow or the profit.</div>
      </div>
      <div className="sec">
        <div className="sec-t">Remind us before a date</div>
        <div className="fg fg2">
          <Field label="About"><select className="fc" value={about} onChange={e => set('dueKind', e.target.value)}>{REMINDERS.map(r => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Date"><input className="fc" type="date" value={f.dueDate || ''} onChange={e => { set('dueKind', about); set('dueDate', e.target.value); }} /></Field>
        </div>
      </div>
      <Field label="Notes"><textarea {...put('notes')} rows={2} style={{ resize: 'vertical' }} /></Field>
    </Sheet>
  );
}

/**
 * Installments on one asset: to a bank (a fixed amount each month, reminded from the 10th), or to a person
 * who sold it to PGT (a full price and a down payment, then any amount on any date, never reminded).
 */
export function LoanSection({ a, can, today, start, onSaved, onCash, toast, reload, onClose = () => {} }) {
  const loan = a.loan, list = a.installments || [];
  const person = isPerson(loan);
  const [panel, setPanel] = useState(start || '');
  const loanForm = () => ({ kind: loan?.kind || 'person', bank: loan?.bank || (loan ? '' : a.supplier || ''), monthly: loan?.monthly || '', months: loan?.months || '', firstMonth: loan?.firstMonth || '', loanAmount: loan?.loanAmount || '', price: loan?.price || (loan ? '' : a.cost || ''), payFrom: loan?.payFrom || '', notes: loan?.notes || '', closed: !!loan?.closed, down: { amount: '', paidOn: today, bank: '', recordOnly: false } });
  const [p, setP] = useState(() => (start === 'loan' ? loanForm() : {}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sure, setSure] = useState(0);
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); setError(''); };
  const setDown = (k, v) => { setP(x => ({ ...x, down: { ...x.down, [k]: v } })); setError(''); };
  const prog = loanProgress(loan, list);
  const done = paidMonths(list);
  const thisMonth = today.slice(0, 7);
  // The month to suggest: this month if it is not written yet, otherwise the next unpaid one.
  const suggest = () => {
    if (loan?.firstMonth && loan.firstMonth > thisMonth) return loan.firstMonth;
    if (!done.has(thisMonth)) return thisMonth;
    let m = prog.next && prog.next > thisMonth ? prog.next : nextMonth(thisMonth);
    while (done.has(m)) m = nextMonth(m);
    return m;
  };
  const openLoan = () => { setError(''); setPanel(panel === 'loan' ? '' : 'loan'); setP(loanForm()); };
  const openPay = (row, historical = false) => {
    setError(''); setSure(0);
    setPanel(row ? `edit${row.id}` : 'pay');
    setP(row ? { ...row, note: row.note || '', bank: row.bank || '' } : { forMonth: historical ? '' : suggest(), paidOn: historical ? '' : today, amount: historical || person ? '' : loan?.monthly || '', bank: historical ? '' : loan?.payFrom || '', extra: false, recordOnly: historical ? null : false, note: '', historical, kind: 'installment' });
  };
  const run = async (work, done, cash) => {
    setBusy(true); setError('');
    try {
      const r = await work();
      onSaved(r.data);
      if (cash) onCash(cash(r));
      setPanel(''); setSure(0); toast(done); await reload();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const saveLoan = () => {
    const checked = cleanLoan(p);
    if (checked.error) { setError(checked.error); return; }
    const withDown = !loan && checked.data.kind === 'person' && String(p.down.amount).trim();
    if (withDown) {
      const d = cleanInstallment({ ...p.down, kind: 'down' }, { today, loan: checked.data });
      if (d.error) { setError(`Down payment: ${d.error.toLowerCase()}`); return; }
    }
    const body = { ...p, down: withDown ? p.down : undefined };
    const words = loan ? 'Details saved' : checked.data.kind === 'person' ? 'Seller and price saved' : 'Bank loan added';
    run(() => API.saveAssetLoan(a.id, body), words, r => ({ add: r.expense }));
  };
  // An existing asset may have been purchased long ago. Never invent a paid date or amount.
  const openFirst = (historical = false) => { setError(''); setSure(0); setPanel('first'); setP({ seller: a.supplier || '', price: a.cost || '', paidOn: historical ? '' : today, amount: '', bank: '', recordOnly: historical ? null : false, note: '', historical, kind: 'installment' }); };
  const cashChoiceOK = () => {
    if (!p.historical || typeof p.recordOnly === 'boolean') return true;
    setError('Choose whether this past payment is already in Cash Flow or needs a new entry.');
    return false;
  };
  const saveFirst = () => {
    if (!cashChoiceOK()) return;
    const l = cleanLoan({ kind: 'person', bank: p.seller, price: p.price, payFrom: p.bank });
    if (l.error) { setError(l.error); return; }
    const pay = { paidOn: p.paidOn, amount: p.amount, bank: p.bank, note: p.note, recordOnly: p.recordOnly, kind: p.kind };
    const checked = cleanInstallment(pay, { today, loan: l.data });
    if (checked.error) { setError(checked.error); return; }
    // The seller, price, payment, history and optional Cash Flow entry commit together.
    run(() => API.saveAssetLoan(a.id, { kind: 'person', bank: p.seller, price: p.price, payFrom: p.bank, notes: '', closed: false, initialPayment: pay }), p.historical ? 'Past payment added' : 'Payment saved', r => ({ add: r.expense }));
  };
  const savePay = row => {
    if (!cashChoiceOK()) return;
    const checked = cleanInstallment(p, { today, loan });
    if (checked.error) { setError(checked.error); return; }
    if (!person && !checked.data.extra && list.some(i => !i.extra && i.forMonth === checked.data.forMonth && i.id !== row?.id)) {
      setError(`${monthLabel(checked.data.forMonth)} already has its installment. Change that one, or tick “Extra payment”.`); return;
    }
    const saved = person ? (checked.data.kind === 'down' ? 'Down payment saved' : 'Payment saved') : `${monthLabel(checked.data.forMonth)} installment saved`;
    run(row ? () => API.updateInstallment(a.id, row.id, p) : () => API.addInstallment(a.id, p),
      row ? 'Payment corrected' : saved, r => ({ add: r.expense, drop: r.expenseId }));
  };
  const foot = save => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
      {error && <span className="as-err" role="alert">{error}</span>}
      <button type="button" className="btn b-o" onClick={() => { setPanel(''); setError(''); }}>Cancel</button>
      <button type="button" className="btn b-p" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  );
  const recordTick = (value, onTick) => (
    <label className="as-tick"><input type="checkbox" checked={!!value} onChange={e => onTick(e.target.checked)} /> Already written in Cash Flow by hand: record it here only, with no second Cash Flow entry</label>
  );
  const cashChoice = () => p.historical ? (
    <div style={{ marginTop: 12 }}>
      <span className="flab">Was this payment already entered in Cash Flow?</span>
      <Seg label="Historical payment accounting" options={['Yes — record history only', 'No — add Cash Flow entry']} value={p.recordOnly === null ? '' : p.recordOnly ? 'Yes — record history only' : 'No — add Cash Flow entry'} onPick={v => set('recordOnly', v === 'Yes — record history only')} />
      {p.recordOnly === null && <div className="as-hint" style={{ marginTop: 6 }}>Choose before saving. Check the old Cash Flow register if unsure.</div>}
    </div>
  ) : recordTick(p.recordOnly, v => set('recordOnly', v));
  const pastPaymentType = () => p.historical && (!loan || person) && !prog.down ? (
    <div style={{ marginTop: 12 }}><span className="flab">Payment type</span><Seg label="Historical payment type" options={['Payment', 'Down payment']} value={p.kind === 'down' ? 'Down payment' : 'Payment'} onPick={v => set('kind', v === 'Down payment' ? 'down' : 'installment')} /></div>
  ) : null;
  const payForm = row => (
    <div className="as-panel" style={{ marginTop: 12 }}>
      <h3>{row ? `Correct this ${row.kind === 'down' ? 'down payment' : person ? 'payment' : `${monthLabel(row.forMonth)} installment`}` : p.historical ? 'Add past payment' : person ? (p.kind === 'down' ? 'Write the down payment' : 'Write a payment') : 'Write an installment'}</h3>
      <div className={`fg ${person ? 'fg2' : 'fg3'}`}>
        {!person && <Field label="For the month *"><input className="fc" type="month" value={p.forMonth || ''} max={nextMonth(thisMonth)} onChange={e => set('forMonth', e.target.value)} /></Field>}
        <Field label="Paid on *"><input className="fc" type="date" max={today} value={p.paidOn || ''} onChange={e => set('paidOn', e.target.value)} /></Field>
        <Field label="Amount, Rs *"><input className="fc" type="number" inputMode="numeric" min="1" value={p.amount} onChange={e => set('amount', e.target.value)} /></Field>
      </div>
      <div className="fg fg2" style={{ marginTop: 12 }}>
        <Field label="Paid from"><input className="fc" value={p.bank || ''} onChange={e => set('bank', e.target.value)} placeholder="Cash or bank account" /></Field>
        <Field label="Note"><input className="fc" value={p.note || ''} onChange={e => set('note', e.target.value)} /></Field>
      </div>
      {!person && <label className="as-tick"><input type="checkbox" checked={!!p.extra} onChange={e => set('extra', e.target.checked)} /> Extra payment, on top of this month’s installment</label>}
      {pastPaymentType()}
      {cashChoice()}
      <div className="as-hint" style={{ marginTop: 10 }}>{p.recordOnly === null ? 'Choose how this payment should affect Cash Flow.' : p.recordOnly
        ? 'Nothing new goes into Cash Flow, so profit stays as it is. The payment still counts toward what is paid and what is left.'
        : 'This writes one asset purchase payment in Cash Flow (the existing “Vehicle Installment” account). The amount is included in the existing company-profit calculation for the month paid.'}</div>
      {foot(() => savePay(row))}
    </div>
  );
  const what = i => (i.kind === 'down' ? 'Down payment' : person ? 'Payment' : monthLabel(i.forMonth));

  const payment = assetPaymentSummary(a);
  const firstForm = () => (
    <div className="as-panel" style={{ marginTop: 12 }}>
      <h3>{p.historical ? 'Add past payment' : 'Write a payment'}</h3>
      <div className="fg fg2">
        <Field label="Paid to (seller) *"><input className="fc" value={p.seller} onChange={e => set('seller', e.target.value)} placeholder="Name of the person or company" autoFocus /></Field>
        <Field label="Full price, Rs *"><input className="fc" type="number" inputMode="numeric" min="1" value={p.price} onChange={e => set('price', e.target.value)} /></Field>
      </div>
      <div className="fg fg2" style={{ marginTop: 12 }}>
        <Field label="Paid on *"><input className="fc" type="date" max={today} value={p.paidOn || ''} onChange={e => set('paidOn', e.target.value)} /></Field>
        <Field label="Amount, Rs *"><input className="fc" type="number" inputMode="numeric" min="1" value={p.amount} onChange={e => set('amount', e.target.value)} /></Field>
      </div>
      <div className="fg fg2" style={{ marginTop: 12 }}>
        <Field label="Paid from"><input className="fc" value={p.bank || ''} onChange={e => set('bank', e.target.value)} placeholder="Cash or bank account" /></Field>
        <Field label="Note"><input className="fc" value={p.note || ''} onChange={e => set('note', e.target.value)} /></Field>
      </div>
      {pastPaymentType()}
      {cashChoice()}
      <div className="as-hint" style={{ marginTop: 10 }}>{p.recordOnly === null ? 'Choose how this payment should affect Cash Flow.' : p.recordOnly
        ? 'Nothing new goes into Cash Flow, so profit stays as it is. The payment still counts toward what is paid and what is left.'
        : 'This writes one asset purchase payment in Cash Flow (the existing “Vehicle Installment” account). The amount is included in the existing company-profit calculation for the month paid.'} The seller and price are kept, so later payments only need a date and an amount.</div>
      {foot(saveFirst)}
    </div>
  );
  const formPerson = p.kind === 'person';
  return (
    <div className="as-loan">
      <h3>Purchase payments</h3>
      {loan && <div className="as-hint">{person ? `Seller: ${loan.bank}` : `Bank / lender: ${loan.bank}`} · <span className={`as-paystatus ${payment.key}`}>{payment.label}</span></div>}
      {!loan && <div className="as-hint">No payment history recorded{a.cost ? `. Purchase cost ${rupees(a.cost)}` : ''}{a.supplier ? `, bought from ${a.supplier}` : ''}. This does not mean the asset is unpaid. Add the actual payment history.</div>}
      {can.money && !loan && !panel && (
        <div className="as-do" style={{ margin: '4px 0 0' }}>
          <button type="button" onClick={() => openFirst()}>Write payment</button>
          <button type="button" onClick={() => openFirst(true)}>Add past payment</button>
          <button type="button" onClick={openLoan}>Set seller, price or bank loan</button>
        </div>
      )}
      {panel === 'first' && firstForm()}
      {loan && !person && <div className="as-hint">
        {rupees(loan.monthly)} a month{loan.months ? ` for ${loan.months} months` : ''}{loan.firstMonth ? `, from ${monthLabel(loan.firstMonth)}` : ''}{loan.payFrom ? `, paid from ${loan.payFrom}` : ''}{prog.finished ? '. Finished.' : ''}
      </div>}
      {loan && person && <div className="as-hint">Pay any amount on any date{loan.payFrom ? `, usually from ${loan.payFrom}` : ''}.</div>}
      {loan && !person && <div className="as-facts">
        <div><span>Installments written</span><b>{prog.count}{prog.months ? ` of ${prog.months}` : ''}</b></div>
        <div><span>Paid so far</span><b>{rupees(prog.paid)}</b></div>
        {prog.left != null && <div><span>{loan.loanAmount ? 'Left of the loan' : 'Left to pay'}</span><b>{rupees(prog.left)}</b></div>}
        {prog.next && <div><span>Next installment</span><b>{monthLabel(prog.next)}</b></div>}
      </div>}
      {loan && person && <div className="as-facts">
        <div><span>Price</span><b>{rupees(loan.price)}</b></div>
        <div><span>Down payment</span><b>{prog.down ? rupees(prog.down) : 'Not written'}</b></div>
        <div><span>Paid since down payment</span><b>{rupees(prog.paid - prog.down)}{prog.count ? ` in ${prog.count} payment${prog.count === 1 ? '' : 's'}` : ''}</b></div>
        <div><span>Total paid</span><b>{rupees(prog.paid)}</b></div>
        <div><span>Recorded balance</span><b>{rupees(prog.left)}</b></div>
      </div>}
      {can.money && loan && !panel && (
        <div className="as-do" style={{ margin: '4px 0 0' }}>
          <button type="button" onClick={() => openPay(null)}>{person ? 'Write payment' : 'Write installment'}</button>
          <button type="button" onClick={() => openPay(null, true)}>Add past payment</button>
          {person && !prog.down && <button type="button" onClick={() => { openPay(null); setP(x => ({ ...x, kind: 'down' })); }}>Write down payment</button>}
          <button type="button" onClick={openLoan}>{person ? 'Change seller or price' : 'Change loan details'}</button>
        </div>
      )}
      {!can.money && <div className="as-hint">Payments are written by Accounts and the Super Admin.</div>}

      {panel === 'loan' && (
        <div className="as-panel" style={{ marginTop: 12 }}>
          <h3>{loan ? (person ? 'Change seller or price' : 'Change loan details') : 'Seller and price'}</h3>
          {(!loan || !list.length) && <div className="fgp" style={{ marginBottom: 12 }}><span className="flab">Paid to</span>
            <Seg label="Paid to" options={['Bank / finance company', 'Seller / supplier']} value={formPerson ? 'Seller / supplier' : 'Bank / finance company'} onPick={v => set('kind', v === 'Seller / supplier' ? 'person' : 'bank')} /></div>}
          {!formPerson && <>
            <div className="fg fg3">
              <Field label="Bank or company *"><input className="fc" value={p.bank} onChange={e => set('bank', e.target.value)} placeholder="Meezan Bank" autoFocus /></Field>
              <Field label="Monthly installment, Rs *"><input className="fc" type="number" inputMode="numeric" min="1" value={p.monthly} onChange={e => set('monthly', e.target.value)} /></Field>
              <Field label="Number of installments"><input className="fc" type="number" inputMode="numeric" min="0" value={p.months} onChange={e => set('months', e.target.value)} placeholder="36" /></Field>
            </div>
            <div className="fg fg3" style={{ marginTop: 12 }}>
              <Field label="First installment month"><input className="fc" type="month" value={p.firstMonth} onChange={e => set('firstMonth', e.target.value)} /></Field>
              <Field label="Loan amount, Rs"><input className="fc" type="number" inputMode="numeric" min="0" value={p.loanAmount} onChange={e => set('loanAmount', e.target.value)} /></Field>
              <Field label="Usually paid from"><input className="fc" value={p.payFrom} onChange={e => set('payFrom', e.target.value)} placeholder="Bank account" /></Field>
            </div>
          </>}
          {formPerson && <>
            <div className="fg fg3">
              <Field label="Seller's name *"><input className="fc" value={p.bank} onChange={e => set('bank', e.target.value)} placeholder="Person, shop or company" autoFocus /></Field>
              <Field label="Full price, Rs *"><input className="fc" type="number" inputMode="numeric" min="1" value={p.price} onChange={e => set('price', e.target.value)} /></Field>
              <Field label="Usually paid from"><input className="fc" value={p.payFrom} onChange={e => set('payFrom', e.target.value)} placeholder="Cash or bank account" /></Field>
            </div>
            {!loan && <div className="sec" style={{ marginTop: 12 }}>
              <div className="sec-t">Down payment, if one was paid</div>
              <div className="fg fg3">
                <Field label="Down payment, Rs"><input className="fc" type="number" inputMode="numeric" min="0" value={p.down.amount} onChange={e => setDown('amount', e.target.value)} /></Field>
                <Field label="Paid on"><input className="fc" type="date" max={today} value={p.down.paidOn} onChange={e => setDown('paidOn', e.target.value)} /></Field>
                <Field label="Paid from"><input className="fc" value={p.down.bank} onChange={e => setDown('bank', e.target.value)} placeholder="Cash or bank account" /></Field>
              </div>
              {recordTick(p.down.recordOnly, v => setDown('recordOnly', v))}
            </div>}
          </>}
          <div style={{ marginTop: 12 }}><Field label="Notes"><input className="fc" value={p.notes} onChange={e => set('notes', e.target.value)} /></Field></div>
          {loan && <label className="as-tick"><input type="checkbox" checked={!!p.closed} onChange={e => set('closed', e.target.checked)} /> {person ? 'Fully paid, nothing more to pay' : 'The loan is finished, stop the monthly reminder'}</label>}
          <div className="as-hint" style={{ marginTop: 10 }}>{formPerson
            ? 'Payments to a seller have no fixed date or amount, so there is no monthly reminder. The page shows what is left of the price.'
            : 'The number of installments and the loan amount are optional. With either one, this page shows what is left to pay.'}</div>
          {foot(saveLoan)}
        </div>
      )}
      {panel === 'pay' && payForm(null)}

      {list.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="as-pay hd"><span>{person ? 'Payment' : 'Month'}</span><span>Paid on</span><span>From</span><span className="r">Amount</span></div>
          {list.map(i => (
            <div key={i.id}>
              <div className="as-pay">
                <span className="when"><b>{what(i)}</b>{i.extra && <span className="as-tag">Extra</span>}{i.recordOnly && <span className="as-tag">Recorded only</span>}{i.note && <small className="as-dim" style={{ display: 'block' }}>{i.note}</small>}</span>
                <span className="as-dim">{dayText(i.paidOn)}</span>
                <span className="as-dim">{i.bank || '—'}</span>
                <span className="r">{rupees(i.amount)}</span>
                {can.money && !panel && (
                  <span className="act" style={{ gridColumn: '1/-1', display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn b-o b-xs" onClick={() => openPay(i)}>Correct</button>
                    <button type="button" className="btn b-o b-xs" disabled={busy}
                      onClick={() => (sure === i.id ? run(() => API.deleteInstallment(a.id, i.id), 'Payment deleted', r => ({ drop: r.expenseId })) : setSure(i.id))}>
                      {sure === i.id ? (i.recordOnly ? 'Yes, delete it' : 'Yes, delete it and its Cash Flow entry') : 'Delete'}
                    </button>
                  </span>
                )}
              </div>
              {panel === `edit${i.id}` && payForm(i)}
            </div>
          ))}
        </div>
      )}
      {!panel && error && <div className="as-err" role="alert" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}

/** One asset: its facts, its history, and the few things people do with it. */
function AssetCard({ a, needs, can, people, places, onClose, onSaved, onGone, onEdit, onCopy, onCash, toast, printSlip }) {
  const today = karachiToday();
  const [events, setEvents] = useState(null);
  const [panel, setPanel] = useState('');
  const [p, setP] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sure, setSure] = useState(0);
  const load = () => API.fetchAssetHistory(a.id).then(r => setEvents(r.data || [])).catch(() => setEvents([]));
  useEffect(() => { load(); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (name, values) => { setError(''); setP(values); setPanel(panel === name ? '' : name); };
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); setError(''); };
  const run = async (work, done) => {
    setBusy(true);
    setError('');
    try { const { data } = await work(); onSaved(data); setPanel(''); toast(done); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const here = isHere(a), removed = a.isDeleted;
  const facts = [
    ['Given to', a.holder], ['Place', a.location], ['Condition', a.condition], ['Quantity', a.qty > 1 ? a.qty : ''],
    ['Bought on', dayText(a.buyDate)], ['Cost', a.cost ? rupees(a.cost) : ''], ['Bought from', a.supplier], [NUMBER[a.category] || 'Serial number', a.serial],
    ['Repairs so far', a.repairs ? rupees(a.repairs) : ''], ['Reminder', a.dueDate ? `${a.dueKind}, ${dayText(a.dueDate)}` : ''],
    [a.status, here ? '' : `${dayText(a.goneDate)}${a.goneAmount ? ` for ${rupees(a.goneAmount)}` : ''}`],
  ].filter(([, v]) => v);
  const tool = (name, label, values) => <button type="button" aria-pressed={panel === name} onClick={() => open(name, values)}>{label}</button>;
  const saveRepair = () => {
    const checked = cleanRepair(p, { today });
    if (checked.error) { setError(checked.error); return; }
    run(() => API.addAssetRepair(a.id, p), 'Repair saved');
  };
  const buttons = save => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
      {error && <span className="as-err" role="alert">{error}</span>}
      <button type="button" className="btn b-o" onClick={() => setPanel('')}>Cancel</button>
      <button type="button" className="btn b-p" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  );
  return (
    <Sheet wide title={assetNo(a.id)} onClose={onClose}>
      <div className="as-head">
        <Icon category={a.category} size={22} />
        <div style={{ minWidth: 0 }}>
          <h2>{a.name}{a.qty > 1 ? ` × ${a.qty}` : ''}</h2>
          <div className="as-dim">{[a.category, a.details].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
      <div className="as-st" style={{ marginTop: 12 }}><Status a={a} />{needs.filter(w => w.k !== 'repair').map(w => <span key={w.k} className={`as-why ${w.cls || w.k}`}>{w.t}</span>)}</div>

      <div className="as-do">
        {!removed && here && can.edit && tool('hand', 'Hand over', { holder: '', location: a.location || '', on: today })}
        {!removed && tool('repair', 'Repair or service', { detail: '', amount: '', date: today, status: here ? a.status : '' })}
        {!removed && here && can.edit && tool('gone', 'Sold or lost', { status: 'Sold', goneDate: today, goneAmount: '' })}
        {!removed && !here && can.edit && <button type="button" disabled={busy} onClick={() => run(() => API.updateAsset(a.id, { status: 'In use' }), `${a.name} is back`)}>We have it again</button>}
        {!removed && can.edit && <button type="button" onClick={() => onEdit(a)}>Edit</button>}
        {!removed && <button type="button" onClick={() => onCopy(a)}>Add one like it</button>}
        {!removed && here && a.holder && <button type="button" onClick={() => printSlip(a)}>Handover slip</button>}
        {!removed && can.remove && tool('remove', 'Remove', {})}
        {removed && <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { const { data } = await API.restoreAsset(a.id); onSaved(data); toast(`${a.name} is back in the register`); onClose(); } catch (e) { setError(e.message); setBusy(false); } }}>Put back in the register</button>}
      </div>
      {!panel && error && <div className="as-err" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {panel === 'hand' && (
        <div className="as-panel">
          <h3>Who has it now?</h3>
          <div className="fg fg3">
            <Field label="Give to"><input className="fc" list="as-people" value={p.holder} onChange={e => set('holder', e.target.value)} placeholder="Name of the person" autoFocus /></Field>
            <Field label="Place"><input className="fc" list="as-places" value={p.location} onChange={e => set('location', e.target.value)} /></Field>
            <Field label="Date"><input className="fc" type="date" max={today} value={p.on} onChange={e => set('on', e.target.value)} /></Field>
          </div>
          <Suggest id="as-people" list={people} /><Suggest id="as-places" list={places} />
          {a.holder && <button type="button" className="btn b-o" style={{ marginTop: 12 }} disabled={busy} onClick={() => run(() => API.updateAsset(a.id, { holder: '', status: 'In store', location: p.location, on: p.on }), `${a.name} is in store`)}>{a.holder} returned it, keep it in store</button>}
          {buttons(() => (p.holder.trim() ? run(() => API.updateAsset(a.id, { holder: p.holder, location: p.location, on: p.on, ...(a.status === 'In store' && { status: 'In use' }) }), `${a.name} given to ${p.holder.trim()}`) : setError('Write who gets it')))}
        </div>
      )}
      {panel === 'repair' && (
        <div className="as-panel">
          <h3>Repair or service</h3>
          <div className="fg fg3">
            <Field label="What was done *"><input className="fc" value={p.detail} onChange={e => set('detail', e.target.value)} placeholder="New battery" autoFocus /></Field>
            <Field label="Cost, Rs"><input className="fc" type="number" inputMode="numeric" min="0" value={p.amount} onChange={e => set('amount', e.target.value)} /></Field>
            <Field label="Date"><input className="fc" type="date" max={today} value={p.date} onChange={e => set('date', e.target.value)} /></Field>
          </div>
          {here && <div style={{ marginTop: 12 }}><Seg label="Status after this" options={HERE} value={p.status} onPick={v => set('status', v)} /></div>}
          <div className="as-hint" style={{ marginTop: 10 }}>This is a record only. Write the payment in Cash Flow as usual.</div>
          {buttons(saveRepair)}
        </div>
      )}
      {panel === 'gone' && (
        <div className="as-panel">
          <h3>PGT does not have it any more</h3>
          <Seg label="What happened" options={GONE} value={p.status} onPick={v => set('status', v)} />
          <div className="fg fg2" style={{ marginTop: 12 }}>
            <Field label="Date"><input className="fc" type="date" max={today} value={p.goneDate} onChange={e => set('goneDate', e.target.value)} /></Field>
            {p.status !== 'Lost' && <Field label="Money received, Rs"><input className="fc" type="number" inputMode="numeric" min="0" value={p.goneAmount} onChange={e => set('goneAmount', e.target.value)} /></Field>}
          </div>
          <div className="as-hint" style={{ marginTop: 10 }}>The record stays. It is only left out of the totals.</div>
          {buttons(() => run(() => API.updateAsset(a.id, p), `${a.name}: ${p.status.toLowerCase()}`))}
        </div>
      )}
      {panel === 'remove' && (
        <div className="as-panel">
          <h3>Remove this record?</h3>
          <div className="as-hint">Use this only for a record made by mistake. If it was sold or lost, choose “Sold or lost” instead. You can put it back later from “Removed”.</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            {error && <span className="as-err" role="alert">{error}</span>}
            <button type="button" className="btn b-o" onClick={() => setPanel('')}>Cancel</button>
            <button type="button" className="btn b-r" disabled={busy} onClick={async () => { setBusy(true); try { await API.removeAsset(a.id); onGone(a.id); toast(`${a.name} removed`); onClose(); } catch (e) { setError(e.message); setBusy(false); } }}>Remove</button>
          </div>
        </div>
      )}

      {facts.length > 0 && <div className="as-facts">{facts.map(([l, v]) => <div key={l}><span>{l}</span><b>{v}</b></div>)}</div>}
      {a.notes && <p className="as-hint" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{a.notes}</p>}
      {!removed && <LoanSection key={a.id} a={a} can={can} today={today} onSaved={onSaved} onCash={onCash} toast={toast} reload={load} />}

      <div className="as-hist">
        <h3>History</h3>
        {!events && <div className="as-hint">Loading…</div>}
        {events?.map(e => (
          <div key={e.id} className={`as-ev ${e.kind}`}>
            <div><p>{e.detail}</p><span className="as-dim">{[dayText(e.date), e.byName].filter(Boolean).join(' · ')}</span></div>
            <div style={{ textAlign: 'right' }}>
              {e.amount > 0 && <b>{rupees(e.amount)}</b>}
              {e.kind === 'repair' && can.edit && !removed && <div><button type="button" className="btn b-o b-xs" disabled={busy} onClick={() => (sure === e.id ? run(() => API.deleteAssetRepair(a.id, e.id), 'Repair deleted') : setSure(e.id))}>{sure === e.id ? 'Yes, delete' : 'Delete'}</button></div>}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

export default function AssetsPage({ book, setBook, can, toast, printList, printSlip, saveExcel, onCash = () => {} }) {
  const { data: assets, people, within } = book;
  const today = karachiToday();
  const [q, setQ] = useState('');
  const [show, setShow] = useState('here');
  const [cat, setCat] = useState('');
  const [place, setPlace] = useState('');
  const [holder, setHolder] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [removed, setRemoved] = useState([]);

  const needs = useMemo(() => new Map(assets.map(a => [a.id, assetNeeds(a, { today, within })])), [assets, today, within]);
  const totals = useMemo(() => assetTotals(assets), [assets]);
  const uniq = k => [...new Set(assets.map(a => a[k]).filter(Boolean))].sort((x, y) => x.localeCompare(y));
  const places = [...new Set([...uniq('location'), 'Sahiwal office', 'Karachi office'])];
  const names = [...new Set([...people, ...uniq('holder')])].sort((x, y) => x.localeCompare(y));
  const own = uniq('category').filter(c => !ASSET_CATEGORIES.includes(c));
  const types = [...ASSET_CATEGORIES.slice(0, -1), ...own, 'Other'];
  const needing = assets.filter(a => needs.get(a.id).length);
  const count = name => totals.byStatus.find(s => s.name === name).items;

  useEffect(() => { if (show === 'removed') API.fetchRemovedAssets().then(r => setRemoved(r.data || [])).catch(e => toast(`Error: ${e.message}`)); }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  const inShow = {
    here: isHere, use: a => a.status === 'In use', store: a => a.status === 'In store', repair: a => a.status === 'Under repair',
    needs: a => needs.get(a.id)?.length, gone: a => !isHere(a), removed: () => true,
  }[show];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (show === 'removed' ? removed : assets).filter(a => inShow(a) && (!cat || a.category === cat) && (!place || a.location === place) && (!holder || a.holder === holder)
    && (!paymentFilter || assetPaymentSummary(a).key === paymentFilter)
    && words.every(w => `${assetNo(a.id)} ${a.name} ${a.details || ''} ${a.serial || ''} ${a.category} ${a.holder || ''} ${a.location || ''} ${a.notes || ''}`.toLowerCase().includes(w)));
  const hasList = assets.length > 0 || show === 'removed';
  const paymentLabels = { unrecorded: 'History not recorded', pending: 'Open payment plan', complete: 'Fully paid / closed', review: 'Needs reconciliation' };
  const paymentTotals = assetPaymentTotals(list);
  const filtered = q || show !== 'here' || cat || place || holder || paymentFilter;
  const clear = () => { setQ(''); setShow('here'); setCat(''); setPlace(''); setHolder(''); setPaymentFilter(''); };
  const scope = [show !== 'here' && SHOW[show], cat, place && `Place: ${place}`, holder && `Given to: ${holder}`, q && `Search: ${q}`, paymentFilter && paymentLabels[paymentFilter]].filter(Boolean).join(' · ');
  const inView = assetTotals(list);

  const saved = row => {
    setBook(b => ({ ...b, data: b.data.some(a => a.id === row.id) ? b.data.map(a => (a.id === row.id ? row : a)) : [row, ...b.data].sort((x, y) => y.id - x.id) }));
    setRemoved(r => r.filter(a => a.id !== row.id));
  };
  const opened = openId && (assets.find(a => a.id === openId) || removed.find(a => a.id === openId));
  const tile = (key, label, n, warn) => (
    <button type="button" className={warn && n ? 'warn' : ''} aria-pressed={show === key} onClick={() => setShow(show === key ? 'here' : key)}><b>{n}</b><span>{label}</span></button>
  );

  return (
    <div className="as">
      <style>{CSS}</style>
      <section className="as-hero">
        <div className="as-top">
          <div>
            <div className="as-lab">Things PGT owns</div>
            <div className="as-big">{totals.items.toLocaleString('en-PK')} {totals.items === 1 ? 'item' : 'items'}</div>
            <div className="as-sub">{totals.items ? `Bought for ${rupees(totals.cost)}${totals.repairs ? `, repairs ${rupees(totals.repairs)}` : ''}` : 'Vehicles hired from vendors are not listed here.'}</div>
          </div>
          <div className="as-act">
            <button type="button" className="go" onClick={() => setForm({})}>+ Add asset</button>
            {assets.length > 0 && show !== 'removed' && <button type="button" onClick={() => printList(list, scope, holder)}>Print list</button>}
            {assets.length > 0 && show !== 'removed' && <button type="button" onClick={() => saveExcel(list, scope)}>Excel</button>}
          </div>
        </div>
        {assets.length > 0 && (
          <div className="as-tiles">
            {tile('use', 'In use', count('In use'))}
            {tile('store', 'In store', count('In store'))}
            {tile('repair', 'Under repair', count('Under repair'), true)}
            {tile('needs', 'Need attention', needing.length, true)}
          </div>
        )}
      </section>

      {hasList && (
        <>
          <div className="as-chips" role="group" aria-label="Type of asset">
            <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>All types</button>
            {totals.byCategory.map(c => <button key={c.name} type="button" aria-pressed={cat === c.name} onClick={() => setCat(cat === c.name ? '' : c.name)}>{c.name}<i>{c.items}</i></button>)}
          </div>
          <div className="as-bar">
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, number, person" aria-label="Search assets" />
            <select aria-label="Show" value={show} onChange={e => setShow(e.target.value)}>{Object.entries(SHOW).filter(([k]) => k !== 'removed' || can.remove).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select aria-label="Given to" value={holder} onChange={e => setHolder(e.target.value)}><option value="">All people</option>{uniq('holder').map(h => <option key={h}>{h}</option>)}</select>
            <select aria-label="Place" value={place} onChange={e => setPlace(e.target.value)}><option value="">All places</option>{uniq('location').map(h => <option key={h}>{h}</option>)}</select>
            <select aria-label="Payment status" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}><option value="">All payment statuses</option>{Object.entries(paymentLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>
            {filtered && <button type="button" className="btn b-o" onClick={clear}>Clear</button>}
          </div>
        </>
      )}

      {hasList && <section className="as-payment-summary" aria-label="Purchase payment summary">
        <div><span>Payments recorded</span><b>{paymentTotals.recorded ? rupees(paymentTotals.paid) : '—'}</b></div>
        <div><span>Known recorded balance ({paymentTotals.knownCount} assets)</span><b>{paymentTotals.knownCount ? rupees(paymentTotals.knownLeft) : '—'}</b></div>
        <div><span>Without payment history</span><b>{paymentTotals.unrecorded} of {paymentTotals.records} assets</b></div>
      </section>}
      <div className="as-list">
        {!hasList ? (
          <div className="as-none">
            <div style={{ display: 'grid', placeItems: 'center' }}><Icon category="Other" size={24} /></div>
            <h3>No assets recorded yet</h3>
            <p>Add the things PGT has bought: computers, phones, furniture, the generator. Start with one of these, or press Add asset.</p>
            <div className="as-quick">{QUICK.map(x => <button key={x.name} type="button" onClick={() => setForm(x)}>+ {x.name}</button>)}</div>
            {can.remove && <button type="button" className="btn b-o b-sm" style={{ marginTop: 18 }} onClick={() => setShow('removed')}>Show removed records</button>}
          </div>
        ) : (
          <>
            <div className="as-hd"><span /><span>Asset</span><span>Given to</span><span>Cost</span><span>Purchase payments</span><span>Status</span></div>
            {list.map(a => { const pay = assetPaymentSummary(a); return (
              <button key={a.id} type="button" className="as-row" onClick={() => setOpenId(a.id)}>
                <Icon category={a.category} />
                <span className="main"><b>{a.name}{a.qty > 1 ? ` × ${a.qty}` : ''}</b><small>{[assetNo(a.id), a.details, a.serial].filter(Boolean).join(' · ')}</small></span>
                <span className="who"><b className={a.holder || a.location ? '' : 'nil'}>{a.holder || a.location || '—'}</b>{a.holder && a.location && <small>{a.location}</small>}</span>
                <span className="cost"><b className={a.cost ? '' : 'nil'}>{a.cost ? rupees(a.cost) : '—'}</b>{a.buyDate && <small>{dayText(a.buyDate)}</small>}</span>
                <span className="payment"><b className={`as-paystatus ${pay.key}`}>{pay.label}</b>{pay.paid != null && <small>Paid {rupees(pay.paid)}{pay.left != null ? ` · Balance ${rupees(pay.left)}` : ' · Balance not specified'}</small>}</span>
                <span className="as-st"><Status a={a} />{(needs.get(a.id) || []).filter(w => w.k !== 'repair').map(w => <span key={w.k} className={`as-why ${w.cls || w.k}`}>{w.t}</span>)}</span>
              </button>
            ); })}
            {!list.length && <div className="as-none"><p>{show === 'removed' ? 'Nothing has been removed.' : 'Nothing matches this filter.'}</p><button type="button" className="btn b-o" onClick={clear}>Show everything</button></div>}
          </>
        )}
      </div>
      {filtered && list.length > 0 && show !== 'gone' && show !== 'removed' && <div className="as-dim" style={{ padding: '10px 4px' }}>{inView.items} {inView.items === 1 ? 'item' : 'items'} in this list, bought for {rupees(inView.cost)}</div>}

      {opened && !form && (
        <AssetCard key={opened.id} a={opened} needs={needs.get(opened.id) || []} can={can} people={names} places={places} onClose={() => setOpenId(null)} onSaved={saved} onCash={onCash} toast={toast} printSlip={printSlip}
          onGone={id => setBook(b => ({ ...b, data: b.data.filter(a => a.id !== id) }))}
          onEdit={setForm}
          onCopy={a => { setOpenId(null); const { id, serial, holder: h, repairs, notes, loan, installments, installmentsPaid, ...same } = a; setForm({ ...same, status: 'In use', condition: 'Good', goneDate: '', goneAmount: '' }); }} />
      )}
      {form && <AssetForm start={form} people={names} places={places} types={types} onClose={() => setForm(null)} onSaved={saved} toast={toast} />}
    </div>
  );
}
