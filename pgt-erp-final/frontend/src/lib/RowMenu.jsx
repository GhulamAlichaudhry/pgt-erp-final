import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// One ⋯ button per table row. Its menu holds the row's actions, so the list stays calm.
// The menu is placed on the screen itself, so a scrolling table never cuts it off.
export function RowMenu({ children, label = 'More actions' }) {
  const [at, setAt] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const open = !!at;
  const place = () => {
    const r = btn.current.getBoundingClientRect();
    setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right), bottom: r.top });
  };
  useLayoutEffect(() => {
    // Open upwards when there is no room below.
    if (!open || !menu.current) return;
    const h = menu.current.offsetHeight;
    if (at.top + h > window.innerHeight - 8 && at.bottom - h - 6 > 8) {
      menu.current.style.top = `${at.bottom - h - 6}px`;
    }
  }, [open, at]);
  useEffect(() => {
    if (!open) return undefined;
    const close = e => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && (menu.current?.contains(e.target) || btn.current?.contains(e.target))) return;
      setAt(null);
      if (e.type === 'keydown') btn.current?.focus();
    };
    const gone = () => setAt(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', gone, true);
    window.addEventListener('resize', gone);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', gone, true);
      window.removeEventListener('resize', gone);
    };
  }, [open]);
  return (
    <div className="rm" onClick={e => e.stopPropagation()}>
      <button type="button" ref={btn} className="rm-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={label} title={label} onClick={() => (open ? setAt(null) : place())}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div ref={menu} className="rm-menu" role="menu" style={{ top: at.top, right: at.right }}
          onClick={() => setAt(null)}>
          {children}
        </div>
      )}
    </div>
  );
}

// Lines numbers up on the right and gives every cell its column name, so a phone can show
// each row as a card. It only adds data- attributes; React's own markup stays as it is.
const MONEY = /^\s*(Rs\.?\s*)?[-−]?\(?[\d,]+(\.\d+)?\)?\s*(%|kg|t|tons?)?\s*$/i;
// Columns of codes and phone numbers stay on the left even when they are all digits.
const CODE_COL = /phone|mobile|contact|cnic|ntn|strn|reg|vehicle|builty|bilty|invoice|ref|account|\bid\b|^#$/i;
const looksNumber = t => MONEY.test(t) && !/^0\d/.test(t);
function label(table) {
  if (table.closest('.mov') || table.closest('.no-cards')) return;
  const head = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!head) return;
  const names = [];
  for (const th of head.cells) {
    const t = th.textContent.trim();
    for (let k = 0; k < (th.colSpan || 1); k++) names.push(t);
  }
  if (names.length < 3) return;
  if (table.dataset.cards === undefined) table.dataset.cards = '';
  const numCount = new Array(names.length).fill(0);
  const filled = new Array(names.length).fill(0);
  for (const body of table.tBodies) {
    for (const tr of body.rows) {
      let col = 0;
      for (const td of tr.cells) {
        const name = names[col] ?? '';
        if (td.dataset.label !== name) td.dataset.label = name;
        const text = td.textContent.trim();
        if (text && text !== '—') {
          filled[col]++;
          if (looksNumber(text)) numCount[col]++;
        }
        col += td.colSpan || 1;
      }
    }
  }
  const isNum = names.map((n, i) => filled[i] > 0 && numCount[i] / filled[i] >= 0.8 && !CODE_COL.test(n));
  const mark = (el, on) => { if (on) { if (el.dataset.num === undefined) el.dataset.num = ''; } else if (el.dataset.num !== undefined) delete el.dataset.num; };
  let col = 0;
  for (const th of head.cells) { mark(th, isNum[col] && (th.colSpan || 1) === 1); col += th.colSpan || 1; }
  for (const body of table.tBodies) {
    for (const tr of body.rows) {
      let c = 0;
      for (const td of tr.cells) { mark(td, isNum[c] && (td.colSpan || 1) === 1); c += td.colSpan || 1; }
    }
  }
}

export function useTableHelper(root = document.body) {
  useEffect(() => {
    let queued = false;
    const run = () => {
      queued = false;
      document.querySelectorAll('.page table').forEach(label);
    };
    const obs = new MutationObserver(muts => {
      // Ignore the attributes this helper writes itself.
      if (muts.every(m => m.type === 'attributes')) return;
      if (!queued) { queued = true; requestAnimationFrame(run); }
    });
    obs.observe(root, { childList: true, subtree: true, characterData: true });
    run();
    return () => obs.disconnect();
  }, [root]);
}
