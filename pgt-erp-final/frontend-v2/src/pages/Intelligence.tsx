import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { compact, money } from '../lib/format';
import { Badge, Card, EmptyState, PageHeader, Skeleton, StatCard, StatSkeleton } from '../components/ui';
import { BarChart, RankBars } from '../components/charts';
import { Icon } from '../components/Icon';

type Anomaly = {
  id: string; kind: string; severity: 'high' | 'medium' | 'low';
  title: string; detail: string; amount: number; screen: string; date?: string | null;
};

const severityTone = (s: string) => s === 'high' ? 'danger' : s === 'medium' ? 'warning' : 'info';

export function Intelligence() {
  const navigate = useNavigate();
  const [kind, setKind] = useState('all');
  const summary = useAsync(() => api.intelligenceSummary(), []);
  const anomalies = useAsync(() => api.intelligenceAnomalies(), []);
  const intel = summary.data;
  const points = intel?.forecast?.points || [];
  const p30 = points[0];
  const p90 = points[2];
  const rows = anomalies.data?.data || [];
  const filtered = kind === 'all' ? rows : rows.filter((a: Anomaly) => a.kind === kind);
  const kinds = Array.from(new Set(rows.map((a: Anomaly) => a.kind))) as string[];

  return <>
    <PageHeader eyebrow="Phase 3 · Intelligence" title="Intelligence"
      sub="Forward-looking cash projections and signals detected in your live data."
      actions={<Badge tone={summary.loading ? 'neutral' : 'success'} dot>{summary.loading ? 'Loading' : `As of ${intel?.asOf || '—'}`}</Badge>} />

    {summary.loading ? <div className="grid grid-4">{Array.from({ length: 4 }, (_, i) => <StatSkeleton key={i} />)}</div>
      : <div className="grid grid-4">
        <StatCard label="Cash position" value={money(intel?.cash?.position)} icon="bank" tone="brand"
          foot={`In ${compact(intel?.cash?.inflows)} · Out ${compact(intel?.cash?.outflows)}`} />
        <StatCard label="30-day projection" value={money(p30?.cumulative)} icon="gauge"
          tone={p30?.cumulative < 0 ? 'danger' : 'success'} foot={`Net ${money(p30?.net)} over 30 days`} />
        <StatCard label="90-day projection" value={money(p90?.cumulative)} icon="trendUp" tone="info"
          foot={`Net ${money(p90?.net)} over 90 days`} />
        <StatCard label="Signals" value={String(intel?.summary?.total ?? 0)} icon="activity"
          tone={(intel?.summary?.bySeverity?.high || 0) > 0 ? 'danger' : 'success'}
          foot={`${intel?.summary?.bySeverity?.high || 0} high severity`} />
      </div>}

    <div className="grid grid-2">
      <Card title="Cash-flow forecast" desc="Expected inflows and outflows over 30, 60 and 90 days" tight>
        {summary.loading ? <div style={{ padding: 18 }}><Skeleton height={220} /></div>
          : points.length ? <div style={{ padding: '14px 16px 8px' }}>
            <BarChart rows={points.map((p: { label: string; inflow: number; outflow: number; net: number }) => ({ key: p.label, rev: p.inflow, cost: p.outflow, prof: p.net }))} />
            <div className="row wrap" style={{ gap: 8, padding: '4px 0 12px' }}>
              {(intel?.forecast?.assumptions || []).slice(0, 2).map((a: string, i: number) =>
                <span key={i} className="chip" style={{ cursor: 'default', fontSize: 11 }}>{a}</span>)}
            </div>
          </div> : <EmptyState icon="gauge" title="No forecast" text="Add trips, clients and vendors to see a projection." />}
      </Card>

      <Card title="Receivable exposure" desc="Largest outstanding client balances" tight>
        {summary.loading ? <div style={{ padding: 18 }}><Skeleton height={220} /></div>
          : intel?.topReceivables?.length ? <div style={{ padding: 18 }}>
            <RankBars items={intel.topReceivables.map((r: any) => ({ label: r.name, value: r.balance }))} />
            <div className="muted" style={{ fontSize: 11, marginTop: 16 }}>
              Total outstanding: {money(intel.forecast?.exposure?.receivables)} · Monthly opex: {money(intel.forecast?.exposure?.monthlyOpex)}
            </div>
          </div> : <EmptyState icon="clients" title="No receivables" text="All client balances are clear." />}
      </Card>
    </div>

    <Card title="Detected signals" desc="Rules run against your current data — not a black box"
      action={<div className="row wrap" style={{ gap: 6 }}>
        {['all', ...kinds].map(k => <button key={k} className={`chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>{k}</button>)}
      </div>} tight>
      {anomalies.loading ? <div style={{ padding: 18 }}><Skeleton className="skel-line" /><Skeleton className="skel-line" /><Skeleton className="skel-line" /></div>
        : filtered.length ? <div className="col" style={{ gap: 0 }}>
          {filtered.map((a: Anomaly) => <div key={a.id} className="row between" style={{ padding: '13px 18px', borderBottom: '1px solid var(--border)', alignItems: 'flex-start', gap: 14 }}>
            <div className="row" style={{ alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
              <Icon name="alert" size={16} style={{ color: `var(--${severityTone(a.severity) === 'danger' ? 'danger' : severityTone(a.severity) === 'warning' ? 'warning' : 'info'})`, flex: '0 0 auto', marginTop: 2 }} />
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}><strong style={{ fontSize: 13 }}>{a.title}</strong><Badge tone={severityTone(a.severity)}>{a.severity}</Badge></div>
                <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>{a.detail}</div>
              </div>
            </div>
            <div className="row" style={{ gap: 12, flex: '0 0 auto' }}>
              {a.amount > 0 && <strong className="number" style={{ fontSize: 12 }}>{money(a.amount)}</strong>}
              <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/${a.screen}`)}>Open</button>
            </div>
          </div>)}
        </div> : <EmptyState icon="check" title="No signals" text="Nothing needs attention right now." />}
    </Card>
  </>;
}
