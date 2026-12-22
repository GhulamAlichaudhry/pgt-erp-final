import { useState } from 'react';
import { api, type Row } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { dateLabel } from '../lib/format';
import { Badge, Card, EmptyState, Modal, PageHeader, Skeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

type Tab = 'keys' | 'webhooks' | 'connectors' | 'events';

const SCOPES = ['read:trips', 'write:trips', 'read:clients', 'read:reports', 'read:finance'];

function SecretBox({ label, secret }: { label: string; secret: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="secret-box">
      <div className="muted">{label} — shown once. Store it somewhere safe.</div>
      <code>{secret}</code>
      <button className="btn btn-sm" onClick={() => { navigator.clipboard?.writeText(secret); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

export function Integrations() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('keys');
  const [newKey, setNewKey] = useState(false);
  const [newHook, setNewHook] = useState(false);
  const [keyForm, setKeyForm] = useState<Row>({ name: '', scopes: ['read:trips', 'read:clients', 'read:reports'] });
  const [hookForm, setHookForm] = useState<Row>({ name: '', url: '', events: ['trip.created'] });
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null);
  const [deliveries, setDeliveries] = useState<{ id: string; rows: Row[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const keys = useAsync(() => api.apiKeys(), [tab]);
  const hooks = useAsync(() => api.webhooks(), [tab]);
  const catalog = useAsync(() => api.connectors(), [tab]);
  const events = useAsync(() => api.integrationEvents(), [tab]);

  const refresh = () => { keys.reload(); hooks.reload(); catalog.reload(); events.reload(); };

  const createKey = async () => {
    if (String(keyForm.name).trim().length < 2) { toast('Give the key a name', 'error'); return; }
    setBusy(true);
    try {
      const out = await api.createApiKey({ name: keyForm.name, scopes: keyForm.scopes });
      setSecret({ label: 'API key', value: out.secret });
      setNewKey(false); setKeyForm({ name: '', scopes: ['read:trips'] }); refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not create key', 'error'); }
    finally { setBusy(false); }
  };

  const createHook = async () => {
    if (!hookForm.url || !hookForm.events?.length) { toast('URL and at least one event are required', 'error'); return; }
    setBusy(true);
    try {
      const out = await api.createWebhook(hookForm);
      setSecret({ label: 'Webhook signing secret', value: out.secret });
      setNewHook(false); setHookForm({ name: '', url: '', events: ['trip.created'] }); refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not create webhook', 'error'); }
    finally { setBusy(false); }
  };

  const testHook = async (id: string) => {
    try {
      const out = await api.testWebhook(id);
      toast(`Test delivery: ${out.data.status} (HTTP ${out.data.responseStatus ?? '—'})`, out.data.status === 'delivered' ? 'success' : 'error');
      hooks.reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Test failed', 'error'); }
  };

  return (
    <>
      <PageHeader
        eyebrow="ECOSYSTEM"
        title="Integrations"
        sub="Open your data through scoped API keys, push changes with signed webhooks, and connect partner systems."
        actions={<button className="btn btn-primary" onClick={() => tab === 'keys' ? setNewKey(true) : tab === 'webhooks' ? setNewHook(true) : setTab('keys')}>
          <Icon name="plus" /> {tab === 'keys' ? 'New API key' : tab === 'webhooks' ? 'New webhook' : 'Manage keys'}
        </button>}
      />

      <div className="tabs">
        {([['keys', 'API keys'], ['webhooks', 'Webhooks'], ['connectors', 'Connectors'], ['events', 'Event catalog']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === 'keys' && <Card title="API keys" desc="Keys are tenant-bound. The secret is shown only when created.">
        <div className="callout"><Icon name="info" /> Use <code>Authorization: Bearer &lt;key&gt;</code> or <code>X-API-Key</code> against <code>/api/v1</code>. Keys are scoped, rate-limited and logged by last use.</div>
        {keys.loading ? <Skeleton height={120} /> : (keys.data?.length ? (
          <div className="table-wrap"><table><thead><tr><th>Name</th><th>Key</th><th>Scopes</th><th>Last used</th><th>Status</th><th /></tr></thead><tbody>
            {keys.data.map(k => (
              <tr key={k.id}>
                <td><strong>{k.name}</strong></td>
                <td className="mono">{k.keyPrefix}…</td>
                <td>{(k.scopes || []).map((s: string) => <Badge key={s} tone="info">{s}</Badge>)}</td>
                <td className="muted">{k.lastUsedAt ? dateLabel(k.lastUsedAt) : 'Never'}</td>
                <td><Badge tone={k.isActive ? 'success' : 'neutral'} dot>{k.isActive ? 'Active' : 'Revoked'}</Badge></td>
                <td>{k.isActive && <button className="btn btn-sm" onClick={async () => { await api.revokeApiKey(String(k.id)); toast('Key revoked', 'success'); keys.reload(); }}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody></table></div>
        ) : <EmptyState icon="lock" title="No API keys yet" text="Create a key to connect an external system." />)}
      </Card>}

      {tab === 'webhooks' && <Card title="Webhook endpoints" desc="Signed with HMAC-SHA256 over timestamp + body. Failed deliveries retry automatically.">
        {hooks.loading ? <Skeleton height={120} /> : (hooks.data?.length ? (
          <div className="table-wrap"><table><thead><tr><th>Name</th><th>Endpoint</th><th>Events</th><th>Deliveries</th><th>Status</th><th /></tr></thead><tbody>
            {hooks.data.map(h => (
              <tr key={h.id}>
                <td><strong>{h.name}</strong></td>
                <td className="mono">{h.url}</td>
                <td>{(h.events || []).map((e: string) => <Badge key={e} tone="info">{e}</Badge>)}</td>
                <td><button className="link-btn" onClick={async () => setDeliveries({ id: String(h.id), rows: await api.webhookDeliveries(String(h.id)) })}>{h.deliveryCount} — view</button></td>
                <td><Badge tone={h.isActive ? 'success' : 'neutral'} dot>{h.isActive ? 'Active' : 'Paused'}</Badge></td>
                <td className="row-actions">
                  <button className="btn btn-sm" onClick={() => testHook(String(h.id))}>Test</button>
                  <button className="btn btn-sm" onClick={async () => { await api.updateWebhook(String(h.id), { isActive: !h.isActive }); hooks.reload(); }}>{h.isActive ? 'Pause' : 'Resume'}</button>
                  <button className="icon-btn" onClick={async () => { await api.deleteWebhook(String(h.id)); hooks.reload(); }} title="Delete"><Icon name="trash" /></button>
                </td>
              </tr>
            ))}
          </tbody></table></div>
        ) : <EmptyState icon="mail" title="No webhooks yet" text="Add an endpoint to receive trip, payment and invoice events." />)}
      </Card>}

      {tab === 'connectors' && <div className="connector-grid">
        {(catalog.data?.data || []).map((c: Row) => (
          <Card key={c.id} title={c.name} desc={c.category}>
            <p className="muted">{c.detail}</p>
            <Badge tone={c.status === 'available' || c.status === 'built-in' ? 'success' : 'neutral'} dot>{c.status}</Badge>
          </Card>
        ))}
        {catalog.loading && <Skeleton height={120} />}
      </div>}

      {tab === 'events' && <Card title="Event catalog" desc="Every event includes an id, timestamp, tenant and data object.">
        <div className="event-list">{(events.data || []).map((e: Row) => (
          <div key={e.name} className="event-row"><code>{e.name}</code><span>{e.description}</span></div>
        ))}</div>
        <div className="callout"><Icon name="info" /> Verify <code>X-PGT-Signature</code> using your webhook secret over <code>`{`{timestamp}.{rawBody}`}`</code>. Reject timestamps older than 5 minutes.</div>
      </Card>}

      <Modal open={newKey} onClose={() => setNewKey(false)} title="Create API key" footer={<>
        <button className="btn" onClick={() => setNewKey(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={createKey} disabled={busy}>{busy ? 'Creating…' : 'Create key'}</button>
      </>}>
        <div className="field"><label>Name</label><input className="input" value={keyForm.name} onChange={e => setKeyForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Warehouse service" /></div>
        <div className="field"><label>Scopes</label><div className="check-grid">
          {SCOPES.map(s => <label key={s} className="check"><input type="checkbox" checked={(keyForm.scopes || []).includes(s)} onChange={e => setKeyForm(f => ({ ...f, scopes: e.target.checked ? [...(f.scopes || []), s] : (f.scopes || []).filter((x: string) => x !== s) }))} /> {s}</label>)}
        </div></div>
      </Modal>

      <Modal open={newHook} onClose={() => setNewHook(false)} title="Add webhook" footer={<>
        <button className="btn" onClick={() => setNewHook(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={createHook} disabled={busy}>{busy ? 'Saving…' : 'Add webhook'}</button>
      </>}>
        <div className="field"><label>Name</label><input className="input" value={hookForm.name} onChange={e => setHookForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Dispatch service" /></div>
        <div className="field"><label>Endpoint URL</label><input className="input" value={hookForm.url} onChange={e => setHookForm(f => ({ ...f, url: e.target.value }))} placeholder="https://example.com/pgt/webhook" /></div>
        <div className="field"><label>Events</label><div className="check-grid">
          {(events.data || []).map((e: Row) => <label key={e.name} className="check"><input type="checkbox" checked={(hookForm.events || []).includes(e.name)} onChange={ev => setHookForm(f => ({ ...f, events: ev.target.checked ? [...(f.events || []), e.name] : (f.events || []).filter((x: string) => x !== e.name) }))} /> {e.name}</label>)}
        </div></div>
      </Modal>

      <Modal open={!!secret} onClose={() => setSecret(null)} title="Save this secret" footer={<button className="btn btn-primary" onClick={() => setSecret(null)}>Done</button>}>
        <SecretBox label={secret?.label || ''} secret={secret?.value || ''} />
      </Modal>

      <Modal open={!!deliveries} onClose={() => setDeliveries(null)} title="Delivery log" footer={<button className="btn" onClick={() => setDeliveries(null)}>Close</button>}>
        {deliveries?.rows.length ? <div className="table-wrap"><table><thead><tr><th>Event</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Created</th></tr></thead><tbody>
          {deliveries.rows.map(d => <tr key={d.id}><td className="mono">{d.event}</td><td><Badge tone={d.status === 'delivered' ? 'success' : d.status === 'failed' ? 'danger' : 'warning'}>{d.status}</Badge></td><td>{d.attempts}</td><td>{d.responseStatus ?? '—'}</td><td className="muted">{dateLabel(d.createdAt)}</td></tr>)}
        </tbody></table></div> : <EmptyState icon="activity" title="No deliveries yet" />}
      </Modal>
    </>
  );
}
