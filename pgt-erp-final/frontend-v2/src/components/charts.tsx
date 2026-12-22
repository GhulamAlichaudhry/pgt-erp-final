import { compact } from '../lib/format';

const palette = ['#1A4480', '#B98400', '#4A7C59', '#3E648D', '#C0392B', '#D0C9B8'];

export function Sparkline({ values = [], color = 'var(--brand)', height = 44 }: { values?: number[]; color?: string; height?: number }) {
  const nums = values.map(v => Number(v || 0));
  if (!nums.length) return <div style={{ height }} />;
  const min = Math.min(...nums, 0);
  const max = Math.max(...nums, 1);
  const range = max - min || 1;
  const pts = nums.map((v, i) => `${(i / Math.max(nums.length - 1, 1)) * 100},${height - 4 - ((v - min) / range) * (height - 10)}`);
  const area = `M0,${height} L${pts.join(' L')} L100,${height} Z`;
  return (
    <svg className="chart-svg" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }}>
      <defs><linearGradient id={`sg-${color.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity=".22" /><stop offset="100%" stopColor={color} stopOpacity="0" />
      </linearGradient></defs>
      <path d={area} fill={`url(#sg-${color.replace(/\W/g, '')})`} />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function BarChart({ rows = [], height = 230 }: {
  rows?: { key: string; rev: number; cost: number; prof: number }[]; height?: number;
}) {
  if (!rows.length) return <div style={{ height, display: 'grid', placeItems: 'center', color: 'var(--text-3)' }}>No data for this period</div>;
  const max = Math.max(...rows.flatMap(r => [r.rev, r.cost, Math.abs(r.prof), 1]));
  const series = [
    { key: 'rev', label: 'Revenue', color: 'var(--brand)' },
    { key: 'cost', label: 'Cost', color: 'var(--info)' },
    { key: 'prof', label: 'Profit', color: 'var(--success)' },
  ] as const;
  const W = 720, H = height, pad = { l: 44, r: 8, t: 12, b: 28 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const groupW = plotW / rows.length;
  const barW = Math.min(18, groupW / 4.2);
  return (
    <div>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} style={{ height }}>
        {[0, .25, .5, .75, 1].map(f => {
          const y = pad.t + plotH * (1 - f);
          return <g key={f}>
            <line x1={pad.l} y1={y} x2={W - pad.r} y2={y} stroke="var(--border)" strokeDasharray="3 4" />
            <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{compact(max * f)}</text>
          </g>;
        })}
        {rows.map((r, i) => {
          const x0 = pad.l + i * groupW + (groupW - barW * 3 - 8) / 2;
          return <g key={r.key}>
            {series.map((s, j) => {
              const v = Number(r[s.key] || 0);
              const h = Math.max(v > 0 ? 2 : 0, (Math.abs(v) / max) * plotH);
              return <rect key={s.key} x={x0 + j * (barW + 4)} y={pad.t + plotH - h} width={barW} height={h} rx="2" fill={s.color} opacity={j === 2 ? .95 : .8}>
                <title>{s.label}: {v.toLocaleString()}</title>
              </rect>;
            })}
            <text x={pad.l + i * groupW + groupW / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--text-3)">{r.key.slice(5)}</text>
          </g>;
        })}
      </svg>
      <div className="legend" style={{ justifyContent: 'center', marginTop: 6 }}>
        {series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
      </div>
    </div>
  );
}

export function Donut({ data = [], size = 190 }: { data?: { label: string; value: number }[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = 62, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>
      <svg viewBox="0 0 160 160" width={size} height={size} style={{ flex: `0 0 ${size}px` }}>
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="18" />
        {data.map((d, i) => {
          const len = (d.value / total) * c;
          const el = <circle key={d.label} cx="80" cy="80" r={r} fill="none" stroke={palette[i % palette.length]} strokeWidth="18"
            strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)">
            <title>{d.label}: {d.value}</title>
          </circle>;
          offset += len;
          return el;
        })}
        <text x="80" y="76" textAnchor="middle" fontSize="24" fontWeight="700" fill="var(--text)">{total}</text>
        <text x="80" y="94" textAnchor="middle" fontSize="10" fill="var(--text-3)">TOTAL</text>
      </svg>
      <div className="col" style={{ gap: 9, minWidth: 120 }}>
        {data.map((d, i) => <div key={d.label} className="row between" style={{ fontSize: 12 }}>
          <span className="row"><i style={{ width: 8, height: 8, borderRadius: 2, background: palette[i % palette.length] }} />{d.label}</span>
          <strong className="number">{d.value}</strong>
        </div>)}
      </div>
    </div>
  );
}

export function RankBars({ items = [] }: { items?: { label: string; value: number }[] }) {
  const max = Math.max(...items.map(i => i.value), 1);
  return <div className="col" style={{ gap: 13 }}>
    {items.map((it, i) => <div key={it.label}>
      <div className="row between" style={{ fontSize: 12, marginBottom: 5 }}>
        <span className="muted">{it.label}</span><strong className="number">{compact(it.value)}</strong>
      </div>
      <div className="progress"><span style={{ width: `${(it.value / max) * 100}%`, background: palette[i % palette.length] }} /></div>
    </div>)}
  </div>;
}
