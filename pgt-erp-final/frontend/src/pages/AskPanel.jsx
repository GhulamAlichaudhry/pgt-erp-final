import { useEffect, useRef, useState } from 'react';
import * as API from '../api.js';
import NavIcon from '../lib/NavIcon.jsx';
import { EN, UR, UI } from '../lib/askLabels.js';
import { transcriptFromResults, voiceDecision, localeFor } from '../lib/voiceInput.js';
import { payrollNote } from '../lib/payrollMonth.js';

const CSS = `
.aq-fab{position:fixed;right:18px;bottom:18px;z-index:180;display:flex;align-items:center;gap:9px;height:52px;padding:0 20px 0 16px;border:none;border-radius:99px;background:#FFB020;color:#1B1300;font:700 14px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 10px 28px -6px #0D1A3380}
.aq-back{position:fixed;inset:0;z-index:189;background:#0D1A3366}
.aq{position:fixed;z-index:190;top:0;right:0;bottom:0;width:min(480px,100vw);display:flex;flex-direction:column;background:#F1F4F9;color:#0D1A33;box-shadow:-20px 0 60px #0D1A3355;font-variant-numeric:tabular-nums}
.aq[dir=rtl]{font-family:'DM Sans','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif;line-height:1.75}
.aq button{font-family:inherit;cursor:pointer}
.aq button:focus-visible,.aq input:focus-visible,.aq-fab:focus-visible{outline:2px solid #1E40AF;outline-offset:2px}
.aq-top{background:radial-gradient(90% 160% at 100% 0%,#243558 0%,transparent 60%),#0D1A33;color:#fff;padding:14px 16px 12px}
.aq-bar{display:flex;align-items:center;gap:8px}
.aq-bar h2{flex:1;font-family:'Sora','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif;font-size:20px;font-weight:700}
.aq-ib{min-width:40px;height:40px;padding:0 12px;border-radius:11px;border:1px solid #FFFFFF2B;background:#FFFFFF12;color:#fff;display:grid;place-items:center;font-size:13px;font-weight:600}
.aq-ib.on{background:#FFB020;color:#1B1300;border-color:#FFB020}
.aq-chips{display:flex;gap:7px;overflow-x:auto;margin:12px -16px 0;padding:0 16px 2px;scrollbar-width:none}
.aq-chips button{flex-shrink:0;height:38px;padding:0 14px;border-radius:99px;border:1px solid #FFFFFF2B;background:none;color:#CBD5E1;font-size:13px;font-weight:600}
.aq-chips button.on{background:#fff;color:#0D1A33;border-color:#fff}
.aq-dates{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px}
.aq-dates input{flex:1;min-width:0;height:40px;border-radius:10px;border:1px solid #FFFFFF2B;background:#FFFFFF12;color:#fff;color-scheme:dark;padding:0 9px;font:inherit}
.aq-dates button{height:40px;padding:0 14px;border-radius:10px;border:none;background:#FFB020;color:#1B1300;font-weight:700}
.aq-body{flex:1;overflow-y:auto;padding:14px 16px 20px;overscroll-behavior:contain}
.aq-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:16px}
.aq-tiles button{min-height:72px;padding:9px 4px;border-radius:15px;border:1px solid #E4E9F1;background:#fff;color:#0D1A33;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:600;line-height:1.3;text-align:center}
.aq-tiles button svg{color:#1E40AF}
.aq-tiles button.on{background:#0D1A33;color:#fff;border-color:#0D1A33}
.aq-tiles button.on svg{color:#FFB020}
.aq-q{font-size:14px;color:#64748B;margin-bottom:8px;overflow-wrap:anywhere}
.aq-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.aq-h h3{font-family:'Sora','Noto Naskh Arabic','Segoe UI',Tahoma,sans-serif;font-size:16px;font-weight:700}
.aq-h span{font-size:13px;color:#64748B}
.aq-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.aq-card{background:#fff;border:1px solid #E4E9F1;border-radius:16px;padding:13px 14px;min-width:0}
.aq-card.lead{grid-column:1/-1;background:#0D1A33;color:#fff;border-color:#0D1A33}
.aq-card p{font-size:13px;color:#64748B}
.aq-card.lead p,.aq-card.lead small{color:#B6C0D3}
.aq-card b{display:block;font-family:'Sora',sans-serif;font-size:20px;font-weight:700;letter-spacing:-.4px;line-height:1.35;overflow-wrap:anywhere}
.aq-card.lead b{font-size:26px;letter-spacing:-1px}
.aq-card.neg b{color:#991B1B}.aq-card.lead.neg b{color:#FECACA}
.aq-card small{display:block;font-size:13px;color:#64748B;margin-top:2px}
.aq-text{background:#fff;border:1px solid #E4E9F1;border-radius:16px;padding:14px 16px;font-size:16px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.aq-note{background:#FFFBEB;color:#92400E;border-radius:12px;padding:10px 13px;font-size:13px;margin-top:10px}
.aq-t{background:#fff;border:1px solid #E4E9F1;border-radius:16px;margin-top:12px;overflow:hidden}
.aq-t h4{font-size:14px;font-weight:700;padding:13px 14px 5px}
.aq-t div{overflow-x:auto}
.aq .aq-t table{width:100%;border-collapse:collapse}
.aq .aq-t thead tr{background:none}
.aq .aq-t th,.aq .aq-t td{padding:8px 14px;font-size:13px;text-align:start;border-bottom:1px solid #F1F4F9;white-space:nowrap;line-height:1.5}
.aq .aq-t th{font-size:13px;color:#64748B;font-weight:500}
.aq .aq-t td.num,.aq .aq-t th.num{text-align:end;font-weight:600}
.aq .aq-t td.wide{white-space:normal;min-width:120px;overflow-wrap:anywhere}
.aq-t button{width:100%;min-height:42px;border:none;background:none;color:#1D4ED8;font-size:13px;font-weight:600}
.aq-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.aq-links button{min-height:40px;padding:0 15px;border-radius:11px;border:1px solid #CBD5E1;background:#fff;color:#0D1A33;font-size:13px;font-weight:600}
.aq-foot{background:#fff;border-top:1px solid #E4E9F1;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
.aq-foot form{display:flex;gap:8px;align-items:center}
.aq-foot input{flex:1;min-width:0;height:48px;border:1px solid #CBD5E1;border-radius:14px;padding:0 14px;font:inherit;font-size:16px;background:#F8FAFC;color:#0D1A33}
.aq-mic,.aq-go{flex-shrink:0;width:52px;height:52px;border-radius:50%;border:none;display:grid;place-items:center;background:#FFB020;color:#1B1300}
.aq-go{background:#0D1A33;color:#fff}
.aq-mic.live{background:#991B1B;color:#fff;animation:aqp 1.3s ease-out infinite}
@keyframes aqp{0%{box-shadow:0 0 0 0 #991B1B80}100%{box-shadow:0 0 0 16px #991B1B00}}
.aq-hear{font-size:14px;color:#0D1A33;padding:2px 6px 9px;min-height:30px}
.aq-hint{font-size:13px;color:#92400E;padding:2px 6px 9px}
.aq-voice-options{display:flex;gap:8px;align-items:center;justify-content:space-between;font-size:12px;color:#64748B;margin:0 3px 7px;flex-wrap:wrap}
.aq-voice-options label{display:flex;align-items:center;gap:5px;cursor:pointer}
.aq-voice-options input{width:15px;height:15px;flex:none;padding:0;accent-color:#1D4ED8}
.aq-hear{background:#EFF6FF;border-radius:9px;padding:8px 10px;margin-bottom:7px}
.aq-text.direct{margin:0 0 12px;border-left:3px solid #FFB020;font-size:15px}
.aq-examples{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.aq-examples button{border:1px solid #D5DDE9;background:#fff;border-radius:9px;padding:7px 9px;font-size:12px;color:#1E40AF}
@media(max-width:360px){.aq-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}.aq-card.lead b{font-size:26px}.aq-card b{font-size:16px}}
@media(max-width:480px){.aq .aq-t th,.aq .aq-t td{padding:8px 7px}.aq .aq-t th:first-child,.aq .aq-t td:first-child{padding-inline-start:14px}.aq .aq-t th:last-child,.aq .aq-t td:last-child{padding-inline-end:14px}.aq .aq-t td.wide{min-width:86px}}
@media(prefers-reduced-motion:reduce){.aq-mic.live{animation:none}}
`;

