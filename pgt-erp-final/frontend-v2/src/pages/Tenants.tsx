import { useState } from 'react';
import { api } from '../lib/api';
import { useTenant } from '../lib/tenant';
import { useAsync } from '../lib/hooks';
import { dateLabel } from '../lib/format';
import { Badge, Card, EmptyState, Modal, PageHeader, StatCard, TableSkeleton, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

export function Tenants() {
  const { tenants, tenantId, switchTo, isSuperAdmin, refresh } = useTenant();
  const { loading, error, reload } = useAsync(() => api.tenants(), []);
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTo, setAssignTo] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', slug: '', plan: 'standard' });
  const [email, setEmail] = useState('');

  if (!isSuperAdmin) {
    return <PageHeader title="Tenants" sub="Only Super Admins can manage tenants." />;
  }

  const create = async () => {
    if (!form.name || !form.slug) { toast('Name and slug are required', 'error'); return; }
    try {
      await api.createTenant(form);
      toast('Tenant created', 'success');
      setCreateOpen(false); setForm({ name: '', slug: '', plan: 'standard' });
      reload(); refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not create tenant', 'error'); }
  };

  const toggleActive = async (t: any) => {
    try {
      await api.updateTenant(t.id, { isActive: !t.isActive });
      toast(`${t.name} ${t.isActive ? 'deactivated' : 'activated'}`, 'success');
      reload(); refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Update failed', 'error'); }
  };

  const assign = async () => {
    if (!assignTo || !email) return;
    try {
      await api.assignUser(assignTo, email);
      toast('User assigned to tenant', 'success');
      setAssignTo(null); setEmail(''); reload(); refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not assign user', 'error'); }
  };

  const totalUsers = tenants.reduce((s, t) => s + (t._count?.users || 0), 0);
  const totalTrips = tenants.reduce((s, t) => s + (t._count?.trips || 0), 0);

  return <>
    <PageHeader eyebrow="Governance" title="Tenants" sub="Isolated workspaces for each company or operating unit."
      actions={<>
        <button className="btn" onClick={() => { reload(); refresh(); }}><Icon name="refresh" /> Refresh</button>
        <button className="btn btn-primary" onClick={() => setCreateOpen(true)}><Icon name="plus" /> New tenant</button>
      </>} />

    <div className="grid grid-4" style={{ marginBottom: 18 }}>
      <StatCard label="Tenants" value={tenants.length} icon="layers" tone="brand" />
      <StatCard label="Active" value={tenants.filter(t => t.isActive).length} icon="check" tone="success" />
      <StatCard label="Users" value={totalUsers} icon="clients" tone="info" />
      <StatCard label="Trips" value={totalTrips} icon="trips" tone="purple" />
    </div>

    <Card title="All tenants" desc="Switching tenants changes the data visible in every screen" tight>
      {error ? <EmptyState icon="alert" title="Could not load tenants" text={error} action={<button className="btn" onClick={reload}>Retry</button>} />
        : loading ? <TableSkeleton rows={6} />
        : tenants.length === 0 ? <EmptyState icon="layers" title="No tenants" text="Create one to get started." />
        : <div className="table-wrap"><table>
          <thead><tr><th>Tenant</th><th>Slug</th><th>Plan</th><th className="right">Users</th><th className="right">Trips</th><th>Created</th><th>Status</th><th></th></tr></thead>
          <tbody>{tenants.map(t => <tr key={t.id} className={t.id === tenantId ? 'active' : ''}>
            <td><strong>{t.name}</strong>{t.id === tenantId && <span style={{ marginLeft: 8 }}><Badge tone="brand">Current</Badge></span>}</td>
            <td className="mono muted">{t.slug}</td>
            <td><Badge tone="purple">{t.plan}</Badge></td>
            <td className="right number">{t._count?.users ?? 0}</td>
            <td className="right number">{t._count?.trips ?? 0}</td>
            <td className="muted">{dateLabel(t.createdAt)}</td>
            <td><Badge tone={t.isActive ? 'success' : 'danger'} dot>{t.isActive ? 'Active' : 'Inactive'}</Badge></td>
            <td><div className="row" style={{ gap: 4 }}>
              {t.id !== tenantId && <button className="btn btn-sm" onClick={() => { switchTo(t.id); toast(`Switched to ${t.name}`, 'success'); }}>Switch</button>}
              <button className="btn btn-sm" onClick={() => setAssignTo(t.id)}>Add user</button>
              {t.id !== 'default' && <button className="btn btn-sm" onClick={() => toggleActive(t)}>{t.isActive ? 'Disable' : 'Enable'}</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
    </Card>

    <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create tenant" footer={<>
      <button className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
      <button className="btn btn-primary" onClick={create}>Create tenant</button>
    </>}>
      <div className="form-grid">
        <div className="field"><label>Company name</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. PGT Logistics" /></div>
        <div className="field"><label>Slug</label><input className="input" value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} placeholder="pgt-logistics" /></div>
        <div className="field"><label>Plan</label><select className="select" value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value })}><option>standard</option><option>enterprise</option></select></div>
      </div>
      <p className="subtle" style={{ fontSize: 12, marginTop: 14 }}>The new tenant starts empty. Assign an existing user or create new users for it.</p>
    </Modal>

    <Modal open={!!assignTo} onClose={() => setAssignTo(null)} title="Assign user to tenant" footer={<>
      <button className="btn" onClick={() => setAssignTo(null)}>Cancel</button>
      <button className="btn btn-primary" onClick={assign}>Assign</button>
    </>}>
      <div className="field"><label>User email</label><input className="input" value={email} onChange={e => setEmail(e.target.value)} placeholder="user@company.com" /></div>
      <p className="subtle" style={{ fontSize: 12, marginTop: 12 }}>The user's default tenant changes; their existing records stay with their original tenant.</p>
    </Modal>
  </>;
}
