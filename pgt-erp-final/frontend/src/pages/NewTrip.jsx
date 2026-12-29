import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as API from '../api.js';
import { WHT_RATES, whtRateOn } from '../lib/tax.js';
import { isLowMarginTrip } from '../lib/insights.js';
import {
  addDays, alreadyStored, amountProblem, blankLine, byUse, clientGst, clientJobs, clientsByUse, confirmed, isWritten, jobOfTrip,
  knownPlates, lastDriver, num, readList, sameWords, shortNames, tidyPlate, usualBoxes, usualSpelling, workOut,
} from '../lib/quickTrip.js';
import { TRIP_WORDS, dayName, keepTripLang, readTripLang, urduLetters } from '../lib/tripWords.js';

// The easy trip form: which client, which job, then vehicle numbers and weights.
// It saves through the same server call as the full form, one trip at a time, so no amount is worked out differently.

const PROVINCES = ['Punjab', 'Karachi', 'Sindh', 'KPK', 'Balochistan', 'AJK', 'Other'];
const STATUSES = ['Booked', 'In Transit', 'Delivered'];
const NEW = '\u0001new'; // "write a new one" in a list of choices
const karachiToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const money = n => Math.round(Number(n) || 0).toLocaleString('en-PK');
/** Gives a stalled connection half a minute. After that the line is treated as not answered, and Save can be pressed again. */
const halfMinute = async work => {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  try { return await work(stop.signal); } finally { clearTimeout(timer); }
};
const without = (list, ...codes) => list.filter(c => !codes.includes(c));
const typed = n => (n ? String(n) : '');

// Lines that are not saved yet stay on this computer for three days, so a power cut or a closed window loses nothing.
const draftKey = userId => `pgt_new_trip_${userId || ''}`;
const readDraft = userId => {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(userId)));
    return d?.v === 1 && d.s?.rows?.some(isWritten) && Date.now() - d.at < 3 * 864e5 ? d.s : null;
  } catch { return null; }
};
const keepDraft = (userId, s) => {
  try {
    if (s.rows.some(isWritten)) localStorage.setItem(draftKey(userId), JSON.stringify({ v: 1, at: Date.now(), s }));
    else localStorage.removeItem(draftKey(userId));
  } catch { /* private window */ }
};