const PRESETS = ['today', 'yesterday', '7d', '15d', '30d', 'month', 'lastmonth', 'year', 'lastyear', '365d', 'all'];
const ICON = { overview: 'dashboard', trips: 'trips', expenses: 'expenses', received: 'down', paid: 'up', profit: 'reports', receivables: 'clients', payables: 'vendors', cash: 'expenses', staff: 'staff', assets: 'assets' };
const GLYPH = {
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  stop: 'M7 7h10v10H7z',
  send: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 4v14M6 12l6 6 6-6',
  up: 'M12 20V6M6 12l6-6 6 6',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
};
const Glyph = ({ d, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={GLYPH[d]} /></svg>
);
const TopicIcon = ({ topic }) => (GLYPH[ICON[topic]] ? <Glyph d={ICON[topic]} size={18} /> : <NavIcon id={ICON[topic]} />);

const grouped = n => Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-PK');
const pkr = n => `${n < 0 ? '−' : ''}Rs ${grouped(n)}`;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

function voiceFor(lang) {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  return voices.find(v => v.lang?.toLowerCase().startsWith(lang)) || null;
}

function DataTable({ table, ui, labels }) {
  const [all, setAll] = useState(false);
  if (!table.rows.length) return null;
  const rows = all ? table.rows : table.rows.slice(0, 6);
  const numeric = col => ['amount', 'freight', 'people', 'days'].includes(col) || (col === 'trips' && table.id === 'statuses');
  const show = v => {
    if (v && typeof v === 'object') return v.key ? labels[v.key] || v.key : String(v.count);
    if (typeof v === 'number') return <bdi dir="ltr">{pkr(v)}</bdi>;
    return <bdi>{ui.status[v] || v}</bdi>;
  };
  return (
    <div className="aq-t">
      <h4>{ui.tables[table.id] || table.title || table.id}</h4>
      <div>
        <table>
          <thead><tr>{table.columns.map(c => <th key={c} className={numeric(c) ? 'num' : ''}>{ui.columns[c] ?? c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={numeric(table.columns[j]) ? 'num' : ['detail', 'category', 'party', 'client'].includes(table.columns[j]) ? 'wide' : ''}>{show(v)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {table.rows.length > 6 && <button type="button" onClick={() => setAll(!all)}>{all ? ui.less : `${ui.all} (${table.rows.length})`}</button>}
      {all && table.total > table.rows.length && <p className="aq-note" style={{ margin: 10 }}>{ui.first} {table.rows.length}, {ui.of} {table.total}</p>}
    </div>
  );
}

function Report({ report, ui, labels }) {
  const title = report.party || ui.topics[report.topic] || '';
  return (
    <>
      <div className="aq-h"><h3>{title}</h3><span><bdi>{report.asOf ? ui.asOf+' '+report.asOf : report.period}</bdi></span></div>
      <div className="aq-cards">
        {report.cards.map((c, i) => {
          const change = c.prev ? Math.round(((c.value - c.prev) / Math.abs(c.prev)) * 100) : null;
          return (
            <div key={c.id} className={`aq-card${i === 0 && report.topic !== 'overview' ? ' lead' : ''}${c.value < 0 ? ' neg' : ''}`}>
              <p>{labels[c.id] || c.id}</p>
              <b><bdi dir="ltr">{c.kind === 'money' ? pkr(c.value) : grouped(c.value)}</bdi></b>
              {c.note && <small><bdi>{c.note}</bdi></small>}
              {c.prev != null && <small>{ui.before}: <bdi>{c.kind === 'money' ? pkr(c.prev) : grouped(c.prev)}</bdi>{change != null && change !== 0 && <> <bdi>({change > 0 ? '+' : '−'}{Math.abs(change)}%)</bdi></>}</small>}
            </div>
          );
        })}
      </div>
      {report.warning === 'noPayroll' && <div className="aq-note">{ui.noPayroll}</div>}
      {report.warning === 'missingPayroll' && <div className="aq-note">{payrollNote(report.missingPayroll, ui.lang)}</div>}
      {report.truncated && <div className="aq-note">{ui.capped}</div>}
      {report.topic !== 'cash' && !report.cards.some(c=>c.value!==0) && !report.tables.some(t => t.rows.length) && <div className="aq-note">{ui.empty}</div>}
      {report.tables.map(t => <DataTable key={`${report.topic}-${report.from}-${report.to}-${t.id}`} table={t} ui={ui} labels={labels} />)}
    </>
  );
}

function Panel({ status, onClose, onNavigate, canOpen }) {
  const [lang, setLang] = useState(() => (store.get('pgt_ask_lang') === 'ur' ? 'ur' : 'en'));
  const [aloud, setAloud] = useState(() => store.get('pgt_ask_aloud') !== 'off');
  const [preset, setPreset] = useState('today');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [topic, setTopic] = useState('overview');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [autoVoice, setAutoVoice] = useState(() => store.get('pgt_voice_auto') !== 'off');
  const [listening, setListening] = useState(''); // '' | 'wait' | 'on'
  const [heard, setHeard] = useState('');
  const [hint, setHint] = useState('');
  const history = useRef([]);
  const ticket = useRef(0);
  const mic = useRef(null);
  const body = useRef(null);
  const field = useRef(null);
  const spokenInput = useRef(false);
  const activeMic = useRef(null);
  const ui = UI[lang];
  const answerLang = result?.lang || lang;
  const topics = status.topics?.length ? status.topics : ['overview'];

  const hush = () => window.speechSynthesis?.cancel?.();
  const say = (text, inLang) => {
    if (!window.speechSynthesis || !text) return;
    hush();
    const voice = voiceFor(inLang);
    if (!voice && inLang==='ur') { setHint(ui.noVoice); return; }
    const u = new SpeechSynthesisUtterance(text.replace(/\bRs\s*/gi,inLang==='ur'?'':'rupees '));
    if(voice)u.voice=voice;
    u.lang=voice?.lang || localeFor(inLang); u.rate=.94;
    u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))setHint(ui.noVoice)};
    window.speechSynthesis.speak(u);
  };

  // Only the newest request may change the screen.
  const run = async (question, call) => {
    const mine = ++ticket.current;
    setBusy(true); setHint(''); hush();
    try {
      const { data } = await call();
      if (mine !== ticket.current) return null;
      setResult({ ...data, question });
      body.current?.scrollTo?.({ top: 0 });
      return data;
    } catch (e) {
      if (mine === ticket.current) setResult({ answer: e.status && e.status < 500 ? e.message : ui.failed, question, lang });
      return null;
    } finally {
      if (mine === ticket.current) setBusy(false);
    }
  };
  const quick = (t, period, inLang = lang) => {
    setTopic(t);
    const range = period.preset === 'custom' ? { from: period.from, to: period.to } : { preset: period.preset };
    return run('', () => API.quickReport({ topic: t, lang: inLang, ...range }));
  };
  const period = () => (preset === 'custom' && dates.from ? { preset, ...dates } : { preset: preset === 'custom' ? 'today' : preset });

  const ask = async (text, spoken) => {
    const question = String(text || '').trim();
    if (!question) return;
    setInput('');
    const data = await run(question, () => API.askAgent(question, history.current.slice(-8), { lang, ...period(), spoken:!!spoken }));
    if (!data) return;
    history.current.push({ role: 'user', content: question }, { role: 'assistant', content: data.answer });
    if (data.report) {
      if (ui.topics[data.report.topic]) setTopic(data.report.topic);
      if (PRESETS.includes(data.report.preset)) setPreset(data.report.preset);
      else if (data.report.preset && data.report.from) { setPreset('custom'); setDates({ from: data.report.from, to: data.report.to }); }
    }
    if (spoken && aloud) say(data.answer, data.lang || lang);
    spokenInput.current=false;
  };

  // A clear final transcript can be sent hands-free; ambiguous or partial
  // speech remains editable. No microphone error permanently disables retry.
  const useKeyboard = message => { setHint(message); field.current?.focus(); };
  const listen = () => {
    if (listening) { activeMic.current?.stop(); return; }
    if (!Recognition) { useKeyboard(ui.noMic); return; }
    hush(); setHint(''); setHeard(''); spokenInput.current=false;
    const r = new Recognition();
    r.lang = localeFor(lang);
    r.interimResults = true; r.continuous = false; r.maxAlternatives=3;
    let transcript={text:'',final:'',complete:false,confidence:null}, problem='', done=false;
    let waiting, speaking, stopping;
    const cleanup=()=>{clearTimeout(waiting);clearTimeout(speaking);clearTimeout(stopping);};
    const finish = () => {
      if(done)return;
      done=true; cleanup(); mic.current=null; activeMic.current=null;
      setListening(''); setHeard('');
      const decision=voiceDecision(transcript,{auto:autoVoice,error:problem});
      if(decision.action==='ask') { ask(decision.text,true); return; }
      if(decision.action==='review') {
        spokenInput.current=true; setInput(decision.text);
        setHint(lang==='ur'?'سوال چیک کریں، ضرورت ہو تو درست کریں، پھر پوچھیں۔':'Check what I heard. Edit it if needed, then press Ask.');
        field.current?.focus(); return;
      }
      if(problem==='not-allowed'||problem==='service-not-allowed')useKeyboard(ui.micBlocked);
      else if(problem==='network')setHint(ui.micNetwork);
      else if(problem==='aborted')setHint('');
      else if(problem==='silent'||problem==='audio-capture'||problem==='failed')useKeyboard(ui.noMic);
      else setHint(ui.heardNothing);
    };
    const stop=()=>{try{r.stop()}catch{finish();return;} clearTimeout(stopping);stopping=setTimeout(()=>{problem=problem||'silent';finish();try{r.abort()}catch{}},3000);};
    const cancel=()=>{done=true;cleanup();r.onend=null;r.onerror=null;r.onresult=null;try{r.abort()}catch{};mic.current=null;activeMic.current=null;};
    activeMic.current={stop,cancel};
    waiting=setTimeout(()=>{problem='silent';finish();try{r.abort()}catch{}},10000);
    r.onstart=()=>{clearTimeout(waiting);if(!done){setListening('on');speaking=setTimeout(stop,30000);}};
    r.onresult=e=>{if(done)return;clearTimeout(waiting);transcript=transcriptFromResults(e.results);setHeard(transcript.text);};
    r.onerror=e=>{problem=e.error||'failed';finish();};
    r.onend=finish;
    mic.current=r;setListening('wait');
    try{r.start();}catch{problem='failed';finish();}
  };

  useEffect(() => {
    quick('overview', { preset: 'today' });
    window.speechSynthesis?.getVoices?.(); // voices load in the background on first use
    const esc = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); ticket.current += 1; activeMic.current?.cancel(); hush(); };
    // Runs once when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchLang = () => {
    activeMic.current?.cancel(); setListening(''); setHeard(''); hush();
    const next = lang === 'ur' ? 'en' : 'ur';
    setLang(next); store.set('pgt_ask_lang', next); setHint('');
    quick(topics.includes(topic) ? topic : 'overview', period(), next);
  };
  const pages = result?.report ? [result.report.page] : (result?.links || []).map(l => l.page);
  const shownUi = UI[answerLang] || ui;

  return (
    <>
      <div className="aq-back" onClick={onClose} />
      <div className="aq" role="dialog" aria-modal="true" aria-label={ui.title} dir={lang === 'ur' ? 'rtl' : 'ltr'} lang={lang}>
        <div className="aq-top">
          <div className="aq-bar">
            <h2>{ui.title}</h2>
            <button type="button" className="aq-ib" onClick={switchLang}>{ui.other}</button>
            <button type="button" className={`aq-ib ${aloud ? 'on' : ''}`} aria-pressed={aloud} aria-label={aloud ? ui.soundOff : ui.sound} title={aloud ? ui.soundOff : ui.sound}
              onClick={() => { const v = !aloud; setAloud(v); store.set('pgt_ask_aloud', v ? 'on' : 'off'); if (v && result?.answer) say(result.answer, answerLang); else hush(); }}><Glyph d={aloud ? 'sound' : 'mute'} /></button>
            <button type="button" className="aq-ib" onClick={onClose} aria-label={ui.close}><Glyph d="close" /></button>
          </div>
          <div className="aq-chips">
            {PRESETS.map(p => <button type="button" key={p} className={preset === p ? 'on' : ''} aria-pressed={preset === p} onClick={() => { setPreset(p); quick(topic, { preset: p }); }}>{ui.presets[p]}</button>)}
            <button type="button" className={preset === 'custom' ? 'on' : ''} aria-pressed={preset === 'custom'} onClick={() => setPreset('custom')}>{ui.custom}</button>
          </div>
          {preset === 'custom' && (
            <form className="aq-dates" onSubmit={e => { e.preventDefault(); if (dates.from) quick(topic, { preset: 'custom', ...dates }); }}>
              <input type="date" aria-label={ui.from} value={dates.from} onChange={e => setDates({ ...dates, from: e.target.value })} required />
              <input type="date" aria-label={ui.to} value={dates.to} onChange={e => setDates({ ...dates, to: e.target.value })} />
              <button type="submit">{ui.show}</button>
            </form>
          )}
        </div>
        <div className="aq-body" ref={body} aria-busy={busy}>
          <div className="aq-tiles">
            {topics.map(t => <button type="button" key={t} className={topic === t && !result?.report?.party ? 'on' : ''} aria-pressed={topic === t && !result?.report?.party} onClick={() => quick(t, period())}><TopicIcon topic={t} />{ui.topics[t]}</button>)}
          </div>
          <div aria-live="polite" style={{ opacity: busy && result ? 0.45 : 1 }}>
            {!result?.question&&!busy&&<div className="aq-examples">{(lang==='ur'?['اس مہینے کا منافع؟','ابھی کتنے ٹرپس راستے میں ہیں؟','اثاثوں کی قیمت کیا ہے؟']:['Profit this month','How many trips are on the road now?','What are our assets worth?']).map(q=><button type="button" key={q} onClick={()=>ask(q,false)}>{q}</button>)}</div>}
            {result?.question && <div className="aq-q"><bdi>“{result.question}”</bdi></div>}
            {!result && busy && <div className="aq-q">{ui.loading}</div>}
            {result && !result.report && <div className="aq-text" dir="auto">{result.answer}</div>}
            {result?.report && result.question && <div className="aq-text direct" dir="auto">{result.answer}</div>}
            {result?.report && <div dir={answerLang === 'ur' ? 'rtl' : 'ltr'}><Report report={result.report} ui={shownUi} labels={answerLang === 'ur' ? UR : EN} /></div>}
            {(result?.tables || []).map((t, i) => <DataTable key={i} table={{ id: t.title, total: t.rows.length, ...t }} ui={shownUi} labels={EN} />)}
            <div className="aq-links">{pages.filter(p => canOpen?.(p)).map(p => <button type="button" key={p} onClick={() => { onClose(); onNavigate?.(p); }}>{ui.open}: {{ dashboard: 'Dashboard', trips: 'Log Book', expenses: 'Cash Flow', clients: 'Clients', vendors: 'Vendors', reports: 'Reports', assets: 'Assets', staff: 'Staff', fbr: 'FBR' }[p] || p}</button>)}</div>
          </div>
        </div>
        <div className="aq-foot">
          {listening && <div className="aq-hear" dir="auto">{heard || (listening === 'on' ? ui.listening : ui.micWait)}</div>}
          {!listening && hint && <div className="aq-hint" role="status">{hint}</div>}
          <div className="aq-voice-options"><span>{lang==='ur'?'مائیک: اردو (پاکستان)':'Mic: English (South Asia)'}</span><label><input type="checkbox" checked={autoVoice} onChange={e=>{setAutoVoice(e.target.checked);store.set('pgt_voice_auto',e.target.checked?'on':'off')}}/>{lang==='ur'?'واضح آواز خود بھیجیں':'Auto-send clear voice'}</label></div>
          <form onSubmit={e => { e.preventDefault(); if(listening){activeMic.current?.cancel();setListening('');setHeard('');} ask(input, spokenInput.current); }}>
            <input ref={field} value={input} onChange={e => setInput(e.target.value)} placeholder={ui.ask} aria-label={ui.ask} dir="auto" maxLength={500} />
            {input.trim() && !listening
              ? <button type="submit" className="aq-go" aria-label={ui.send}><Glyph d="send" size={22} /></button>
              : <button type="button" className={`aq-mic ${listening === 'on' ? 'live' : ''}`} onClick={listen} aria-label={listening ? ui.stop : ui.tapMic}><Glyph d={listening ? 'stop' : 'mic'} size={24} /></button>}
          </form>
        </div>
      </div>
    </>
  );
}

export function AskPgt({ onNavigate, canOpen }) {
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    API.agentStatus().then(res => { if (live) setStatus(res); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!status?.enabled) return null;
  return (
    <div className="no-print">
      <style>{CSS}</style>
      {!open && <button type="button" className="aq-fab" onClick={() => setOpen(true)}><Glyph d="mic" size={21} />Ask PGT</button>}
      {open && <Panel status={status} onClose={() => setOpen(false)} onNavigate={onNavigate} canOpen={canOpen} />}
    </div>
  );
}
