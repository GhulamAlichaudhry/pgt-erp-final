import { useEffect, useRef, useState } from 'react';

// Questions and notices in the app's own style, in place of the browser's grey pop-ups.
// ask() answers true or false; tell() only shows a message. Both wait in line, one at a time.
let show = null;
const waiting = [];
const add = item => (show ? show(item) : waiting.push(item));

/** Resolves true for the yes button (or Enter), false for the other (or Escape). */
export const ask = (text, { yes = 'Yes, go ahead', no = 'Cancel', danger = false } = {}) =>
  new Promise(resolve => add({ text: String(text ?? ''), yes, no, danger, resolve }));

/** A message with one OK button. */
export const tell = (text, { ok = 'OK' } = {}) =>
  new Promise(resolve => add({ text: String(text ?? ''), yes: ok, no: null, resolve: () => resolve() }));

/** Picks yes and danger words from what the question is about. */
export const askTo = (text, yes, opts = {}) => ask(text, { yes, ...opts });

export function AskHost() {
  const [list, setList] = useState([]);
  const yesRef = useRef(null);
  useEffect(() => {
    show = item => setList(l => [...l, item]);
    waiting.splice(0).forEach(show);
    return () => { show = null; };
  }, []);
  const cur = list[0];
  useEffect(() => { if (cur) setTimeout(() => yesRef.current?.focus(), 20); }, [cur]);
  if (!cur) return null;
  const done = v => { setList(l => l.slice(1)); cur.resolve(v); };
  // The first paragraph is the heading; the rest explains it.
  const [head, ...rest] = cur.text.split(/\n\s*\n/);
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); done(false); }
  };
  return (
    <div className="ask-ov" role="presentation" onKeyDown={onKey}>
      <div className="ask" role={cur.no ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="ask-head">
        <div id="ask-head" className="ask-head">{head}</div>
        {rest.length > 0 && <div className="ask-body">{rest.join('\n\n')}</div>}
        <div className="ask-row">
          {cur.no && <button type="button" className="btn b-o" onClick={() => done(false)}>{cur.no}</button>}
          <button type="button" ref={yesRef} className={`btn ${cur.danger ? 'b-r ask-danger' : 'b-p'}`} onClick={() => done(true)}>{cur.yes}</button>
        </div>
      </div>
    </div>
  );
}

export const ASK_CSS = `
.ask-ov{position:fixed;inset:0;z-index:1000;background:#0D1A3366;display:flex;align-items:center;justify-content:center;padding:18px;backdrop-filter:blur(2px)}
.ask{width:100%;max-width:440px;background:#fff;border-radius:18px;box-shadow:0 30px 70px -30px #0D1A3399;padding:20px 22px 18px}
.ask-head{font:700 16px/1.35 'Sora',sans-serif;color:var(--nv);white-space:pre-line}
.ask-body{margin-top:8px;font-size:14px;line-height:1.55;color:var(--tx);white-space:pre-line}
.ask-row{display:flex;justify-content:flex-end;gap:10px;margin-top:18px;flex-wrap:wrap}
.ask-row .btn{min-height:42px;justify-content:center}
.ask-danger{background:var(--rd)!important;color:#fff!important}
@media(max-width:560px){.ask{border-radius:18px 18px 0 0;align-self:flex-end}.ask-ov{padding:0}.ask-row .btn{flex:1}}
`;
