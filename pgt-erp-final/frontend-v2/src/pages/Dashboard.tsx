import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { compact, dateLabel, money, statusTone } from '../lib/format';
import { lowMarginActiveTrips, MARGIN_WARN_PCT } from '../lib/formulas';
import { Badge, Card, EmptyState, PageHeader, StatSkeleton, TableSkeleton } from '../components/ui';
import { RankBars } from '../components/charts';
import { Icon } from '../components/Icon';

const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STATUS_COLORS: Record<string, string> = {
  Booked: '#1A4480', 'In Transit': '#B98400', Delivered: '#4A7C59', Invoiced: '#3E648D', Paid: '#2E6244',
};
const FLEET_STATUS = [
  { label: 'On Trip', color: '#1A4480' },
  { label: 'Available', color: '#4A7C59' },
  { label: 'Maintenance', color: '#C0392B' },
  { label: 'Inactive', color: '#8C8F96' },
];
type MonthDatum = { m: string; key: string; yr: number; rev: number; cost: number; prof: number; exp: number };

function fmtAmt(v: number) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(Math.round(n));
}

function MiniBars({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(...data, 1);
  return <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 26, width: 74 }}>
    {data.map((v, i) => <div key={i} style={{
      flex: 1, height: `${Math.max((Math.max(v, 0) / max) * 100, 8)}%`,
      background: i === data.length - 1 ? color : 'var(--surface-3)', borderRadius: '3px 3px 0 0',
    }} />)}
  </div>;
}