const CSS = `
.nt-ov{position:fixed;inset:0;z-index:200;background:#00000070;display:flex;justify-content:center;align-items:center;padding:18px;backdrop-filter:blur(2px)}
.nt{width:100%;max-width:1080px;height:min(820px,calc(100vh - 36px));height:min(820px,calc(100dvh - 36px));display:flex;flex-direction:column;border-radius:22px;overflow:hidden;background:#fff;color:#0F1B33;font:400 16px/1.45 'DM Sans','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif;box-shadow:0 30px 70px -30px #0D1A3380}
.nt:focus{outline:none}
.nt h1,.nt h2,.nt .hd{font-family:'Sora','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif;font-weight:700}
.nt-top{background:#0D1A33;color:#fff;padding:10px 20px;display:flex;align-items:center;gap:9px}
.nt-top h1{flex:1;font-size:21px;line-height:1.3}
.nt-top button{min-width:46px;min-height:44px;padding:0 16px;border:1.5px solid #ffffff66;border-radius:12px;background:transparent;color:#fff;font-size:15.5px;font-weight:600;cursor:pointer}
.nt-top button:hover{background:#ffffff1a}
.nt-top .x{padding:0;font-size:22px;line-height:1}
.nt fieldset{flex:1;min-height:0;min-width:0;border:0;display:flex;flex-direction:column}
.nt-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:grid;grid-template-columns:minmax(0,1fr) 310px}
.nt-main{min-width:0;padding:4px 20px 22px}
.nt-side{background:#F2F5FA;border-inline-start:1px solid #DDE4EE}
.nt-stick{position:sticky;top:0;padding:20px;display:flex;flex-direction:column;gap:14px}
.nt-foot{display:none}
.nt-step{padding:16px 0;border-bottom:1px solid #DDE4EE;display:flex;flex-direction:column;gap:14px}
.nt-step:last-child{border-bottom:0}
.nt-head{display:flex;align-items:center;gap:13px}
.nt-head h2{font-size:20px;line-height:1.35}
.nt-head h2.off{color:#66758C}
.nt-grow{flex:1;min-width:0}
.nt-name{display:block;font-size:19px;line-height:1.35;overflow-wrap:anywhere}
.nt-dot{flex-shrink:0;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#E6EBF3;color:#5B6B84;font:700 16px 'Sora',sans-serif}
.nt-dot.on{background:#FFB020;color:#1B1300}.nt-dot.done{background:#0B6B50;color:#fff}
.nt-lab{display:block;font-size:14px;color:#4C5C75}
.nt-soft{font-size:15px;color:#33435E;line-height:1.45}
.nt-b{min-height:46px;padding:0 17px;border:1.5px solid #B6C2D4;border-radius:13px;background:#fff;color:#1B2A4A;font-size:15.5px;font-weight:600;cursor:pointer}
.nt-b:hover{border-color:#1B2A4A}
.nt-b.big{min-height:54px;padding:8px 17px;font-size:16px;text-align:start;overflow-wrap:anywhere}
.nt-b.dark{background:#1B2A4A;border-color:#1B2A4A;color:#fff;font-weight:700;padding:0 24px}
.nt-b.more{padding:0}
.nt-b.has{border-color:#D98E00;background:#FFF1D6}
.nt-start{align-self:flex-start}
.nt-again{text-align:start;padding:13px 18px;border:2px solid #FFB020;border-radius:16px;background:#FFF7E6;color:#0F1B33;display:flex;flex-direction:column;gap:2px;cursor:pointer}
.nt-again:hover{background:#FFF1D6}
.nt-again small{font-size:14.5px;font-weight:600;color:#6B4700}.nt-again strong{font-size:18px}.nt-again span{font-size:15px;color:#33435E}
.nt-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(145px,30%),1fr));gap:9px}
.nt-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr));gap:10px}
.nt-job{text-align:start;padding:13px 16px;border:2px solid #C9D3E1;border-radius:16px;background:#fff;color:#0F1B33;display:flex;flex-direction:column;gap:3px;cursor:pointer;overflow-wrap:anywhere}
.nt-job:hover{border-color:#1B2A4A}
.nt-job strong{font-size:17px}.nt-job span{font-size:14.5px;color:#33435E}
.nt-job.new{border-style:dashed;border-color:#8A99AF;align-items:center;justify-content:center;min-height:66px;font-size:16px;font-weight:600;color:#1B2A4A}
.nt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:14px;align-items:start}
.nt-box{display:flex;flex-direction:column;gap:6px;font-size:14px;color:#4C5C75;min-width:0}
.nt-box b{color:#0F1B33;font-size:14.5px}
.nt-in{width:100%;height:50px;border:1.5px solid #B6C2D4;border-radius:13px;background:#fff;color:#0F1B33;font-size:18px;font-weight:600;padding:0 13px;outline:none;min-width:0}
.nt-in::placeholder{color:#66758C;font-weight:400}
.nt-in[list]::-webkit-calendar-picker-indicator{display:none!important}
.nt-in:focus,.nt button:focus-visible,.nt textarea:focus{outline:3px solid #FFB020;outline-offset:1px;border-color:#1B2A4A}
select.nt-in{font-size:16.5px;padding:0 9px}
textarea.nt-in{height:150px;padding:11px 13px;font-size:16px;font-weight:500;line-height:1.5;resize:vertical}
.nt-seg{display:flex;min-height:46px;border:1.5px solid #B6C2D4;border-radius:13px;overflow:hidden;background:#fff}
.nt-seg.faded{opacity:.5}
.nt-seg button{flex:1 1 auto;border:0;padding:0 7px;background:transparent;color:#1B2A4A;font-size:14.5px;font-weight:600;cursor:pointer}
.nt-seg button+button{border-inline-start:1px solid #DDE4EE}
.nt-seg button[aria-pressed=true]{background:#1B2A4A;color:#fff}
.nt-rates{text-align:start;padding:12px 16px;border:1.5px solid #D5DEEA;border-radius:14px;background:#F2F5FA;color:#0F1B33;display:flex;flex-wrap:wrap;align-items:center;gap:8px 22px;cursor:pointer}
.nt-rates:hover{border-color:#1B2A4A}
.nt-rates>span>small{display:block;font-size:13.5px;color:#4C5C75}.nt-rates>span>strong{font-size:16px}
.nt-rates>em{margin-inline-start:auto;font-style:normal;font-size:15px;font-weight:700;color:#1D4ED8;text-decoration:underline;text-underline-offset:3px}
.nt-panel{padding:16px;border-radius:16px;background:#F2F5FA;display:flex;flex-direction:column;gap:15px}
.nt-row{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,3fr) 74px;gap:9px}
.nt-line{display:flex;flex-direction:column;gap:9px}
.nt-list{display:flex;flex-direction:column;gap:9px}
.nt-say{display:flex;flex-wrap:wrap;align-items:center;gap:8px 11px;font-size:15.5px;font-weight:700;line-height:1.4;color:#A11D26}
.nt-say.ask{color:#7A4A00}
.nt-say .nt-b{min-height:44px;font-size:15px}
.nt-tick{display:flex;align-items:center;gap:10px;min-height:44px;font-size:15.5px;color:#0F1B33;cursor:pointer}
.nt-tick input{width:20px;height:20px;accent-color:#1B2A4A}
.nt-note{margin-top:16px;padding:13px 16px;border-radius:14px;background:#E2F5EC;color:#075E46;font-weight:700;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.nt-note>span{flex:1 1 260px}
.nt-note.bad{background:#FDECEC;color:#8E1820}.nt-note.keep{background:#FFF1D6;color:#6B4700}
.nt-guide{display:flex;flex-direction:column;gap:12px;line-height:1.5;color:#33435E}.nt-guide .hd{font-size:18px;color:#0F1B33}
.nt-count{font-size:23px;line-height:1.3}
.nt-sum{display:flex;flex-direction:column;gap:9px;padding-bottom:14px;border-bottom:2px dashed #B6C2D4}
.nt-sum div{display:flex;justify-content:space-between;gap:12px;font-size:15.5px;color:#33435E}
.nt-sum strong{white-space:nowrap;color:#0F1B33;font-variant-numeric:tabular-nums}.nt-sum .good{color:#0B6B50}.nt-sum .bad{color:#A11D26}
.nt-save{min-height:60px;border:0;border-radius:16px;background:#FFB020;color:#1B1300;font-size:19px;font-weight:700;cursor:pointer;padding:0 14px;width:100%}
.nt-save:hover{background:#FFC24D}
.nt-save[aria-disabled=true]{background:#D5DDE8;color:#4C5C75;cursor:default}
@media(max-width:860px){
  .nt-ov{padding:0;align-items:stretch}
  .nt{height:100vh;height:100dvh;max-width:none;border-radius:0}
  .nt-top{padding:8px 12px;gap:7px}.nt-top h1{font-size:19px}.nt-top button{padding:0 11px;font-size:14.5px}
  .nt-body{display:block}
  .nt-main{padding:2px 14px 18px}
  .nt-side{border:0;border-top:1px solid #DDE4EE}
  .nt-stick{position:static;padding:18px 14px 22px}
  .nt-stick .nt-save,.nt-guide.done{display:none}
  .nt-foot{display:block;padding:9px 14px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #DDE4EE}
  .nt-foot small{display:block;text-align:center;font-size:13.5px;color:#33435E;margin-bottom:6px}
  .nt-foot .nt-save{min-height:54px;font-size:18px}
  .nt-row{gap:7px}.nt-in{padding:0 11px}
}
@media(max-width:420px){.nt-picks{grid-template-columns:1fr 1fr}.nt-b.big{padding:8px 13px;font-size:15.5px}}
`;

const Dot = ({ n, on, done }) => (
  <span className={`nt-dot${done ? ' done' : on ? ' on' : ''}`}>
    {done ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : n}
  </span>
);

const Seg = ({ label, options, value, onPick, faded }) => (
  <div role="group" aria-label={label} className={`nt-seg${faded ? ' faded' : ''}`}>
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>)}
  </div>
);

/** An amount: 345,000 while you look at it, 345000 while you write it. Going into the box selects it, so the new amount replaces the old one. */
function Amount({ value, onChange, ...rest }) {
  const [writing, setWriting] = useState(false);
  const box = useRef(null);
  const entered = useRef(false);
  const n = num(value);
  useLayoutEffect(() => { if (writing) box.current?.select(); }, [writing]);
  return (
    <input {...rest} ref={box} className="nt-in" dir="ltr" inputMode="decimal" autoComplete="off" value={writing || !n ? value : n.toLocaleString('en-PK')}
      onFocus={() => { entered.current = true; setWriting(true); }} onBlur={() => { entered.current = false; setWriting(false); }}
      onClick={() => { if (entered.current) box.current.select(); entered.current = false; }} onChange={e => { entered.current = false; onChange(e.target.value); }} />
  );
}

