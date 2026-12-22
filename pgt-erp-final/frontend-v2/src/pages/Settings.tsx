import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Row } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTenant } from '../lib/tenant';
import { useAsync } from '../lib/hooks';
import { initials } from '../lib/format';
import { ROLES } from '../lib/formulas';
import { Badge, Card, EmptyState, Modal, PageHeader, TableSkeleton, useTheme, useToast } from '../components/ui';
import { Icon } from '../components/Icon';

const COMPANY_KEY = 'pgt_company';
const defaultCompany = {
  name: 'PGT International (Private) Limited', ntn: 'B223032', phone: '0300-1210706',
  email: 'ceo@pgtinternational.com', address: 'PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal',
  bankName: 'Allied Bank Limited (ABL)', bankAccount: 'PGT International Pvt Ltd', bankNum: 'ABL #0016',
};
const ROLE_PERMS: Record<string, string[]> = {
  'Super Admin': ['All modules', 'User management', 'System settings', 'Delete records', 'Process payroll'],
  'Manager Finance': ['All modules', 'Finance & reports', 'User management', 'Process payroll'],
  'Accounts Manager': ['Clients & vendors', 'Ledgers & payments', 'Expenses', 'Payroll', 'Reports'],
  'Operations': ['Trips (full)', 'Fleet (full)', 'Field desk', 'View dashboard', 'No finance'],
  'Data Entry': ['Add trips only', 'Add expenses', 'No edit/delete', 'No finance', 'No settings'],
  'Report Viewer': ['Dashboard view', 'Reports only', 'Read only'],
};

