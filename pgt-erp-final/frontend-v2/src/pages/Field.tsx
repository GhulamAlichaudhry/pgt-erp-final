import { useEffect, useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel, money } from '../lib/format';
import { Badge, Card, EmptyState, PageHeader, useToast } from '../components/ui';
import { Icon } from '../components/Icon';
import { clearSynced, enqueueTrip, loadQueue, removeQueued, syncQueue, type QueuedTrip } from '../lib/field';

const blank = () => ({
  date: new Date().toISOString().slice(0, 10),
  client: '', broker: '', vehicle: '', route: '', product: '',
  builty: '', cFreight: 0, vFreight: 0, status: 'Booked',
});

export function Field() {
  const toast = useToast();
  const [form, setForm] = useState<Row>(blank);
  const [queue, setQueue] = useState<QueuedTrip[]>(() => loadQueue());
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [busy, setBusy] = useState(false);
  const recent = useAsync(() => api.trips({ limit: 6 }), []);
  const clients = useAsync(() => api.clients(), []);
  const vendors = useAsync(() => api.vendors(), []);
  const fleet = useAsync(() => api.fleet(), []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const set = (k: string, v: unknown) => setForm(f => ({ ...f, [k]: v }));
  const pending = queue.filter(i => i.status === 'pending' || i.status === 'error').length;

  const capture = () => {
    if (!form.client || !form.broker || !form.vehicle) {
      toast('Client, broker and vehicle are required', 'error');
      return;
    }
    enqueueTrip({ ...form, cFreight: Number(form.cFreight) || 0, vFreight: Number(form.vFreight) || 0 });
    setQueue(loadQueue());
    setForm(blank());
    toast(online ? 'Trip saved — tap Sync to send it' : 'Trip saved offline — it will sync when connected', 'success');
  };

  const sync = async () => {
    setBusy(true);
    try {
      const result = await syncQueue();
      setQueue(loadQueue());
      recent.reload();
      toast(`Synced ${result.synced} trip${result.synced === 1 ? '' : 's'}${result.failed ? `, ${result.failed} failed` : ''}`, result.failed ? 'error' : 'success');
    } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader
        eyebrow="MOBILE FIELD"
        title="Field capture"
        sub="Record trips in the field — even without a connection. Everything syncs when you are back online."
        actions={
          <div className="field-actions">
            <Badge tone={online ? 'success' : 'warning'} dot>{online ? 'Online' : 'Offline'}</Badge>
            <button className="btn" onClick={sync} disabled={busy || !pending}>
              <Icon name="refresh" /> {busy ? 'Syncing…' : `Sync${pending ? ` (${pending})` : ''}`}
            </button>
          </div>
        }
      />

      <div className="field-grid">
        <Card title="New trip" desc="Capture the essentials now; fill details later in the log book.">
          <div className="field-form">
            <div className="field"><label>Date</label><input type="date" className="input" value={form.date} onChange={e => set('date', e.target.value)} /></div>
            <div className="field"><label>Client</label>
              <input className="input" list="field-clients" placeholder="Client name" value={form.client} onChange={e => set('client', e.target.value)} />
              <datalist id="field-clients">{clients.data?.map(c => <option key={c.id} value={c.name} />)}</datalist>
            </div>
            <div className="field"><label>Broker / vendor</label>
              <input className="input" list="field-vendors" placeholder="Broker name" value={form.broker} onChange={e => set('broker', e.target.value)} />
              <datalist id="field-vendors">{vendors.data?.map(v => <option key={v.id} value={v.name} />)}</datalist>
            </div>
            <div className="field"><label>Vehicle</label>
              <input className="input" list="field-fleet" placeholder="Registration" value={form.vehicle} onChange={e => set('vehicle', e.target.value)} />
              <datalist id="field-fleet">{fleet.data?.map(v => <option key={v.id} value={v.reg} />)}</datalist>
            </div>
            <div className="field span-2"><label>Route</label><input className="input" placeholder="From → To" value={form.route} onChange={e => set('route', e.target.value)} /></div>
            <div className="field"><label>Product</label><input className="input" placeholder="e.g. Wheat" value={form.product} onChange={e => set('product', e.target.value)} /></div>
            <div className="field"><label>Builty no.</label><input className="input" value={form.builty} onChange={e => set('builty', e.target.value)} /></div>
            <div className="field"><label>Client freight (PKR)</label><input type="number" className="input" value={form.cFreight} onChange={e => set('cFreight', e.target.value)} /></div>
            <div className="field"><label>Vendor freight (PKR)</label><input type="number" className="input" value={form.vFreight} onChange={e => set('vFreight', e.target.value)} /></div>
            <div className="field span-2"><button className="btn btn-primary full" onClick={capture}><Icon name="check" /> Save trip</button></div>
          </div>
        </Card>

        <div className="field-side">
          <Card title={`Pending sync (${queue.length})`} desc="Saved locally, waiting to reach the server.">
            {queue.length === 0 ? (
              <EmptyState icon="check" title="All caught up" text="Trips you capture here will appear in this list until they are synced." />
            ) : (
              <div className="queue-list">
                {queue.map(item => (
                  <div key={item.id} className="queue-row">
                    <div className="queue-main">
                      <strong>{item.payload.client || 'Unnamed client'}</strong>
                      <span>{item.payload.route || 'No route'} · {dateLabel(item.createdAt)}</span>
                      {item.error && <small className="danger-text">{item.error}</small>}
                    </div>
                    <Badge tone={item.status === 'synced' ? 'success' : item.status === 'error' ? 'danger' : item.status === 'syncing' ? 'info' : 'warning'}>{item.status}</Badge>
                    {item.status !== 'syncing' && <button className="icon-btn" title="Remove" onClick={() => { removeQueued(item.id); setQueue(loadQueue()); }}><Icon name="trash" /></button>}
                  </div>
                ))}
                <button className="btn btn-sm" onClick={() => { clearSynced(); setQueue(loadQueue()); }}>Clear synced</button>
              </div>
            )}
          </Card>

          <Card title="Recent trips" desc="Latest records from the server.">
            {recent.loading ? <div className="muted">Loading…</div> : (recent.data?.data?.length ? (
              <div className="queue-list">
                {recent.data.data.slice(0, 6).map((t: Row) => (
                  <div key={t.id} className="queue-row">
                    <div className="queue-main"><strong>{t.client}</strong><span>{t.route} · {dateLabel(t.date)}</span></div>
                    <span className="mono">{money(t.cFreight)}</span>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon="trips" title="No trips yet" />)}
          </Card>
        </div>
      </div>
    </>
  );
}