export default function NewTrip({ clients, vendors, vehicles, trips, staff = [], goods = [], types = [], routes = [], copy = null, userId, canAdd, toast, onClose, onFull, onSaved, onDone, addClient, addVendor }) {
  const today = karachiToday();
  const [lang, setLang] = useState(readTripLang);
  const w = TRIP_WORDS[lang];
  const day = d => dayName(d, lang);
  const rs = v => w.rs(money(v));

  /** The form with this client and job, and the amounts of the job's last trip. */
  const chosen = (client, j) => ({
    client, job: { route: j.route, product: j.product, vtype: j.vtype, province: j.province, broker: j.broker, was: j.was || null, weight: j.weight || 0, gst: j.gst || '', date: j.date || '' },
    uc: j.uc, rc: typed(j.rc), uv: j.uv, rv: typed(j.rv), m: typed(j.m), ok: [], ...clientGst(clients.find(c => c.name === client)),
  });
  const empty = () => ({ client: '', job: null, uc: 'perTon', rc: '', uv: 'perTon', rv: '', m: '', gst: '0', ded: false, wht: String(whtRateOn(today)), whtPicked: false, date: today, status: 'Booked', rows: [blankLine(1)], ok: [] });
  const fromCopy = () => {
    if (!copy || !clients.some(c => c.name === copy.client)) return empty();
    const job = jobOfTrip(copy, trips, vendors);
    return job.broker ? { ...empty(), ...chosen(copy.client, job) } : { ...empty(), client: copy.client };
  };
  const [first] = useState(() => { const old = readDraft(userId); return { s: old || fromCopy(), old: !!old }; });
  const [s, setS] = useState(first.s);
  const [note, setNote] = useState(first.old ? { kind: 'keep' } : null);
  const [panel, setPanel] = useState(!first.old && !!first.s.job); // a copied trip opens with its amounts in view
  const [writing, setWriting] = useState(null); // the boxes of a new job
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const [allJobs, setAllJobs] = useState(false);
  const [open, setOpen] = useState(0); // the line whose More is open
  const [here, setHere] = useState({ id: 0, box: '' }); // the line and box being written now: nothing is said about them yet
  const [pasting, setPasting] = useState(null);
  const [busy, setBusy] = useState(null);
  const lineId = useRef(Math.max(...first.s.rows.map(r => r.id)));
  const root = useRef(null);
  const leaving = useRef(null); // the job before Change was pressed: a new job starts from it, because often only the vendor differs
  const newLine = (more = {}) => ({ ...blankLine(lineId.current += 1), ...more });
  const put = p => setS(o => ({ ...o, ...p }));

  useEffect(() => { keepDraft(userId, s); }, [s, userId]);
  useEffect(() => { root.current?.focus(); }, []);
  useEffect(() => { // typing a letter while the clients are shown goes straight into the name box
    if (s.client) return undefined;
    const go = e => { if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing()) root.current?.querySelector('[data-area="find"] input')?.focus(); };
    window.addEventListener('keydown', go);
    return () => window.removeEventListener('keydown', go);
  }, [s.client]);
  useEffect(() => { urduLetters(lang); }, [lang]);

  const known = useMemo(() => knownPlates(vehicles, trips), [vehicles, trips]);
  const names = useMemo(() => shortNames(clients), [clients]);
  const byBusy = useMemo(() => clientsByUse(clients, trips, today), [clients, trips, today]);
  const jobs = useMemo(() => clientJobs(trips, s.client, vendors, 24), [trips, s.client, vendors]);
  const boxes = useMemo(() => usualBoxes(trips, s.client), [trips, s.client]);
  const last = useMemo(() => {
    const t = trips.reduce((a, b) => (!a || Number(b.id) > Number(a.id) ? b : a), null);
    return t && t.route && clients.some(c => c.name === t.client) && vendors.some(v => v.name === t.broker) ? t : null;
  }, [trips, clients, vendors]);
  const lists = useMemo(() => ({
    goods: byUse(trips, 'product', goods), types: byUse(trips, 'vtype', types), routes: byUse(trips, 'route', routes),
    vendors: byUse(trips.filter(t => vendors.some(v => v.name === t.broker)), 'broker', vendors.map(v => v.name)),
  }), [trips, vendors, goods, types, routes]);
  const people = useMemo(() => {
    const active = staff.filter(p => p.status === 'Active');
    const one = n => active.filter(p => p.name === n).length === 1;
    return new Map(active.map(p => [one(p.name) ? p.name : `${p.name} (${p.id})`, p]));
  }, [staff]);
  const suggestions = useMemo(() => [['nt-plates', [...known.values()].map(p => p.reg)], ['nt-routes', lists.routes], ['nt-people', [...people.keys()]]]
    .map(([id, list]) => <datalist key={id} id={id}>{list.map(v => <option key={v} value={v} />)}</datalist>), [known, lists, people]);
  const { lines, ready, waiting, total } = useMemo(() => workOut(s, trips, known), [s, trips, known]);

  const wrongC = s.job ? amountProblem(s, 'c') : null;
  const wrongV = s.job ? amountProblem(s, 'v') : null;
  const losing = !!total?.loss && !s.ok.includes('loss');
  const stopped = !!(wrongC || wrongV || losing);
  const missing = { rc: num(s.rc) <= 0 && !s.ok.includes('noC'), rv: num(s.rv) <= 0 && !s.ok.includes('noV') };
  const priced = !missing.rc && !missing.rv;

  // ── Moving through the form ─────────────────────────────
  const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName); // never take the cursor away from someone who is writing
  const focusOn = sel => setTimeout(() => { if (!typing() && window.matchMedia('(pointer:fine)').matches) root.current?.querySelector(sel)?.focus(); }, 30);
  const toVehicles = () => setTimeout(() => {
    if (!window.matchMedia('(pointer:fine)').matches) { root.current?.querySelector('[data-step="3"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    const all = [...(root.current?.querySelectorAll('input[data-box=v]') || [])];
    if (!typing()) (all.find(b => !b.value) || all[0])?.focus();
  }, 30);
  /** Enter goes to the next box, and from the last one onwards. */
  const onEnter = e => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    e.preventDefault();
    const area = e.target.closest('[data-area]');
    if (!area) return;
    if (area.dataset.area === 'find') { if (find.trim() && found.length) pickClient(found[0].name); return; }
    if (area.dataset.area === 'lines' && e.target.dataset.box === 'v' && !e.target.value.trim() && ready.length) { root.current.querySelector('.nt-save')?.focus(); return; }
    const list = [...area.querySelectorAll('input:not([type=checkbox]),select')];
    const to = list[list.indexOf(e.target) + 1];
    if (to) to.focus(); else if (area.dataset.area === 'money') donePanel();
  };

  // ── 1. Client ───────────────────────────────────────────
  const looking = sameWords(find);
  const found = looking ? byBusy.filter(c => sameWords(c.name).includes(looking)) : byBusy;

  const pickJob = (client, j, look = !j.steady || !j.rc || !j.rv) => {
    if (!j.broker) { put({ client, job: null, ...clientGst(clients.find(c => c.name === client)) }); openWriting(client, j); return; } // its vendor was removed
    put(chosen(client, j));
    setWriting(null); setPanel(look); setNote(null); setFind(''); setAll(false); setAllJobs(false); leaving.current = null;
    if (look) focusOn('[data-area="money"] input'); else toVehicles();
  };
  const pickClient = client => {
    const list = clientJobs(trips, client, vendors);
    setFind(''); setAll(false); setAllJobs(false); setNote(null); leaving.current = null;
    if (list[0]?.only) { pickJob(client, list[0]); return; }
    put({ client, job: null, ok: [], ...clientGst(clients.find(c => c.name === client)) });
    setPanel(false);
    if (list.length) setWriting(null); else openWriting(client, null);
  };
  const newClient = async () => {
    setBusy({ i: 1, n: 1 });
    try { const c = await addClient(find.trim().replace(/\s+/g, ' ')); put({ client: c.name, job: null, ok: [], ...clientGst(c) }); setFind(''); openWriting(c.name, null); }
    catch (e) { setNote({ kind: 'bad', text: e.message }); }
    finally { setBusy(null); }
  };

  // ── 2. Job ──────────────────────────────────────────────
  const openWriting = (client, like) => {
    const j = like || clientJobs(trips, client, vendors, 1)[0] || null;
    setPanel(false);
    setWriting({ route: like ? like.route : '', product: j?.product || '', newProduct: '', vtype: j?.vtype || lists.types[0] || '', newType: '', broker: like ? like.broker : j?.broker || '', newBroker: '', province: j?.province || 'Punjab', uc: j?.uc || 'perTon', uv: j?.uv || 'perTon', error: '' });
    focusOn('[data-area="job"] input');
  };
  const doneWriting = async () => {
    const d = writing;
    const say = error => setWriting({ ...d, error });
    const route = usualSpelling(d.route, lists.routes);
    const product = d.product === NEW ? usualSpelling(d.newProduct, lists.goods) : d.product;
    const vtype = d.vtype === NEW ? usualSpelling(d.newType, lists.types) : d.vtype;
    let broker = d.broker === NEW ? usualSpelling(d.newBroker, lists.vendors) : d.broker;
    if (!route) { say(w.needRoute); return; }
    if (!product) { say(w.needGoods); return; }
    if (!broker) { say(w.needVendor); return; }
    if (!vendors.some(v => v.name === broker)) {
      setBusy({ i: 1, n: 1 });
      try { broker = (await addVendor(broker)).name; } catch (e) { say(e.message); return; } finally { setBusy(null); }
    }
    const same = clientJobs(trips, s.client, vendors, Infinity).find(j => j.key === [route, product, broker, vtype].map(sameWords).join('|'));
    if (same) { pickJob(s.client, same); return; } // the client had this job before, so its amounts are known
    // Another vendor on a route the client already has: what the client pays is known, only the vendor's amount is new.
    const words = j => [j.route, j.product, j.vtype].map(sameWords).join('|');
    const near = clientJobs(trips, s.client, vendors, Infinity).find(j => words(j) === words({ route, product, vtype }));
    const base = near ? { uc: near.uc, rc: near.rc, uv: near.uv, rv: 0 } : { uc: d.uc, rc: 0, uv: d.uv, rv: 0 };
    pickJob(s.client, { ...base, was: near ? base : null, m: near?.m || 0, weight: near?.weight, gst: near?.gst, date: near?.date, route, product, vtype: vtype || '40 Ft Container', province: d.province, broker }, true);
  };
  const donePanel = () => { setPanel(false); toVehicles(); };

  // ── 3. Vehicles ─────────────────────────────────────────
  const line = (id, p) => setS(o => {
    const rows = o.rows.map(r => (r.id === id ? { ...r, ...p } : r));
    const end = rows[rows.length - 1];
    if (String(end.v).trim() || String(end.w).trim()) rows.push(newLine());
    return { ...o, rows };
  });
  const setPlate = (r, v) => line(r.id, { v, ok: without(r.ok, 'plate', 'twice', 'saved', 'server', 'noWeight'), err: '', sent: 0 });
  const setWeight = (r, v) => line(r.id, { w: v, ok: without(r.ok, 'weight', 'noWeight', 'server'), err: '' });
  const setBuilty = (r, v) => line(r.id, { b: v, ok: without(r.ok, 'builty', 'server'), err: '' });
  const setMore = (r, p) => line(r.id, { x: { ...r.x, ...p }, err: r.errSure ? r.err : '' });
  const setDriver = (r, name) => { const p = people.get(name.trim()); setMore(r, p ? { driver: p.name, driverId: p.id, phone: p.phone || r.x.phone || '' } : { driver: name, driverId: '' }); };
  const agree = (r, code) => line(r.id, { ok: [...r.ok, code] });
  const addRows = list => setS(o => ({ ...o, rows: [...o.rows.filter(isWritten), ...list.map(x => newLine({ v: tidyPlate(x.v, known), w: x.w })), newLine()] }));
  const removeLine = id => { setOpen(0); setS(o => { const rows = o.rows.filter(r => r.id !== id); return { ...o, rows: rows.length && !isWritten(rows[rows.length - 1]) ? rows : [...rows, newLine()] }; }); };
  const onPaste = e => {
    const text = e.clipboardData?.getData('text') || '';
    if (!/[\n\t]/.test(text.trim())) return;
    const list = readList(text);
    if (list.length) { e.preventDefault(); addRows(list); }
  };
  const setDate = date => put({ date, ...(s.whtPicked ? {} : { wht: String(whtRateOn(date)) }) });

  // ── Saving ──────────────────────────────────────────────
  /** Save was pressed too early: bring what is missing into view. */
  const showMissing = () => {
    if (!priced) setPanel(true);
    setTimeout(() => (root.current?.querySelector('.nt-say') || root.current?.querySelector('[data-area="money"],[data-step="3"]'))?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
  };
  const save = async () => {
    if (busy) return;
    if (stopped || !ready.length) { showMissing(); return; }
    let newest = Math.max(0, ...trips.map(t => Number(t.id) || 0));
    const done = [];
    let trouble = '';
    setNote(null);
    for (let i = 0; i < ready.length; i += 1) {
      const { id, row, trip } = ready[i];
      setBusy({ i: i + 1, n: ready.length });
      try {
        // Sent before, but the answer never came: look first, so that one trip is never saved two times.
        const sameDay = () => halfMinute(signal => API.fetchTrips({ from: trip.date, to: trip.date, client: trip.client, all: '1' }, signal));
        let stored = row.sent ? alreadyStored((await sameDay()).data || [], trip, row.sent - 1) : null;
        if (!stored) {
          setS(o => ({ ...o, rows: o.rows.map(r => (r.id === id ? { ...r, sent: row.sent || newest + 1 } : r)) }));
          stored = (await halfMinute(signal => API.createTrip({ ...trip, ...confirmed(row) }, signal))).data;
        }
        newest = Math.max(newest, Number(stored.id) || 0);
        done.push(stored);
        onSaved(stored);
        removeLine(id);
      } catch (e) {
        if (!e.status || [502, 503, 504].includes(e.status)) { trouble = w.noInternet; break; } // no answer from the app itself
        setS(o => ({ ...o, rows: o.rows.map(r => (r.id === id ? { ...r, sent: 0, err: e.message, errSure: e.code === 'POSSIBLE_DUPLICATE', ok: without(r.ok, 'server') } : r)) }));
      }
    }
    setBusy(null); setHere({ id: 0, box: '' });
    if (done.length) onDone(done);
    if (trouble) setNote({ kind: 'bad', text: trouble });
    else if (done.length) setNote({ kind: 'good', text: w.saved(done.map(t => t.vehicle).join(', ')) });
    if (done.length) { root.current?.querySelector('.nt-body')?.scrollTo({ top: 0, behavior: 'smooth' }); toVehicles(); }
  };
  const close = () => {
    const n = s.rows.filter(isWritten).length;
    if (n) toast(w.keptToast(n));
    onClose();
  };
  const full = () => onFull(s.job ? {
    client: s.client, broker: s.job.broker, route: s.job.route, product: s.job.product, vtype: s.job.vtype, province: s.job.province, date: s.date, status: s.status,
    freightMode: s.uc, cRate: s.uc === 'perTon' ? s.rc : '', vFreightMode: s.uv, vRate: s.uv === 'perTon' ? s.rv : '', isGSTInvoice: s.gst !== '0', gstPct: s.gst !== '0' ? s.gst : '16', gstDeduct20: s.gst !== '0' && s.ded,
  } : null);

  // ── Words for what looks wrong ──────────────────────────
  const say = ({ row, problem: p, trip }) => ({
    server: () => p.text, plate: () => w.notPlate(String(row.v).trim()), twice: () => w.twice(trip.vehicle), saved: () => w.savedAlready(trip.vehicle, day(p.trip.date)),
    heavy: () => w.heavy(num(row.w), p.fit), light: () => w.light(num(row.w), p.fit),
    builty: () => w.builtyUsed(String(row.b).trim(), day(p.trip.date), p.trip.vehicle), builtyTwice: () => w.builtyTwice(String(row.b).trim()),
  })[p.code]();
  const codeOf = p => ({ heavy: 'weight', light: 'weight', builtyTwice: 'builty' })[p.code] || p.code;
  /** A half-written number or weight is not called wrong: the message waits until its box is left. */
  const spoken = l => l.problem && !(here.id === l.id && here.box && here.box === { plate: 'v', twice: 'v', saved: 'v', heavy: 'w', light: 'w', builty: 'b', builtyTwice: 'b' }[l.problem.code]);
  const unready = waiting - (lines.some(l => l.id === here.id && l.written && !l.ready) ? 1 : 0);

  const side = (who, unit, field, wrong) => (
    <div className="nt-box">
      <b>{who}</b>
      <Seg label={who} value={s[unit]} options={[['perTon', w.perTon], ['lumpSum', w.lumpSum]]} onPick={v => v !== s[unit] && put({ [unit]: v, [field]: '', ok: without(s.ok, field, 'loss') })} />
      <Amount aria-label={who} value={s[field]} onChange={v => put({ [field]: v, ok: without(s.ok, field, 'loss') })} />
      {s[unit] === 'lumpSum' && <span>{w.each}</span>}
      {missing[field] && lines.some(l => l.written) && <div className="nt-say ask"><span>{w.needAmount}</span><button type="button" className="nt-b" onClick={() => put({ ok: [...s.ok, field === 'rc' ? 'noC' : 'noV'] })}>{w.unknownAmount}</button></div>}
      {wrong && <div className="nt-say" role="alert"><span>{wrong.low ? w.low(rs(wrong.usual)) : w.high(rs(wrong.usual))}</span>
        <button type="button" className="nt-b" onClick={() => put({ [field]: String(wrong.usual) })}>{w.use(money(wrong.usual))}</button>
        <button type="button" className="nt-b" onClick={() => put({ ok: [...s.ok, field] })}>{w.right}</button></div>}
    </div>
  );
  const rate = (unit, v) => (num(v) ? `${num(v).toLocaleString('en-PK')} ${w[unit]}` : w.none);
  const choice = (label, value, options, onChange, more) => (
    <label className="nt-box">{label}
      <select className="nt-in" value={value} onChange={e => onChange(e.target.value)}>
        <option value="">{w.choose}</option>{options.map(o => <option key={o} value={o}>{o}</option>)}{more && <option value={NEW}>{more}</option>}
      </select>
    </label>
  );
  const write = (label, value, onChange, rest = {}) => <label className="nt-box">{label}<input className="nt-in" autoComplete="off" value={value} onChange={e => onChange(e.target.value)} {...rest} /></label>;

  const saveText = busy ? w.saving(busy.i, busy.n) : stopped ? w.needAnswer : ready.length ? w.saveN(ready.length)
    : s.job && !priced && lines.some(l => l.written) ? w.needAmounts : lines.some(l => l.needsWeight && !l.problem) ? w.needWeight : w.save;
  const saveButton = <button type="button" className="nt-save" aria-disabled={!ready.length || stopped || !!busy} onClick={save}>{saveText}</button>;
  const dateIs = s.date === today ? 'today' : s.date === addDays(today, -1) ? 'yesterday' : 'otherDay';

  const paperBoxes = r => [
    boxes.builty && <input key="b" className="nt-in" data-box="b" dir="ltr" autoComplete="off" aria-label={w.builty} placeholder={w.builty} value={r.b} onChange={e => setBuilty(r, e.target.value)} />,
    boxes.bl && <input key="l" className="nt-in" dir="ltr" autoComplete="off" aria-label={w.bl} placeholder={w.bl} value={r.l} onChange={e => line(r.id, { l: e.target.value })} />,
    boxes.driver && <input key="d" className="nt-in" list="nt-people" autoComplete="off" aria-label={w.driver} placeholder={w.driver} value={r.x.driver || ''} onChange={e => setDriver(r, e.target.value)} />,
    boxes.driver && <input key="p" className="nt-in" dir="ltr" inputMode="tel" autoComplete="off" aria-label={w.phone} placeholder={w.phone} value={r.x.phone || ''} onChange={e => setMore(r, { phone: e.target.value })} />,
  ].filter(Boolean);
  const moreBoxes = r => {
    const amount = (k, label) => <label key={k} className="nt-box">{label}<Amount value={r.x[k] || ''} onChange={v => setMore(r, { [k]: v })} /></label>;
    const before = !r.x.driver && String(r.v).trim() ? lastDriver(trips, r.v) : null;
    return (
      <div className="nt-panel">
        <div className="nt-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(165px,100%),1fr))', alignItems: 'end' }}>
          {!boxes.driver && write(w.driver, r.x.driver || '', v => setDriver(r, v), { list: 'nt-people' })}
          {!boxes.driver && write(w.phone, r.x.phone || '', v => setMore(r, { phone: v }), { dir: 'ltr', inputMode: 'tel' })}
          {!boxes.builty && write(w.builty, r.b, v => setBuilty(r, v), { dir: 'ltr', 'data-box': 'b' })}
          {!boxes.bl && write(w.bl, r.l, v => line(r.id, { l: v }), { dir: 'ltr' })}
          {amount('haltC', w.haltC)}{amount('haltV', w.haltV)}{amount('weighC', w.weighC)}{amount('weighV', w.weighV)}{amount('shift', w.shift)}
          {amount('cr', `${w.onlyC}, ${w[s.uc]}`)}{amount('vr', `${w.onlyV}, ${w[s.uv]}`)}
        </div>
        {before && <div className="nt-soft" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>{w.driverBefore}
          <button type="button" className="nt-b" onClick={() => { setDriver(r, before.name); if (!people.has(before.name)) setMore(r, { driver: before.name, driverId: '', phone: before.phone }); }}><bdi>{before.name}{before.phone ? `, ${before.phone}` : ''}</bdi></button></div>}
        <button type="button" className="nt-b nt-start" onClick={() => removeLine(r.id)}>{w.remove}</button>
      </div>
    );
  };
  const hasMore = r => Object.entries(r.x).some(([k, v]) => v && !(boxes.driver && ['driver', 'phone', 'driverId'].includes(k))) || (!boxes.builty && !!r.b) || (!boxes.bl && !!r.l);

  return (
    <div className="nt-ov">
      <style>{CSS}</style>
      <div className="nt" role="dialog" aria-modal="true" aria-label={w.title} dir={lang === 'ur' ? 'rtl' : 'ltr'} lang={lang} ref={root} tabIndex={-1} onKeyDown={onEnter}>
        <div className="nt-top">
          <h1>{w.title}</h1>
          <button type="button" onClick={full} disabled={!!busy}>{w.full}</button>
          <button type="button" onClick={() => { const n = lang === 'ur' ? 'en' : 'ur'; setLang(n); keepTripLang(n); }}>{w.other}</button>
          <button type="button" className="x" aria-label={w.close} title={w.close} onClick={close} disabled={!!busy}>×</button>
        </div>
        <fieldset disabled={!!busy}>
          <div className="nt-body">
            <div className="nt-main">
              {note?.kind === 'keep' && <div className="nt-note keep" role="status"><span>{w.kept}</span><button type="button" className="nt-b" onClick={() => { if (window.confirm(w.freshSure)) { setS(fromCopy()); setNote(null); setWriting(null); setPanel(!!copy); setOpen(0); } }}>{w.fresh}</button></div>}
              {note?.text && <div className={`nt-note ${note.kind}`} role={note.kind === 'bad' ? 'alert' : 'status'}><span>{note.text}</span></div>}

              <section className="nt-step" data-step="1">
                <div className="nt-head">
                  <Dot n={1} on done={!!s.client} />
                  {s.client
                    ? <><div className="nt-grow"><span className="nt-lab">{w.client}</span><strong className="nt-name hd"><bdi>{names.get(s.client) || s.client}</bdi></strong></div>
                      <button type="button" className="nt-b" onClick={() => { put({ client: '', job: null }); setWriting(null); setPanel(false); }}>{w.change}</button></>
                    : <h2>{w.q1}</h2>}
                </div>
                {!s.client && <>
                  {last && !looking && <button type="button" className="nt-again" onClick={() => pickJob(last.client, jobOfTrip(last, trips, vendors))}>
                    <small>{w.last}</small><strong><bdi>{names.get(last.client) || last.client}</bdi></strong><span><bdi>{[last.route, last.product, last.vtype].filter(Boolean).join(', ')}</bdi></span></button>}
                  <div className="nt-picks">
                    {found.slice(0, all || looking ? 60 : 6).map(c => <button key={c.id} type="button" className="nt-b big" onClick={() => pickClient(c.name)}><bdi>{looking ? c.name : names.get(c.name)}</bdi></button>)}
                    {!looking && !all && found.length > 6 && <button type="button" className="nt-b big" style={{ borderStyle: 'dashed' }} onClick={() => setAll(true)}>{w.more6} ({found.length - 6})</button>}
                  </div>
                  <label className="nt-box" data-area="find">{w.type}<input className="nt-in" autoComplete="off" value={find} onChange={e => setFind(e.target.value)} /></label>
                  {looking.length > 1 && !found.length && (canAdd
                    ? <button type="button" className="nt-b nt-start" onClick={newClient}>{w.addClient(find.trim())}</button>
                    : <div className="nt-say ask">{w.unknownClient}</div>)}
                </>}
              </section>

              <section className="nt-step" data-step="2">
                <div className="nt-head">
                  <Dot n={2} on={!!s.client} done={!!s.job} />
                  {s.job
                    ? <><div className="nt-grow"><strong className="nt-name hd"><bdi>{s.job.route || s.job.product}</bdi></strong><span className="nt-soft"><bdi>{[s.job.product, s.job.vtype, s.job.broker].filter(Boolean).join(', ')}</bdi></span></div>
                      <button type="button" className="nt-b" onClick={() => { leaving.current = { ...s.job, uc: s.uc, uv: s.uv }; put({ job: null }); setPanel(false); if (jobs.length) setWriting(null); else openWriting(s.client, leaving.current); }}>{w.change}</button></>
                    : <h2 className={s.client ? '' : 'off'}>{w.q2}</h2>}
                </div>
                {s.client && !s.job && !writing && <div className="nt-jobs">
                  {jobs.slice(0, allJobs ? 24 : 4).map(j => <button key={j.id} type="button" className="nt-job" onClick={() => pickJob(s.client, j)}><strong><bdi>{j.route}</bdi></strong><span><bdi>{[j.product, j.vtype, j.broker].filter(Boolean).join(', ')}</bdi></span></button>)}
                  {!allJobs && jobs.length > 4 && <button type="button" className="nt-job new" onClick={() => setAllJobs(true)}>{w.moreJobs} ({jobs.length - 4})</button>}
                  <button type="button" className="nt-job new" onClick={() => openWriting(s.client, leaving.current)}>{w.newJob}</button>
                </div>}
                {s.client && !s.job && writing && <div className="nt-panel" data-area="job">
                  <div className="nt-grid">
                    {write(w.route, writing.route, v => setWriting({ ...writing, route: v, error: '' }), { list: 'nt-routes' })}
                    {choice(w.goods, writing.product, lists.goods, v => setWriting({ ...writing, product: v, error: '' }), w.writeNew)}
                    {writing.product === NEW && write(`${w.goods}, ${w.writeNew}`, writing.newProduct, v => setWriting({ ...writing, newProduct: v, error: '' }))}
                    {choice(w.vtype, writing.vtype, lists.types, v => setWriting({ ...writing, vtype: v }), w.writeNew)}
                    {writing.vtype === NEW && write(`${w.vtype}, ${w.writeNew}`, writing.newType, v => setWriting({ ...writing, newType: v }))}
                    {choice(w.vendor, writing.broker, lists.vendors, v => setWriting({ ...writing, broker: v, error: '' }), canAdd ? w.newVendor : '')}
                    {writing.broker === NEW && write(w.newVendor, writing.newBroker, v => setWriting({ ...writing, newBroker: v, error: '' }))}
                    {choice(w.province, writing.province, PROVINCES, v => setWriting({ ...writing, province: v || 'Punjab' }))}
                  </div>
                  {writing.error && <div className="nt-say" role="alert">{writing.error}</div>}
                  <div style={{ display: 'flex', gap: 10 }}><button type="button" className="nt-b dark" onClick={doneWriting}>{w.done}</button>
                    {jobs.length > 0 && <button type="button" className="nt-b" onClick={() => setWriting(null)}>{w.back}</button>}</div>
                </div>}
                {s.job && !panel && <button type="button" className="nt-rates" onClick={() => { setPanel(true); focusOn('[data-area="money"] input'); }}>
                  <span><small>{w.pays}</small><strong>{rate(s.uc, s.rc)}</strong></span><span><small>{w.gets}</small><strong>{rate(s.uv, s.rv)}</strong></span>
                  <span><small>{w.munshiyana}</small><strong>{money(num(s.m))}</strong></span>
                  <span><small>{s.gst === '0' ? w.gst : `${w.gst}, ${w.wht}`}</small><strong>{s.gst === '0' ? w.noGst : `${s.gst}%, ${s.wht}%`}</strong></span>
                  <em>{w.changeRates}</em></button>}
                {s.job && panel && <div className="nt-panel" data-area="money">
                  {s.job.was && <span className="nt-soft">{w.look} <bdi>({day(s.job.date)})</bdi></span>}
                  <div className="nt-grid">
                    {side(w.pays, 'uc', 'rc', wrongC)}{side(w.gets, 'uv', 'rv', wrongV)}
                    <label className="nt-box"><b>{w.munshiyana}</b><Amount value={s.m} placeholder="0" onChange={v => put({ m: v, ok: without(s.ok, 'loss') })} /></label>
                  </div>
                  <div className="nt-grid">
                    <div className="nt-box"><b>{w.gst}</b><Seg label={w.gst} value={s.gst} onPick={v => put({ gst: v, ded: v === '0' ? false : s.ded })} options={[['0', w.noGst], ...[...new Set(['15', '16', ...(s.gst === '0' ? [] : [s.gst])])].map(p => [p, `${p}%`])]} /></div>
                    <div className="nt-box"><b>{w.wht}</b><Seg label={w.wht} faded={s.gst === '0'} value={s.wht} onPick={v => put({ wht: v, whtPicked: true })} options={WHT_RATES.map(p => [String(p), `${p}%`])} /></div>
                  </div>
                  {s.gst !== '0' && <label className="nt-tick"><input type="checkbox" checked={s.ded} onChange={e => put({ ded: e.target.checked })} />{w.ded}</label>}
                  <button type="button" className="nt-b dark nt-start" onClick={donePanel}>{w.done}</button>
                </div>}
                {s.job && !panel && (wrongC || wrongV) && <div className="nt-say" role="alert"><span>{wrongC ? `${w.pays}: ${(wrongC.low ? w.low : w.high)(rs(wrongC.usual))}` : `${w.gets}: ${(wrongV.low ? w.low : w.high)(rs(wrongV.usual))}`}</span>
                  <button type="button" className="nt-b" onClick={() => put(wrongC ? { rc: String(wrongC.usual) } : { rv: String(wrongV.usual) })}>{w.use(money((wrongC || wrongV).usual))}</button>
                  <button type="button" className="nt-b" onClick={() => put({ ok: [...s.ok, wrongC ? 'rc' : 'rv'] })}>{w.right}</button></div>}
                {s.job?.gst && s.gst === '0' && !s.ok.includes('gst') && <div className="nt-say ask"><span>{w.gstBefore(s.job.gst)}</span>
                  <button type="button" className="nt-b" onClick={() => put({ gst: s.job.gst })}>{w.useGst(s.job.gst)}</button>
                  <button type="button" className="nt-b" onClick={() => put({ ok: [...s.ok, 'gst'] })}>{w.noGst}</button></div>}
              </section>

              <section className="nt-step" data-step="3">
                <div className="nt-head"><Dot n={3} on={!!s.job} /><h2 className={s.job ? '' : 'off'}>{w.q3}</h2></div>
                {s.job && <>
                  <div className="nt-list" data-area="lines" onFocus={e => setHere({ id: e.target.tagName === 'INPUT' ? Number(e.target.closest('[data-line]')?.dataset.line) || 0 : 0, box: e.target.dataset.box || '' })}
                    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHere({ id: 0, box: '' }); }}>
                    <div className="nt-row nt-lab" style={{ display: 'grid' }}><span>{w.vehicle}</span><span>{w.weight}</span><span /></div>
                    {lines.map((l, i) => {
                      const r = l.row;
                      const papers = paperBoxes(r);
                      return (
                        <div key={r.id} className="nt-line" data-line={r.id}>
                          <div className="nt-row">
                            <input className="nt-in" data-box="v" dir="ltr" list="nt-plates" autoComplete="off" autoCapitalize="characters" spellCheck="false" aria-label={`${w.vehicle} ${i + 1}`} placeholder={i ? w.next : 'JW-4417'}
                              value={r.v} onChange={e => setPlate(r, e.target.value)} onPaste={onPaste} onBlur={() => { const v = tidyPlate(r.v, known); if (v !== r.v) line(r.id, { v }); }} />
                            <input className="nt-in" data-box="w" dir="ltr" inputMode="decimal" autoComplete="off" aria-label={`${w.weight} ${i + 1}`} value={r.w} onChange={e => setWeight(r, e.target.value)} />
                            <button type="button" className={`nt-b more${hasMore(r) ? ' has' : ''}`} aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? 0 : r.id)}>{w.more}</button>
                          </div>
                          {papers.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, paddingBottom: 8 }}>{papers}</div>}
                          {spoken(l) && <div className="nt-say" role="alert"><span>{say(l)}</span>
                            {l.problem.fits?.map(v => <button key={v} type="button" className="nt-b" onClick={() => setPlate(r, v)}>{w.use(v)}</button>)}
                            {l.problem.fit > 0 && <button type="button" className="nt-b" onClick={() => setWeight(r, String(l.problem.fit))}>{w.use(l.problem.fit)}</button>}
                            {l.problem.code === 'server' && !l.problem.sure
                              ? <button type="button" className="nt-b" onClick={() => line(r.id, { err: '' })}>{w.tryAgain}</button>
                              : <button type="button" className="nt-b" onClick={() => agree(r, codeOf(l.problem))}>{w.right}</button>}</div>}
                          {!l.problem && l.needsWeight && here.id !== r.id && <div className="nt-say ask"><span>{w.needWeight}</span><button type="button" className="nt-b" onClick={() => agree(r, 'noWeight')}>{w.unknownWeight}</button></div>}
                          {open === r.id && moreBoxes(r)}
                        </div>
                      );
                    })}
                  </div>
                  <span className="nt-soft">{w.hint}</span>
                  {pasting === null
                    ? <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' }}><button type="button" className="nt-b" onClick={() => { setPasting(''); focusOn('textarea'); }}>{w.paste}</button><span className="nt-lab">{w.pasteFrom}</span></div>
                    : (() => {
                      const list = readList(pasting);
                      return <div className="nt-panel">
                        <label className="nt-box">{w.pasteHere}<textarea className="nt-in" dir="ltr" value={pasting} onChange={e => setPasting(e.target.value)} placeholder={'JW-4417  38.05\nTLJ-620  39.10'} /></label>
                        <span className="nt-soft" dir={list.length ? 'ltr' : undefined}>{list.length ? list.map(x => `${x.v} ${x.w}`.trim()).join(', ') : w.pasteNone}</span>
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                          {list.length > 0 && <button type="button" className="nt-b dark" onClick={() => { addRows(list); setPasting(null); }}>{w.pasteAdd(list.length)}</button>}
                          <button type="button" className="nt-b" onClick={() => setPasting(null)}>{w.back}</button></div>
                      </div>;
                    })()}
                </>}
              </section>
            </div>

            <div className="nt-side"><div className="nt-stick">
              {!ready.length && <div className={`nt-guide${s.job ? ' done' : ''}`}><strong className="hd">{w.how}</strong><span>{w.how1}</span><span>{w.how2}</span><span>{w.how3}</span><span>{w.how4}</span></div>}
              {ready.length > 0 && <>
                <strong className="nt-count hd">{w.vehicles(ready.length)}</strong>
                <div className="nt-sum">
                  {total.weight > 0 && <div><span>{w.totalWeight}</span><strong>{w.tons(total.weight)}</strong></div>}
                  {s.gst !== '0' && <><div><span>{w.freight}</span><strong>{rs(total.freight)}</strong></div>
                    <div><span>{w.gst} {s.gst}%</span><strong>+ {rs(total.gst)}</strong></div>
                    <div><span>{w.wht} {s.wht}%</span><strong>− {rs(total.wht)}</strong></div>
                    {s.ded && <div><span>{w.ded}</span><strong>− {rs(total.cut)}</strong></div>}</>}
                  <div><span>{w.pays}</span><strong>{rs(total.client)}</strong></div>
                  <div><span>{w.gets}</span><strong>{rs(total.vendor)}</strong></div>
                  {num(s.rc) > 0 && num(s.rv) > 0 && <div><span>{total.profit < 0 ? w.loss : w.profit}</span><strong className={total.profit < 0 ? 'bad' : 'good'}>{total.profit < 0 ? '− ' : ''}{rs(Math.abs(total.profit))}</strong></div>}
                </div>
                {losing && <div className="nt-say" role="alert"><span>{w.lossNote}</span><button type="button" className="nt-b" onClick={() => setPanel(true)}>{w.changeRates}</button><button type="button" className="nt-b" onClick={() => put({ ok: [...s.ok, 'loss'] })}>{w.right}</button></div>}
                {!total.loss && num(s.rv) > 0 && isLowMarginTrip({ cFreight: total.base, profit: total.profit }) && <div className="nt-say ask">{w.slim}</div>}
                {unready > 0 && <div className="nt-say ask">{w.waiting(unready)}</div>}
              </>}
              {s.job && <>
                <div className="nt-box">{w.date}<Seg label={w.date} value={dateIs} options={[['today', w.today], ['yesterday', w.yesterday], ['otherDay', w.otherDay]]} onPick={v => setDate(v === 'today' ? today : v === 'yesterday' ? addDays(today, -1) : dateIs === 'otherDay' ? s.date : addDays(today, -2))} />
                  {dateIs === 'otherDay' && <input type="date" className="nt-in" aria-label={w.date} value={s.date} onChange={e => e.target.value && setDate(e.target.value)} />}
                  {s.date > today && <div className="nt-say ask">{w.dateAhead}</div>}{s.date < addDays(today, -62) && <div className="nt-say ask">{w.dateOld}</div>}</div>
                <div className="nt-box">{w.status}<Seg label={w.status} value={s.status} options={STATUSES.map(v => [v, w[v]])} onPick={v => put({ status: v })} /></div>
                {saveButton}
              </>}
            </div></div>
          </div>
          {s.job && <div className="nt-foot"><small>{[ready.length ? w.vehicles(ready.length) : '', dateIs === 'otherDay' ? day(s.date) : w[dateIs], w[s.status]].filter(Boolean).join(lang === 'ur' ? '، ' : ', ')}</small>{saveButton}</div>}
        </fieldset>
        {suggestions}
      </div>
    </div>
  );
}
