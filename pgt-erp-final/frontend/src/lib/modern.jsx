import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import NavIcon from './NavIcon.jsx';

// ── Light or dark, for every page ────────────────────────────────────
// 'auto' follows the phone or computer's own setting.
const KEY = 'pgt_theme';
const listeners = new Set();
const read = () => { try { return localStorage.getItem(KEY) || localStorage.getItem('pgt_dash') && (localStorage.getItem('pgt_dash') === 'dark' ? 'dark' : 'auto') || 'auto'; } catch { return 'auto'; } };
let mode = typeof window === 'undefined' ? 'auto' : read();
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export const isDark = () => mode === 'dark' || (mode === 'auto' && !!media?.matches);
function apply() {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  const dark = isDark();
  el.dataset.theme = dark ? 'dark' : 'light';
  if (dark) el.dataset.dash = 'dark'; else delete el.dataset.dash;
  el.style.colorScheme = dark ? 'dark' : 'light';
}
export function setTheme(next) {
  mode = next;
  try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
  apply(); listeners.forEach(f => f());
}
media?.addEventListener?.('change', () => { apply(); listeners.forEach(f => f()); });
apply();
const sub = f => { listeners.add(f); return () => listeners.delete(f); };
/** [mode, dark, setTheme] */
export function useTheme() {
  const m = useSyncExternalStore(sub, () => mode, () => 'auto');
  const d = useSyncExternalStore(sub, isDark, () => false);
  return [m, d, setTheme];
}

// ── Search everything ───────────────────────────────────────────────
const norm = s => String(s ?? '').toLowerCase().replace(/[\s-]+/g, '');
const hit = (q, ...fields) => fields.some(f => norm(f).includes(q));
const short = n => { const a = Math.abs(n); return a >= 1e6 ? `Rs ${(n / 1e6).toFixed(2)}M` : a >= 1e3 ? `Rs ${Math.round(n / 1e3)}K` : `Rs ${Math.round(n)}`; };

/** Finds trips, clients, vendors, pages and actions. Pure, so it can be checked. */
export function searchAll(text, { trips = [], clients = [], vendors = [], pages = [], actions = [] }) {
  const q = norm(text);
  const out = [];
  const act = actions.filter(a => !q || hit(q, a.label, a.words));
  if (!q) return [{ group: 'Do something', items: act.slice(0, 5) }, { group: 'Go to', items: pages.slice(0, 6) }].filter(g => g.items.length);
  const tr = trips.filter(t => hit(q, t.vehicle, t.builty, t.biltyNo, t.client, t.broker, t.route, t.product))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id).slice(0, 6)
    .map(t => ({ id: `t${t.id}`, kind: 'trip', trip: t, label: `${t.vehicle || 'No vehicle'}, ${String(t.client || '').split(',')[0]}`, note: [t.route, t.status].filter(Boolean).join(' · '), icon: 'trips' }));
  const cl = clients.filter(c => hit(q, c.name, c.contact, c.phone)).slice(0, 4)
    .map(c => ({ id: `c${c.id}`, kind: 'client', party: c, label: c.name, note: (Number(c.balance) || 0) > 0 ? `${short(Number(c.balance))} to collect` : 'Nothing to collect', icon: 'clients' }));
  const vn = vendors.filter(v => hit(q, v.name, v.phone, v.bank)).slice(0, 4)
    .map(v => ({ id: `v${v.id}`, kind: 'vendor', party: v, label: v.name, note: (Number(v.balance) || 0) > 0 ? `${short(Number(v.balance))} to pay` : 'Nothing to pay', icon: 'vendors' }));
  const pg = pages.filter(p => hit(q, p.label, p.words));
  return [
    { group: 'Trips', items: tr }, { group: 'Clients', items: cl }, { group: 'Vendors', items: vn },
    { group: 'Do something', items: act.slice(0, 4) }, { group: 'Go to', items: pg.slice(0, 4) },
  ].filter(g => g.items.length);
}

