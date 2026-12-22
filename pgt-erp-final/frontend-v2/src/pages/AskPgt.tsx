import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { Card, EmptyState, PageHeader, Skeleton } from '../components/ui';
import { Icon } from '../components/Icon';

type Msg = {
  role: 'user' | 'assistant'; text: string;
  table?: { title: string; columns: string[]; rows: (string | number)[][] };
  links?: { page: string; label: string }[];
  followUps?: string[];
  engine?: string;
};

const suggestions = [
  'What is our cash position this month?',
  'Show the 30-day cash forecast',
  'Which clients owe the most?',
  'Show profit and loss this month',
  'Which trips have low margin?',
  'Show current anomalies',
];

export function AskPgt() {
  const navigate = useNavigate();
  const status = useAsync(() => api.agentStatus(), []);
  const alerts = useAsync(() => api.agentAlerts(), []);
  const [engine, setEngine] = useState<'insights' | 'ai'>('insights');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const scroll = () => window.setTimeout(() => logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }), 30);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setMessages(m => [...m, { role: 'user', text: question }]);
    setInput('');
    setBusy(true);
    scroll();
    try {
      const res = engine === 'insights'
        ? await api.intelligenceAsk(question)
        : await api.agentChat(question);
      setMessages(m => [...m, {
        role: 'assistant',
        text: res?.answer || 'No answer returned.',
        table: res?.table, links: res?.links, followUps: res?.followUps,
        engine: engine === 'insights' ? 'PGT Intelligence' : 'AI copilot',
      }]);
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', text: e instanceof Error ? `⚠️ ${e.message}` : 'Something went wrong.' }]);
    } finally {
      setBusy(false);
      scroll();
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void send(input); };

  return <>
    <PageHeader eyebrow="Intelligence" title="Ask PGT" sub="Ask questions in plain language. Answers are grounded in your live ERP data."
      actions={<div className="row" style={{ gap: 8 }}>
        <button className={`chip ${engine === 'insights' ? 'active' : ''}`} onClick={() => setEngine('insights')}>PGT Intelligence</button>
        <button className={`chip ${engine === 'ai' ? 'active' : ''}`} onClick={() => setEngine('ai')}>AI copilot</button>
      </div>} />

    {engine === 'ai' && status.data?.enabled === false &&
      <div className="note" style={{ marginBottom: 12 }}>AI copilot is disabled — set <code>AI_API_KEY</code> in the backend <code>.env</code>. PGT Intelligence works without it.</div>}

    <div className="grid grid-main">
      <Card tight>
        <div className="chat-wrap">
          <div className="chat-log" ref={logRef}>
            {messages.length === 0 && <>
              <div className="empty" style={{ paddingBottom: 8 }}>
                <Icon name="sparkles" size={32} />
                <strong style={{ fontSize: 16 }}>How can I help today?</strong>
                <span>{engine === 'insights' ? 'Deterministic answers from live data — no AI key needed.' : 'AI copilot with read-only access to your reports.'}</span>
              </div>
              <div className="row wrap center" style={{ gap: 8, padding: '0 20px 18px' }}>
                {suggestions.map(s => <button key={s} className="chip" onClick={() => void send(s)}>{s}</button>)}
              </div>
            </>}
            {messages.map((m, i) => <div key={i} className={`chat-msg ${m.role}`}>
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
              {m.table && <div style={{ marginTop: 10, overflowX: 'auto' }}>
                <table style={{ fontSize: 11 }}>
                  <thead><tr>{m.table.columns.map((c, j) => <th key={j}>{c}</th>)}</tr></thead>
                  <tbody>{m.table.rows.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{String(cell)}</td>)}</tr>)}</tbody>
                </table>
              </div>}
              {!!m.links?.length && <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                {m.links.map(l => <button key={l.page} className="chip" onClick={() => navigate(`/${l.page}`)}>{l.label} →</button>)}
              </div>}
              {!!m.followUps?.length && <div className="col" style={{ gap: 5, marginTop: 9 }}>
                <span className="muted" style={{ fontSize: 10 }}>FOLLOW UPS</span>
                {m.followUps.map(q => <button key={q} className="chip" style={{ textAlign: 'left' }} onClick={() => void send(q)}>{q}</button>)}
              </div>}
              {m.engine && <div className="muted" style={{ fontSize: 10, marginTop: 8 }}>{m.engine}</div>}
            </div>)}
            {busy && <div className="chat-msg assistant"><span className="row"><span className="skeleton" style={{ width: 8, height: 8, borderRadius: 50, marginRight: 8 }} /> Thinking…</span></div>}
          </div>
          <form className="chat-composer" onSubmit={submit}>
            <input className="input" placeholder="Ask about trips, clients, cash flow…" value={input} onChange={e => setInput(e.target.value)} disabled={busy} />
            <button className="btn btn-primary" type="submit" disabled={busy || !input.trim()}><Icon name="up" size={16} /></button>
          </form>
        </div>
      </Card>
      <div className="stack">
        <Card title="Live alerts" desc="Signals from your data" tight>
          {alerts.loading ? <div style={{ padding: 18 }}><Skeleton className="skel-line" /><Skeleton className="skel-line" /><Skeleton className="skel-line" /></div>
            : alerts.data?.length ? <div className="col" style={{ padding: 16, gap: 12 }}>
              {alerts.data.slice(0, 8).map((a, i) => <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                <Icon name="alert" size={16} style={{ color: 'var(--warning)', flex: '0 0 auto', marginTop: 2 }} />
                <span style={{ fontSize: 12 }}>{a.message || a.title || String(a)}</span>
              </div>)}
            </div> : <EmptyState icon="check" title="No alerts" text="Everything looks healthy." />}
        </Card>
        <Card title="What PGT can do">
          <div className="col" style={{ gap: 11, fontSize: 13 }}>
            {[['gauge', '30/60/90-day cash forecast'], ['reports', 'Natural-language analytics'], ['clients', 'Client balances and ageing'], ['activity', 'Anomaly detection'], ['lock', 'Read-only, role-aware access']].map(([icon, label]) => (
              <div className="row" key={label}><Icon name={icon as any} size={16} style={{ color: 'var(--brand)' }} /><span>{label}</span></div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  </>;
}