export function Settings() {
  const { user, logout } = useAuth();
  const { tenant } = useTenant();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'company' | 'users' | 'audit' | 'danger'>('company');
  const [company, setCompany] = useState<Row>(() => {
    try { return { ...defaultCompany, ...JSON.parse(localStorage.getItem(COMPANY_KEY) || '{}') }; } catch { return defaultCompany; }
  });
  const [users, setUsers] = useState<Row[]>([]);
  const [userForm, setUserForm] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetStep, setResetStep] = useState(0);
  const [resetCode, setResetCode] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');

  const fbr = useAsync(() => api.fbrStatus(), []);
  const audit = useAsync(() => tab === 'audit' ? api.audit({ limit: 100 }) : Promise.resolve({ data: [], total: 0 }), [tab]);
  const counts = useAsync(() => api.overview(), [tab]);

  const loadUsers = () => api.users().then(setUsers).catch(() => setUsers([]));
  useEffect(() => {
    if (tab === 'users') loadUsers().catch(() => {});
  }, [tab]);

  const isSuper = user?.role === 'Super Admin';
  const isFinance = isSuper || user?.role === 'Manager Finance' || user?.role === 'Accounts Manager';

  const saveCompany = () => {
    localStorage.setItem(COMPANY_KEY, JSON.stringify(company));
    toast('Company profile saved on this device', 'success');
  };

  const saveUser = async () => {
    if (!userForm) return;
    if (!String(userForm.name || '').trim() || !String(userForm.email || '').trim()) { toast('Name and email are required', 'error'); return; }
    if (!userForm.id && String(userForm.password || '').length < 8) { toast('Password must be at least 8 characters', 'error'); return; }
    setBusy(true);
    try {
      await api.saveUser(userForm, userForm.id ? String(userForm.id) : undefined);
      toast('User saved', 'success'); setUserForm(null); await loadUsers();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save user', 'error'); }
    finally { setBusy(false); }
  };

  const removeUser = async (row: Row) => {
    if (!window.confirm(`Delete user ${row.name}?`)) return;
    try { await api.deleteUser(String(row.id)); toast('User deleted', 'success'); await loadUsers(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Delete failed', 'error'); }
  };

  const recompute = async () => {
    if (!window.confirm('Recompute all trip profits from the canonical formula?')) return;
    try { const r = await api.recomputeProfits(); toast(r.message || 'Profits recomputed', 'success'); }
    catch (e) { toast(String(e), 'error'); }
  };

  const reset = async () => {
    if (resetCode !== 'DELETE ALL DATA' || resetConfirm !== 'YES DELETE ALL DATA') return;
    try { await api.resetAll(); toast('Operational data reset', 'success'); setResetStep(0); setResetCode(''); setResetConfirm(''); }
    catch (e) { toast(String(e), 'error'); }
  };

  return <>
    <PageHeader eyebrow="System" title="Settings" sub="Company profile, users and roles, audit trail and maintenance."
      actions={<button className="btn btn-danger" onClick={logout}><Icon name="logout" /> Sign out</button>} />

    <div className="tabbar" style={{ marginBottom: 16 }}>
      <button className={tab === 'company' ? 'active' : ''} onClick={() => setTab('company')}>Company & account</button>
      <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Users & roles</button>
      {isFinance && <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>Audit</button>}
      {isSuper && <button className={tab === 'danger' ? 'active' : ''} onClick={() => setTab('danger')}>Maintenance</button>}
    </div>

    {tab === 'company' && <div className="grid grid-2">
      <div className="stack">
        <Card title="Company information" desc="Used on printed invoices, statements and reports">
          <div className="form-grid">
            {[['name', 'Company name'], ['ntn', 'NTN'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address'], ['bankName', 'Bank'], ['bankAccount', 'Bank account'], ['bankNum', 'Bank number']].map(([k, label]) => (
              <div className="field" key={k}><label>{label}</label><input className="input" value={company[k] || ''} onChange={e => setCompany({ ...company, [k]: e.target.value })} /></div>
            ))}
          </div>
          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={saveCompany}>Save company profile</button>
        </Card>
        <Card title="Your account" desc="Signed-in user and permissions">
          <div className="row" style={{ gap: 14, marginBottom: 18 }}>
            <div className="avatar" style={{ width: 48, height: 48, flexBasis: 48, fontSize: 16 }}>{initials(user?.name)}</div>
            <div><strong style={{ fontSize: 16 }}>{user?.name}</strong><p className="muted" style={{ fontSize: 13 }}>{user?.email}</p></div>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <Badge tone="brand">{user?.role}</Badge>
            <Badge tone="purple">{tenant?.name || user?.tenantId || 'Tenant'}</Badge>
            {user?.branch && <Badge tone="info">{user.branch}</Badge>}
            <Badge tone={user?.isActive ? 'success' : 'danger'} dot>{user?.isActive ? 'Active' : 'Inactive'}</Badge>
          </div>
        </Card>
      </div>
      <div className="stack">
        <Card title="Appearance" desc="Choose how PGT ERP looks on this device">
          <div className="row between"><div><strong>Theme</strong><p className="muted" style={{ fontSize: 12 }}>Currently {theme} mode</p></div>
            <button className="btn" onClick={toggle}><Icon name={theme === 'light' ? 'moon' : 'sun'} /> Switch to {theme === 'light' ? 'dark' : 'light'}</button></div>
        </Card>
        <Card title="Integrations" desc="External services connected to this workspace">
          <div className="row between" style={{ paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
            <div className="row"><Icon name="receipt" style={{ color: 'var(--brand)' }} /><div><strong>FBR e-invoicing</strong><p className="muted" style={{ fontSize: 12 }}>Pakistan tax authority digital invoices</p></div></div>
            <Badge tone={fbr.data?.enabled ? 'success' : 'warning'} dot>{fbr.data?.enabled ? 'Configured' : 'Not configured'}</Badge>
          </div>
          <div className="row between" style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
            <div className="row"><Icon name="sparkles" style={{ color: 'var(--purple)' }} /><div><strong>Ask PGT copilot</strong><p className="muted" style={{ fontSize: 12 }}>AI + deterministic intelligence</p></div></div><Badge tone="purple" dot>Available</Badge>
          </div>
          <div className="row between" style={{ paddingTop: 14 }}>
            <div className="row"><Icon name="layers" style={{ color: 'var(--info)' }} /><div><strong>Open API & webhooks</strong><p className="muted" style={{ fontSize: 12 }}>Scoped keys and signed events</p></div></div>
            <button className="btn btn-sm" onClick={() => navigate('/integrations')}>Manage →</button>
          </div>
        </Card>
        <Card title="About this build" desc="Control Tower 3.0">
          <div className="col" style={{ gap: 9, fontSize: 13 }}>
            {[['Application', 'PGT ERP 3.0 — Control Tower'], ['Frontend', 'React 18 · TypeScript · Vite'], ['Design system', 'Warm paper · ink rail · light & dark'], ['API', 'Existing Express /v1 backend'], ['Navigation', 'Command palette (⌘K / Ctrl+K)']].map(([k, v]) => (
              <div className="row between" key={k}><span className="muted">{k}</span><strong>{v}</strong></div>
            ))}
          </div>
        </Card>
      </div>
    </div>}

    {tab === 'users' && <>
      <Card title="Users & roles" desc={`${users.length} accounts`} tight
        action={<button className="btn btn-primary btn-sm" onClick={() => setUserForm({ name: '', email: '', password: '', role: 'Operations', branch: 'SWL', active: true })}><Icon name="plus" /> Add user</button>}>
        {isSuper ? (users.length ? <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Branch</th><th>Status</th><th></th></tr></thead>
          <tbody>{users.map(u => <tr key={u.id}>
            <td><strong>{u.name}</strong></td><td className="muted">{u.email}</td>
            <td><Badge tone={u.role === 'Super Admin' ? 'danger' : u.role === 'Manager Finance' ? 'brand' : 'neutral'}>{u.role}</Badge></td>
            <td className="muted">{u.branch}</td>
            <td><Badge tone={u.active !== false ? 'success' : 'danger'} dot>{u.active !== false ? 'Active' : 'Inactive'}</Badge></td>
            <td><div className="row-actions"><button className="btn btn-sm" onClick={() => setUserForm({ ...u, password: '' })}>Edit</button><button className="icon-btn" onClick={() => removeUser(u)}><Icon name="trash" size={15} /></button></div></td>
          </tr>)}</tbody>
        </table></div> : <EmptyState icon="clients" title="No users" />) : <div className="note">View only — only Super Admins can manage users.</div>}
      </Card>
      <div className="connector-grid" style={{ marginTop: 16 }}>
        {ROLES.map(r => <Card key={r} title={r} desc={ROLE_PERMS[r]?.join(' · ') || ''}>
          <div className="row wrap" style={{ gap: 6 }}>{ROLE_PERMS[r]?.map(p => <Badge key={p}>{p}</Badge>)}</div>
        </Card>)}
      </div>
    </>}

    {tab === 'audit' && <Card title="Audit trail" desc="Immutable record of who changed what" tight>
      {audit.loading ? <TableSkeleton rows={8} /> : audit.data?.data?.length ? <div className="table-wrap"><table>
        <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
        <tbody>{audit.data.data.map((r: Row) => <tr key={r.id}>
          <td className="muted">{new Date(r.createdAt).toLocaleString()}</td>
          <td>{r.actorName || r.userName || 'System'}</td><td><strong>{r.action}</strong></td>
          <td className="mono">{r.entity || r.table || '—'} {r.recordId || r.entityId || ''}</td>
          <td style={{ fontSize: 12, maxWidth: 320 }}>{String(r.details || JSON.stringify(r.newValues || {})).slice(0, 160)}</td>
        </tr>)}</tbody>
      </table></div> : <EmptyState icon="audit" title="No audit entries" />}
    </Card>}

    {tab === 'danger' && <div className="stack">
      <Card title="Data maintenance" desc="Recompute derived values from the canonical formulas">
        <p className="muted" style={{ fontSize: 12 }}>Recalculates every trip profit as client freight + WSC + client halting − vendor freight + munshiyana − vendor halting − vendor WSC.</p>
        <button className="btn" onClick={recompute}><Icon name="refresh" /> Recompute all profits</button>
        <div className="row wrap" style={{ gap: 12, marginTop: 16, fontSize: 12 }}>
          {[['Trips', counts.data?.tripCount], ['Receivables', counts.data?.totalReceivables], ['Payables', counts.data?.totalPayables]].map(([k, v]) => (
            <Badge key={String(k)} tone="info">{k}: {typeof v === 'number' && String(k) !== 'Trips' ? v.toLocaleString() : v ?? '—'}</Badge>
          ))}
        </div>
      </Card>
      <Card title="Reset operational data" desc="Irreversible — requires two confirmation phrases">
        <div className="note">Deletes operational data. Company profile, user accounts and the audit trail are kept. On the live server this is disabled unless ALLOW_DATA_RESET is set.</div>
        {resetStep === 0 && <button className="btn btn-danger" style={{ marginTop: 14 }} onClick={() => setResetStep(1)}>Reset all data…</button>}
        {resetStep === 1 && <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
          <input className="input" value={resetCode} onChange={e => setResetCode(e.target.value.toUpperCase())} placeholder="Type DELETE ALL DATA" />
          <button className="btn btn-danger" disabled={resetCode !== 'DELETE ALL DATA'} onClick={() => setResetStep(2)}>Continue</button>
          <button className="btn" onClick={() => { setResetStep(0); setResetCode(''); }}>Cancel</button>
        </div>}
        {resetStep === 2 && <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
          <input className="input" value={resetConfirm} onChange={e => setResetConfirm(e.target.value.toUpperCase())} placeholder="Type YES DELETE ALL DATA" />
          <button className="btn btn-danger" disabled={resetConfirm !== 'YES DELETE ALL DATA'} onClick={reset}>Delete all operational data</button>
          <button className="btn" onClick={() => { setResetStep(0); setResetConfirm(''); }}>Cancel</button>
        </div>}
      </Card>
    </div>}

    <Modal open={!!userForm} onClose={() => setUserForm(null)} title={userForm?.id ? `Edit ${userForm.name}` : 'Add user'}
      footer={<><button className="btn" onClick={() => setUserForm(null)}>Cancel</button><button className="btn btn-primary" onClick={saveUser} disabled={busy}>Save</button></>}>
      {userForm && <div className="form-grid">
        <div className="field"><label>Name *</label><input className="input" value={userForm.name || ''} onChange={e => setUserForm({ ...userForm, name: e.target.value })} /></div>
        <div className="field"><label>Email *</label><input className="input" value={userForm.email || ''} onChange={e => setUserForm({ ...userForm, email: e.target.value })} /></div>
        <div className="field"><label>Password {userForm.id && '(blank = keep)'}</label><input type="password" className="input" value={userForm.password || ''} onChange={e => setUserForm({ ...userForm, password: e.target.value })} /></div>
        <div className="field"><label>Role</label><select className="select" value={userForm.role || 'Operations'} onChange={e => setUserForm({ ...userForm, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></div>
        <div className="field"><label>Branch</label><select className="select" value={userForm.branch || 'SWL'} onChange={e => setUserForm({ ...userForm, branch: e.target.value })}><option>SWL</option><option>KHI</option><option>LHR</option></select></div>
        <div className="field"><label>Status</label><select className="select" value={userForm.active === false ? 'Inactive' : 'Active'} onChange={e => setUserForm({ ...userForm, active: e.target.value === 'Active' })}><option>Active</option><option>Inactive</option></select></div>
      </div>}
    </Modal>
  </>;
}