export function CommandBar({ open, onClose, onPick, data }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef(null);
  const list = useRef(null);
  const groups = useMemo(() => (open ? searchAll(text, data) : []), [open, text, data]);
  const flat = groups.flatMap(g => g.items);
  useEffect(() => { if (open) { setText(''); setAt(0); setTimeout(() => box.current?.focus(), 10); } }, [open]);
  useEffect(() => { setAt(0); }, [text]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [at]);
  if (!open) return null;
  const pick = item => { if (!item) return; onClose(); onPick(item); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(i => Math.min(flat.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(flat[at]); }
  };
  let n = -1;
  return (
    <div className="cmd-ov" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmd" role="dialog" aria-modal="true" aria-label="Search everything">
        <div className="cmd-in">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input ref={box} value={text} onChange={e => setText(e.target.value)} onKeyDown={key}
            placeholder="Search a vehicle, builty, client or vendor…" aria-label="Search everything"
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={flat[at] ? `cmd-${flat[at].id}` : undefined} />
          <button type="button" className="cmd-esc" onClick={onClose}>Esc</button>
        </div>
        <div className="cmd-list" id="cmd-list" role="listbox" ref={list}>
          {groups.map(g => (
            <div key={g.group} className="cmd-g" role="group" aria-label={g.group}>
              <div className="cmd-gl">{g.group}</div>
              {g.items.map(it => { n++; const i = n; return (
                <div key={it.id} id={`cmd-${it.id}`} role="option" aria-selected={i === at} className={`cmd-it${i === at ? ' on' : ''}`}
                  onMouseMove={() => setAt(i)} onClick={() => pick(it)}>
                  <span className={`cmd-ic k-${it.kind}`}>{it.glyph || <NavIcon id={it.icon} />}</span>
                  <span className="cmd-l">{it.label}</span>{it.note && <span className="cmd-n">{it.note}</span>}
                </div>
              ); })}
            </div>
          ))}
          {!flat.length && <div className="cmd-none">Nothing found for “{text}”. Try a vehicle number, a builty or part of a name.</div>}
        </div>
        <div className="cmd-ft"><span>↑ ↓ to move</span><span>Enter to open</span><span>Ctrl K from any page</span></div>
      </div>
    </div>
  );
}

/** Soft grey shapes where data is still on its way. */
export function PageSkeleton() {
  return (
    <div className="skel" aria-busy="true" aria-label="Loading your data">
      <div className="skel-row">{[0, 1, 2, 3].map(i => <div key={i} className="skel-card"><i style={{ width: '45%' }} /><i style={{ width: '70%', height: 22 }} /></div>)}</div>
      <div className="skel-card tall">{[80, 92, 64, 88, 72, 90, 60].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div>
      <span className="skel-say">Loading your data…</span>
    </div>
  );
}

// Inline colours that would be hard to read on a dark page get a dark-mode twin.
const rgb = h => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
const TINTS = { '#FFFBEB': '#2A2410', '#FEF3C7': '#2A2410', '#F0FDF4': '#0F2A1C', '#DCFCE7': '#0F2A1C', '#EFF6FF': '#0F1F3D', '#DBEAFE': '#0F1F3D', '#FEF2F2': '#2E1416', '#FFF7ED': '#2D1B10' };
const INKS = { '#1B2A4A': '#E8EEF8', '#0D1A33': '#E8EEF8', '#1E293B': '#E2E8F0', '#243558': '#C9D6EA', '#166534': '#86EFAC', '#92400E': '#FCD34D', '#B45309': '#FBBF24', '#991B1B': '#FCA5A5', '#1E40AF': '#93C5FD', '#1D4ED8': '#93C5FD', '#C2410C': '#FDBA74', '#9A3412': '#FDBA74', '#0B7F63': '#6EE7B7' };
const D = 'html[data-theme=dark]';
const DARK_INLINE = [
  ...Object.entries(TINTS).map(([l, d]) => `${D} [style*="background: ${rgb(l)}"],${D} [style*="background-color: ${rgb(l)}"]{background:${d}!important}`),
  ...Object.entries(INKS).map(([l, d]) => `${D} [style^="color: ${rgb(l)}"],${D} [style*="; color: ${rgb(l)}"]{color:${d}!important}`),
].join('\n');

export const MODERN_CSS = `
/* ── Search everything ── */
.cmd-ov{position:fixed;inset:0;z-index:900;background:#0D1A3366;backdrop-filter:blur(3px);display:flex;justify-content:center;align-items:flex-start;padding:10vh 14px 14px;animation:fadeIn .14s ease-out}
.cmd{width:min(660px,100%);max-height:72vh;display:flex;flex-direction:column;background:#fff;border-radius:18px;box-shadow:0 40px 90px -30px #0D1A33aa,0 0 0 1px #E4E9F1;overflow:hidden;animation:popIn .16s ease-out}
.cmd-in{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--bd);color:var(--mu)}
.cmd-in input{flex:1;border:0;outline:0;font-size:17px;color:var(--tx);background:none;min-width:0}
.cmd-esc{border:1px solid var(--bd);background:var(--lt);border-radius:7px;padding:3px 8px;font-size:13px;color:var(--mu);cursor:pointer}
.cmd-list{overflow-y:auto;padding:6px 8px 10px}
.cmd-gl{font-size:13px;color:var(--mu);padding:10px 10px 4px;font-weight:600}
.cmd-it{display:flex;align-items:center;gap:12px;padding:9px 10px;border-radius:11px;cursor:pointer;font-size:15px;color:var(--tx)}
.cmd-it.on{background:#EFF6FF}
.cmd-ic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex-shrink:0;background:var(--bg);color:var(--nv);font-weight:700;font-size:14px}
.cmd-ic.k-client{background:#EFF6FF;color:#1D4ED8}.cmd-ic.k-vendor{background:#FFF7ED;color:#C2410C}.cmd-ic.k-action{background:#FFFBEB;color:#C77700}
.cmd-l{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.cmd-n{font-size:13px;color:var(--mu);white-space:nowrap;max-width:45%;overflow:hidden;text-overflow:ellipsis}
.cmd-none{padding:22px 12px;color:var(--mu);font-size:14px}
.cmd-ft{display:flex;gap:16px;padding:9px 16px;border-top:1px solid var(--bd);font-size:13px;color:var(--mu);background:var(--lt)}
.tb-search{display:flex;align-items:center;gap:9px;min-width:240px;height:40px;padding:0 12px;border-radius:12px;border:1px solid var(--bd);background:var(--lt);color:var(--mu);font-size:14px;cursor:pointer}
.tb-search:hover{border-color:#CBD5E1;background:#fff}
.tb-search kbd{margin-left:auto;font:inherit;font-size:13px;border:1px solid var(--bd);border-radius:6px;padding:0 6px;background:#fff}
.tb-icon{width:40px;height:40px;border-radius:12px;border:1px solid var(--bd);background:var(--lt);color:var(--nv);display:grid;place-items:center;cursor:pointer}
@media(max-width:768px){.tb-search{min-width:0;width:40px;padding:0;justify-content:center}.tb-search span,.tb-search kbd{display:none}.cmd-ov{padding:8px}.cmd{max-height:88vh}.cmd-ft{display:none}}

/* ── Notices ── */
.toast{display:flex;align-items:center;gap:10px;animation:tin .25s ease-out}
.toast.bad{background:#FEF2F2;border-color:#FECACA;color:#991B1B}
.toast.ok{border-color:#BBF7D0}
.toast .t-ic{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;color:#fff;font-size:13px;font-weight:800;background:#16A34A}
.toast.bad .t-ic{background:#DC2626}
.toast .t-act{margin-left:6px;border:0;background:none;color:#1D4ED8;font-weight:700;font-size:14px;cursor:pointer;text-decoration:underline}
.toast .t-x{border:0;background:none;color:var(--mu);cursor:pointer;font-size:16px;padding:0 2px}

/* ── Today list ── */
.today{margin-bottom:16px}
.today-l{display:grid;gap:8px}
.today-i{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--ln,#E4E9F1);border-radius:14px;background:var(--p,#fff)}
.today-i .dot{width:10px;height:10px;border-radius:50%;flex-shrink:0;background:#1D4ED8}
.today-i.bad .dot{background:#DC2626}.today-i.warn .dot{background:#C77700}
.today-i b{display:block;font-size:15px}.today-i small{display:block;font-size:13px;color:var(--t2,#64748B);margin-top:1px}
.today-i .go{margin-left:auto;flex-shrink:0;height:38px;padding:0 14px;border-radius:10px;background:#FFB020!important;color:#1B1300!important;font-size:14px;font-weight:700;border:0}
.today-ok{font-size:14px;color:var(--t2,#64748B)}
@media(max-width:640px){.today-i{flex-wrap:wrap}.today-i .go{width:100%;margin-left:22px;width:calc(100% - 22px)}}

/* ── Trip chips and period ── */
.chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px;margin-bottom:12px}
.chip{flex-shrink:0;display:flex;align-items:center;gap:7px;height:38px;padding:0 14px;border-radius:999px;border:1px solid var(--bd);background:#fff;color:var(--nv);font-size:14px;font-weight:600;cursor:pointer;transition:background .15s,color .15s}
.chip b{font-weight:600;color:var(--mu)}
.chip:hover{border-color:#CBD5E1}
.chip[aria-pressed="true"]{background:var(--nv);color:#fff;border-color:var(--nv)}.chip[aria-pressed="true"] b{color:#FFC24D}
.chip:focus-visible{outline:2px solid #FFB020;outline-offset:2px}

/* ── Smart hints ── */
.tf-smart{margin:8px 0 2px;border-left:4px solid #FFB020;background:#FFFBEB;border-radius:0 12px 12px 0;padding:9px 12px;font-size:14px;color:#92400E;line-height:1.45}
.tf-smart.v{border-color:#C2410C;background:#FFF7ED;color:#9A3412}

/* ── Phone quick add ── */
.pbar .p-plus{flex:0 0 64px}
.pbar .p-plus span.pl{width:50px;height:50px;margin-top:-22px;border-radius:50%;background:#FFB020;color:#1B1300;display:grid;place-items:center;box-shadow:0 10px 20px -8px #C77700aa;transition:transform .2s}
.pbar .p-plus[aria-expanded="true"] span.pl{transform:rotate(45deg)}
.qa-ov{position:fixed;inset:0;z-index:115;background:#0D1A3355;animation:fadeIn .15s}
.qa{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:118;background:#fff;border-radius:18px;padding:8px;box-shadow:0 24px 50px -18px #0D1A3388;animation:upIn .18s ease-out}
.qa button{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;padding:12px;border-radius:12px;font-size:16px;font-weight:600;color:var(--nv);cursor:pointer;text-align:left}
.qa button:hover,.qa button:focus-visible{background:var(--bg);outline:none}
.qa i{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:#FFFBEB;color:#C77700;font-style:normal}

/* ── Loading and motion ── */
.skel{position:relative}
.skel-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:16px}
.skel-card{background:#fff;border:1px solid var(--bd);border-radius:16px;padding:16px 18px}
.skel-card.tall{padding:20px}
.skel i{display:block;height:13px;border-radius:7px;margin:9px 0;background:linear-gradient(90deg,#E4E9F1 0,#F1F4F9 50%,#E4E9F1 100%);background-size:200% 100%;animation:shim 1.3s linear infinite}
.skel-say{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media(max-width:768px){.skel-row{grid-template-columns:repeat(2,minmax(0,1fr))}}
@keyframes shim{to{background-position:-200% 0}}
@keyframes fadeIn{from{opacity:0}}
@keyframes popIn{from{opacity:0;transform:translateY(-6px) scale(.98)}}
@keyframes upIn{from{opacity:0;transform:translateY(12px)}}
@keyframes pageIn{from{opacity:0;transform:translateY(6px)}}
.page-in{animation:pageIn .22s ease-out}
.rm-menu,.ask{animation:popIn .14s ease-out}
.mod{animation:popIn .18s ease-out}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

/* ── Dark mode on every page ── */
html[data-theme=dark]{--bg:#0A1426;--wh:#111D33;--bd:#22314F;--tx:#E2E8F0;--mu:#94A3B8;--lt:#13203A;--nv:#E8EEF8;--nv2:#C9D6EA}
html[data-theme=dark] body{background:var(--bg);color:var(--tx)}
html[data-theme=dark] .topbar,html[data-theme=dark] .card,html[data-theme=dark] .stat,html[data-theme=dark] .kc,html[data-theme=dark] .sp,html[data-theme=dark] .rc,
html[data-theme=dark] .mod,html[data-theme=dark] .mh,html[data-theme=dark] .ask,html[data-theme=dark] .rm-menu,html[data-theme=dark] .cmd,html[data-theme=dark] .qa,
html[data-theme=dark] .pbar,html[data-theme=dark] .toast,html[data-theme=dark] .chip,html[data-theme=dark] .skel-card,html[data-theme=dark] .sec{background:#111D33;border-color:#22314F;color:var(--tx)}
html[data-theme=dark] thead tr,html[data-theme=dark] th{background:#13203A;color:#94A3B8;border-color:#22314F}
html[data-theme=dark] td{border-color:#1B2A44}
html[data-theme=dark] tbody tr:hover,html[data-theme=dark] .cmd-it.on,html[data-theme=dark] .rm-menu .btn:hover{background:#1A2A48}
html[data-theme=dark] .fc,html[data-theme=dark] .fsel,html[data-theme=dark] .srch input,html[data-theme=dark] .lin,html[data-theme=dark] select,html[data-theme=dark] input,html[data-theme=dark] textarea{background:#0E1A30;border-color:#2A3B5C;color:#E2E8F0;color-scheme:dark}
html[data-theme=dark] .b-o{background:#13203A;border-color:#2A3B5C;color:#E2E8F0}
html[data-theme=dark] .b-p{background:#2A3F6B}
html[data-theme=dark] .tabs{background:#13203A}html[data-theme=dark] .tab.on{background:#22314F;color:#fff}
html[data-theme=dark] .tb-search,html[data-theme=dark] .tb-icon,html[data-theme=dark] .tb-date{background:#13203A;border-color:#22314F;color:#CBD5E1}
html[data-theme=dark] .tb-search kbd{background:#0E1A30;border-color:#22314F}
html[data-theme=dark] .chip[aria-pressed="true"]{background:#FFB020;color:#1B1300;border-color:#FFB020}html[data-theme=dark] .chip[aria-pressed="true"] b{color:#1B1300}
html[data-theme=dark] .pbar button.on{background:#22314F}
html[data-theme=dark] .rm-btn:hover,html[data-theme=dark] .rm-btn[aria-expanded="true"]{background:#22314F;border-color:#2A3B5C}
html[data-theme=dark] .gst-tag{background:#13203A;border-color:#2A3B5C;color:#BFDBFE}
html[data-theme=dark] .skel i{background:linear-gradient(90deg,#1B2A44 0,#22314F 50%,#1B2A44 100%);background-size:200% 100%}
html[data-theme=dark] .ask-ov,html[data-theme=dark] .cmd-ov{background:#00000088}
html[data-theme=dark] .cmd-esc,html[data-theme=dark] .cmd-ft{background:#13203A;border-color:#22314F}
/* Panels drawn with a white or very light inline background turn dark too */
html[data-theme=dark] [style*="background: rgb(255, 255, 255)"],html[data-theme=dark] [style*="background-color: rgb(255, 255, 255)"],
html[data-theme=dark] [style*="background: rgb(248, 250, 252)"],html[data-theme=dark] [style*="background: rgb(241, 244, 249)"],
html[data-theme=dark] [style*="background: var(--bg)"],html[data-theme=dark] [style*="background: var(--lt)"]{background:#13203A!important;color:var(--tx)}
html[data-theme=dark] [style*="border: 1px solid rgb(228, 233, 241)"],html[data-theme=dark] [style*="border-color: rgb(228, 233, 241)"]{border-color:#22314F!important}
html[data-theme=dark] .tf .mb,html[data-theme=dark] .tf-sec,html[data-theme=dark] .tf-foot,html[data-theme=dark] .tf-jobs,html[data-theme=dark] .tf-jobs button,html[data-theme=dark] .tf-mode button,html[data-theme=dark] .tf-auto,html[data-theme=dark] .tf-no,html[data-theme=dark] .tf-plus{background:#111D33;border-color:#22314F;color:var(--tx)}
html[data-theme=dark] .tf-sec h3 span,html[data-theme=dark] .tf-mode button[aria-pressed=true]{background:#2A3F6B;color:#fff}
html[data-theme=dark] .as-panel,html[data-theme=dark] .as-list,html[data-theme=dark] .as-hd,html[data-theme=dark] .as-facts,html[data-theme=dark] .as-loan,html[data-theme=dark] .as-seg,html[data-theme=dark] .as-tag,html[data-theme=dark] .as-m .mft,
html[data-theme=dark] .as-act button,html[data-theme=dark] .as-cats button,html[data-theme=dark] .as-chips button,html[data-theme=dark] .as-quick button,html[data-theme=dark] .as-do button,html[data-theme=dark] .as-tiles button,html[data-theme=dark] .as-bar input,html[data-theme=dark] .as-bar select{background:#111D33;border-color:#22314F;color:var(--tx)}
html[data-theme=dark] .as-row:hover{background:#1A2A48}
html[data-theme=dark] .ni.on{background:#ffffff1a}
html[data-theme=dark] .tog.off{background:#2A3B5C}
${DARK_INLINE}
`;