export function Dashboard() {
  const navigate = useNavigate();
  const [dMo, setDMo] = useState('');
  const [dYr, setDYr] = useState('');
  const [dFrom, setDFrom] = useState('');
  const [dTo, setDTo] = useState('');
  const hasFilter = !!(dMo || dYr || dFrom || dTo);
  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (dFrom) p.from = dFrom;
    if (dTo) p.to = dTo;
    if (dMo) p.month = dMo;
    if (dYr) p.year = dYr;
    return p;
  }, [dMo, dYr, dFrom, dTo]);

  const { data, loading, error, reload } = useAsync(() => api.overview(params), [params]);
  const allTrips = useAsync(() => api.trips({ all: true }).then(r => r.data || []), []);
  const fleet = useAsync(() => api.fleet(), []);
  const clients = useAsync(() => api.clients(), []);
  const vendors = useAsync(() => api.vendors(), []);
  const alerts = useAsync(() => api.agentAlerts().catch(() => []), []);
  const briefing = useAsync(() => api.briefingLatest().catch(() => null), []);

  const T = allTrips.data || [];
  const F = fleet.data || [];
  const C = clients.data || [];
  const V = vendors.data || [];
  const clear = () => { setDMo(''); setDYr(''); setDFrom(''); setDTo(''); };
  const periodLabel = dFrom && dTo ? `${dFrom} → ${dTo}`
    : dMo ? `${MN[(Number(dMo.split('-')[1]) || 1) - 1]} ${dMo.split('-')[0]}`
      : dYr ? `Year ${dYr}` : 'All Time';

  const fdTrips = T.filter(t => (!dFrom || t.date >= dFrom) && (!dTo || t.date <= dTo)
    && (!dMo || String(t.date || '').slice(0, 7) === dMo) && (!dYr || String(t.date || '').slice(0, 4) === dYr));

  const recv = data ? Number(data.totalReceivables) : C.reduce((s, c) => s + Number(c.balance || 0), 0);
  const pay = data ? Number(data.totalPayables) : V.reduce((s, v) => s + Number(v.balance || 0), 0);
  const rev = Number(data?.revenue) || 0;
  const prof = Number(data?.netProfit) || 0;
  const margin = rev ? ((prof / rev) * 100).toFixed(1) : '0.0';
  const onTrip = F.filter(f => f.status === 'On Trip').length;
  const fCount = (s: string) => F.filter(f => f.status === s).length;
  const denom = Number(data?.tripCount) || T.length || 1;
  const statusCounts = data?.statusCounts || {};
  const lowMargin = Number(data?.lowMarginCount) || lowMarginActiveTrips(fdTrips).length;
  const liveTrips = Number(data?.liveTrips) || fdTrips.filter(t => t.status === 'In Transit').length;

  const months = (data?.months || []).slice(-3);
  const monthData: MonthDatum[] = months.length >= 2 ? months.map((r: any): MonthDatum => {
    const [y, m] = String(r.key).split('-');
    return { m: MN[(Number(m) || 1) - 1], key: r.key, yr: Number(y), rev: Number(r.rev) || 0, cost: Number(r.cost) || 0, prof: Number(r.prof) || 0, exp: Number(r.exp) || 0 };
  }) : [2, 1, 0].map(offset => {
    const d = new Date();
    const key = new Date(d.getFullYear(), d.getMonth() - offset, 1).toISOString().slice(0, 7);
    const mt = T.filter(t => String(t.date || '').slice(0, 7) === key);
    return {
      m: MN[d.getMonth()], key, yr: d.getFullYear(),
      rev: mt.reduce((s, t) => s + Number(t.cFreight || 0), 0),
      cost: mt.reduce((s, t) => s + Number(t.vFreight || 0) + Number(t.vendorHalting || 0) + Number(t.vendorWeightStation || 0), 0),
      prof: mt.reduce((s, t) => s + Number(t.profit || 0), 0),
      exp: 0,
    };
  });
  const trendLbl = monthData.length ? `${monthData[0].m} ${monthData[0].yr} — ${monthData[monthData.length - 1].m} ${monthData[monthData.length - 1].yr}` : '';
  const topClients: { label: string; value: number }[] = data?.topClients?.length
    ? data.topClients.map((c: any) => ({ label: c.name, value: Number(c.revenue) }))
    : Object.entries(fdTrips.reduce((a: Record<string, number>, t: any) => { a[t.client] = (a[t.client] || 0) + Number(t.cFreight || 0); return a; }, {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, value]) => ({ label, value }));

  // Trend line chart geometry (three series with deconflicted end labels)
  const W = 540, H = 140;
  const keys = ['rev', 'cost', 'prof'] as const;
  const colors = ['#1A4480', '#B98400', '#4A7C59'];
  const allV = keys.flatMap(k => monthData.map(d => d[k]));
  const mn = Math.min(...allV, 0) * 0.85;
  const mxV = Math.max(...allV, 1) * 1.08;
  const cx = (i: number) => (i / Math.max(monthData.length - 1, 1)) * (W - 40) + 20;
  const cy = (v: number) => H - ((v - mn) / (mxV - mn || 1)) * (H - 10) - 5;
  const mkP = (pts: number[]) => {
    if (!pts.length) return '';
    let d = `M ${cx(0)} ${cy(pts[0])}`;
    for (let i = 1; i < pts.length; i++) {
      const m = (cx(i - 1) + cx(i)) / 2;
      d += ` C ${m} ${cy(pts[i - 1])}, ${m} ${cy(pts[i])}, ${cx(i)} ${cy(pts[i])}`;
    }
    return d;
  };
  const lastI = monthData.length - 1;
  const endLabels = keys.map((k, i) => ({
    k, color: colors[i], text: `${k === 'rev' ? 'Rev' : k === 'cost' ? 'Cost' : 'Profit'} ${fmtAmt(monthData[lastI]?.[k] || 0)}`,
    rawY: cy(monthData[lastI]?.[k] || 0), y: cy(monthData[lastI]?.[k] || 0),
  })).sort((a, b) => a.rawY - b.rawY);
  for (let i = 1; i < endLabels.length; i++) if (endLabels[i].y - endLabels[i - 1].y < 14) endLabels[i].y = endLabels[i - 1].y + 14;
  if (endLabels.length && endLabels[0].y < 10) { const s = 10 - endLabels[0].y; endLabels.forEach(r => { r.y += s; }); }
  if (endLabels.length && endLabels[endLabels.length - 1].y > H - 4) { const s = endLabels[endLabels.length - 1].y - (H - 4); endLabels.forEach(r => { r.y -= s; }); }

  const fleetSlices = FLEET_STATUS.map(s => ({ ...s, v: fCount(s.label) }));
  const fleetTotal = fleetSlices.reduce((s, x) => s + x.v, 0) || 1;
  let cum = -90;
  const fleetArcs = fleetSlices.map(sl => {
    const sw = (sl.v / fleetTotal) * 360;
    const a1 = cum * Math.PI / 180, a2 = (cum + sw) * Math.PI / 180;
    const x1 = 55 + 44 * Math.cos(a1), y1 = 55 + 44 * Math.sin(a1);
    const x2 = 55 + 44 * Math.cos(a2), y2 = 55 + 44 * Math.sin(a2);
    cum += sw;
    return { d: `M ${x1} ${y1} A 44 44 0 ${sw > 180 ? 1 : 0} 1 ${x2} ${y2}`, c: sl.color, v: sl.v, l: sl.label };
  });

  const kpis = [
    { label: 'Total Receivable', value: money(recv), sub: `${C.filter(c => Number(c.balance) > 0).length} clients outstanding`, bars: [4200, 4800, 5000, 5173, Math.round(recv / 1000)], color: 'var(--info)', to: '/clients' },
    { label: 'Total Payable', value: money(pay), sub: `${V.filter(v => Number(v.balance) > 0).length} vendors pending`, bars: [8200, 9100, 9800, 10200, Math.round(pay / 1000)], color: 'var(--danger)', to: '/vendors' },
    { label: hasFilter ? `Net Profit (${periodLabel})` : 'Net Profit', value: money(prof), sub: `${margin}% margin · ${data?.tripCount ?? fdTrips.length} trips`, bars: monthData.map(d => Math.round(d.prof / 1000)), color: 'var(--success)', to: '/trips' },
    { label: 'Fleet Active', value: `${onTrip}/${F.length}`, sub: `${fCount('Available')} available · ${fCount('Maintenance')} in repair`, bars: [5, 4, 6, 5, onTrip], color: 'var(--warning)', to: '/fleet' },
  ];

  const liveAlerts = [
    ...(alerts.data || []).map((a: any) => ({ tone: a.level === 'err' ? 'danger' : 'warning', text: a.message, to: a.page ? `/${a.page}` : '' })),
    { tone: 'warning', text: `${liveTrips} trips In Transit`, to: '/trips' },
    { tone: lowMargin ? 'danger' : 'success', text: lowMargin ? `${lowMargin} low-margin trips (<${MARGIN_WARN_PCT}%) — review before invoice` : 'No low-margin active trips', to: '/trips' },
    { tone: 'danger', text: `${C.filter(c => Number(c.balance) > 500000).length} clients over Rs 500K`, to: '/clients' },
    { tone: 'success', text: `${statusCounts.Paid || 0} trips fully Paid`, to: '' },
    { tone: 'info', text: `${F.filter(f => { const d = (new Date(f.ins).getTime() - Date.now()) / 86400000; return d < 60 && d > 0; }).length} vehicles insurance expiring`, to: '/fleet' },
    { tone: 'danger', text: `${V.filter(v => Number(v.balance) > 500000).length} brokers over Rs 500K`, to: '/vendors' },
  ];

  return <>
    <PageHeader eyebrow="Workspace overview" title="Dashboard"
      sub="Live view of your operations, cash position and fleet activity."
      actions={<>
        <div className="tabbar">
          <button className={!hasFilter ? 'active' : ''} onClick={clear}>All time</button>
          <button className={dMo ? 'active' : ''} onClick={() => { setDMo(monthData[monthData.length - 1]?.key || new Date().toISOString().slice(0, 7)); setDYr(''); setDFrom(''); setDTo(''); }}>This month</button>
          <button className={dYr ? 'active' : ''} onClick={() => { setDYr(String(new Date().getFullYear())); setDMo(''); setDFrom(''); setDTo(''); }}>This year</button>
        </div>
        <button className="btn" onClick={reload}><Icon name="refresh" /> Refresh</button>
      </>} />

    {briefing.data?.summary && <Card className="brief-strip" title="Daily executive briefing" desc={String(briefing.data.generatedAt || briefing.data.date || '').slice(0, 10) || 'Latest generated briefing'}
      action={<Badge tone="brand" dot>Auto brief</Badge>}>
      <p style={{ fontSize: 13, margin: 0, lineHeight: 1.6 }}>{String(briefing.data.summary)}</p>
    </Card>}

    <Card className="period-bar" title="Dashboard period" desc="Filter all KPIs, charts and status counts by month, year or date range">
      <div className="row wrap" style={{ gap: 10 }}>
        <select className="select" style={{ width: 148 }} value={dMo} onChange={e => { setDMo(e.target.value); setDYr(''); setDFrom(''); setDTo(''); }}>
          <option value="">All Months</option>
          {[...new Set(T.map(t => String(t.date || '').slice(0, 7)).filter(Boolean))].sort().reverse().map(m => {
            const [y, mo] = m.split('-');
            return <option key={m} value={m}>{MN[(Number(mo) || 1) - 1]} {y}</option>;
          })}
        </select>
        <select className="select" style={{ width: 116 }} value={dYr} onChange={e => { setDYr(e.target.value); setDMo(''); setDFrom(''); setDTo(''); }}>
          <option value="">All Years</option>
          {[...new Set(T.map(t => String(t.date || '').slice(0, 4)).filter(Boolean))].sort().reverse().map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <input type="date" className="input" style={{ width: 152 }} value={dFrom} onChange={e => { setDFrom(e.target.value); setDMo(''); setDYr(''); }} />
        <span className="muted" style={{ fontSize: 12 }}>to</span>
        <input type="date" className="input" style={{ width: 152 }} value={dTo} onChange={e => { setDTo(e.target.value); setDMo(''); setDYr(''); }} />
        {hasFilter && <button className="btn btn-sm btn-danger" onClick={clear}>✕ Clear</button>}
        <span className="badge" style={{ marginLeft: 'auto' }}>
          Showing: {periodLabel} · {data?.tripCount ?? fdTrips.length} trips
        </span>
      </div>
    </Card>

    {error && <Card title="Could not load dashboard"><p className="muted">{error}</p><button className="btn btn-primary" onClick={reload} style={{ marginTop: 12 }}>Try again</button></Card>}

    <div className="grid grid-4" style={{ marginBottom: 18 }}>
      {loading && !data ? <><StatSkeleton /><StatSkeleton /><StatSkeleton /><StatSkeleton /></> : kpis.map(k => (
        <button key={k.label} className="kpi-link" onClick={() => navigate(k.to)} style={{ textAlign: 'left' }}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <span className="kpi-icon" style={{ color: k.color }}><Icon name={k.to === '/clients' ? 'clients' : k.to === '/vendors' ? 'vendors' : k.to === '/fleet' ? 'fleet' : 'trendUp'} /></span>
            <MiniBars data={k.bars} color={k.color} />
          </div>
          <div className="kpi-value">{k.value}</div>
          <div className="kpi-label">{k.label}</div>
          <div style={{ fontSize: 12, color: k.color, fontWeight: 600, marginTop: 4 }}>{k.sub} →</div>
        </button>
      ))}
    </div>

    <div className="grid grid-main" style={{ marginBottom: 18 }}>
      <Card title="Revenue, cost & profit trend" desc={`${trendLbl} · last 3 months`}
        action={<div className="legend">{['Revenue', 'Cost', 'Profit'].map((l, i) => <span key={l}><i style={{ background: colors[i] }} />{l}</span>)}</div>}>
        {monthData.length ? <>
          <svg className="chart-svg" viewBox={`-30 -8 ${W + 110} ${H + 30}`} style={{ width: '100%', height: 'auto' }}>
            {[0, .25, .5, .75, 1].map((f, i) => {
              const v = mn + (mxV - mn) * f, y = cy(v);
              return <g key={i}>
                <line x1={20} y1={y} x2={W - 20} y2={y} stroke="var(--border)" strokeDasharray={i === 0 ? 'none' : '4 3'} />
                <text x={14} y={y + 4} textAnchor="end" fontSize="8" fill="var(--text-3)">{fmtAmt(v)}</text>
              </g>;
            })}
            {keys.map((k, i) => {
              const pts = monthData.map(d => d[k]);
              return <g key={k}>
                <path d={mkP(pts) + ` L ${cx(lastI)} ${H} L ${cx(0)} ${H} Z`} fill={colors[i]} opacity=".08" />
                <path d={mkP(pts)} fill="none" stroke={colors[i]} strokeWidth="2.5" strokeLinecap="round" />
                {monthData.map((d, j) => <circle key={j} cx={cx(j)} cy={cy(d[k])} r={j === lastI ? 5 : 3} fill={colors[i]} stroke="var(--surface)" strokeWidth="2" />)}
              </g>;
            })}
            {endLabels.map(lb => <g key={lb.k}>
              <line x1={cx(lastI) + 6} y1={lb.rawY} x2={cx(lastI) + 14} y2={lb.y} stroke={lb.color} strokeWidth="1" strokeOpacity=".55" />
              <rect x={cx(lastI) + 14} y={lb.y - 8} width={Math.max(54, lb.text.length * 5.4)} height={12} rx="3" fill="var(--surface)" stroke={lb.color} strokeWidth="1" strokeOpacity=".4" />
              <text x={cx(lastI) + 18} y={lb.y + 1.5} fontSize="8.5" fill={lb.color} fontWeight="800">{lb.text}</text>
            </g>)}
            {monthData.map((d, i) => <text key={i} x={cx(i)} y={H + 18} textAnchor="middle" fontSize="10" fill="var(--text-3)" fontWeight="600">{d.m}</text>)}
          </svg>
          <div className="month-strip">
            {monthData.map((d, i) => <div key={i}>
              <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>{d.m} {String(d.yr).slice(2)}</div>
              <div style={{ fontSize: 12, fontWeight: 800 }}>{fmtAmt(d.rev)}</div>
              <div style={{ fontSize: 10, color: 'var(--success)', fontWeight: 700 }}>{fmtAmt(d.prof)}</div>
            </div>)}
          </div>
        </> : <EmptyState title="No monthly data" />}
      </Card>

      <Card title="Trip status" desc={`${data?.tripCount ?? T.length} total trips`}>
        {Object.keys(STATUS_COLORS).map(s => {
          const n = Number(statusCounts[s] || 0);
          const pct = Math.round((n / denom) * 100);
          return <div key={s} style={{ marginBottom: 11 }}>
            <div className="row between" style={{ fontSize: 12, marginBottom: 4 }}>
              <span className="row" style={{ gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_COLORS[s] }} />{s}</span>
              <span><strong>{n}</strong> <span className="muted" style={{ width: 30, textAlign: 'right' }}>{pct}%</span></span>
            </div>
            <div className="progress"><span style={{ width: `${pct}%`, background: STATUS_COLORS[s] }} /></div>
          </div>;
        })}
        <div className="callout" style={{ marginTop: 14 }}>
          <div className="muted" style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.4px', textTransform: 'uppercase' }}>Monthly Revenue</div>
          <div style={{ fontSize: 19, fontWeight: 800, marginTop: 2 }}>{money(rev)}</div>
        </div>
      </Card>
    </div>

    <div className="grid grid-3" style={{ marginBottom: 18 }}>
      <Card title="Fleet status" action={<Link className="btn btn-ghost btn-sm" to="/fleet">View →</Link>}>
        <div className="row" style={{ gap: 16 }}>
          <svg viewBox="0 0 110 110" style={{ width: 104, height: 104, flexShrink: 0 }}>
            <circle cx="55" cy="55" r="44" fill="none" stroke="var(--surface-3)" strokeWidth="13" />
            {fleetArcs.map((a, i) => <path key={i} d={a.d} fill="none" stroke={a.c} strokeWidth="13" />)}
            <text x="55" y="51" textAnchor="middle" fontSize="13" fontWeight="800" fill="var(--text)">{Math.round((onTrip / (F.length || 1)) * 100)}%</text>
            <text x="55" y="64" textAnchor="middle" fontSize="7" fill="var(--text-3)">ON TRIP</text>
          </svg>
          <div style={{ flex: 1 }}>
            {fleetSlices.map(sl => <div key={sl.label} className="row between" style={{ fontSize: 12, marginBottom: 7 }}>
              <span className="row" style={{ gap: 6 }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: sl.color }} />{sl.label}</span>
              <strong>{sl.v}</strong>
            </div>)}
          </div>
        </div>
      </Card>

      <Card title="Top clients" action={<Link className="btn btn-ghost btn-sm" to="/clients">View →</Link>}>
        <RankBars items={topClients} />
      </Card>

      <Card title="Live alerts" desc="Actionable operational signals">
        <div className="col" style={{ gap: 6 }}>
          {liveAlerts.map((a, i) => <button key={i} className={`alert-row alert-${a.tone}`} onClick={() => a.to && navigate(a.to)}>
            <span>{a.text}</span>{a.to && <span>→</span>}
          </button>)}
          <div className="summary-box">
            <div className="muted" style={{ fontSize: 9, fontWeight: 800, letterSpacing: '.5px', textTransform: 'uppercase', marginBottom: 6 }}>Overall Summary</div>
            <div className="grid grid-2" style={{ gap: 6, textAlign: 'center' }}>
              {[['Trips', String(data?.tripCount ?? T.length)], ['Revenue', fmtAmt(rev)], ['Profit', fmtAmt(prof)], ['Avg/Trip', T.length ? money(Math.round(prof / T.length)) : '—']].map(([l, v]) => (
                <div key={l}><div style={{ fontSize: 14, fontWeight: 800, color: l === 'Profit' ? 'var(--success)' : undefined }}>{v}</div><div className="muted" style={{ fontSize: 9, textTransform: 'uppercase' }}>{l}</div></div>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>

    <div className="quick-actions" style={{ marginBottom: 18 }}>
      {[
        { label: 'New trip', to: '/trips', tone: 'brand' },
        { label: 'Clients', to: '/clients', tone: 'info' },
        { label: 'Vendors', to: '/vendors', tone: 'purple' },
        { label: 'Fleet', to: '/fleet', tone: 'warning' },
        { label: 'Reports', to: '/reports', tone: 'success' },
      ].map(q => <button key={q.to} className={`quick-action tone-${q.tone}`} onClick={() => navigate(q.to)}>{q.label} →</button>)}
    </div>

    <div style={{ marginBottom: 18 }}>
      <Card title="Monthly profit & expense analysis" desc={`${trendLbl} · last 3 months`}>
        <div className="legend" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
          <span><i style={{ background: 'var(--success)' }} />Net Profit</span>
          <span><i style={{ background: 'var(--warning)' }} />Office Exp.</span>
        </div>
        <div className="profit-expense-chart">
          {monthData.map((d, i) => {
            const mx = Math.max(...monthData.map(x => Math.max(x.prof, x.exp)), 1) * 1.1;
            const isLast = i === monthData.length - 1;
            return <div key={i} className="pe-col">
              <div style={{ height: 14, fontSize: 10, fontWeight: 800, color: 'var(--success)' }}>{isLast ? fmtAmt(d.prof) : ''}</div>
              <div className="pe-bars">
                <div className="pe-bar pe-profit" style={{ height: `${Math.max((d.prof / mx) * 110, 4)}px`, opacity: isLast ? 1 : .5 }} title={`${d.m} profit: ${money(d.prof)}`} />
                <div className="pe-bar pe-exp" style={{ height: `${Math.max((d.exp / mx) * 110, 4)}px`, opacity: isLast ? 1 : .5 }} title={`${d.m} expense: ${money(d.exp)}`} />
              </div>
              <div style={{ fontSize: 11, fontWeight: isLast ? 800 : 500, color: isLast ? 'var(--text)' : 'var(--text-3)' }}>{d.m}</div>
            </div>;
          })}
        </div>
      </Card>
    </div>

    <Card title="Recent trips" desc="Latest activity across the fleet" action={<Link className="btn btn-ghost btn-sm" to="/trips">View all →</Link>} tight>
      {allTrips.loading ? <TableSkeleton /> : (allTrips.data?.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Vehicle</th><th>Client</th><th>Product</th><th>Route</th><th className="right">Freight</th><th className="right">Profit</th><th>Status</th></tr></thead>
          <tbody>{[...allTrips.data].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 8).map(t => <tr key={t.id}>
            <td className="muted">{dateLabel(t.date)}</td>
            <td className="mono" style={{ fontWeight: 700 }}>{t.vehicle || '—'}</td>
            <td>{t.client || '—'}</td>
            <td className="muted">{t.product || '—'}</td>
            <td className="muted" style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.route || '—'}</td>
            <td className="right number">{money(t.cFreight)}</td>
            <td className="right number" style={{ fontWeight: 700, color: Number(t.profit) >= 0 ? 'var(--success)' : 'var(--danger)' }}>{compact(t.profit)}</td>
            <td><Badge tone={statusTone(t.status)} dot>{t.status}</Badge></td>
          </tr>)}</tbody>
        </table></div>
      ) : <EmptyState icon="trips" title="No trips found" text="Trips you record will appear here." />)}
    </Card>
  </>;
}
