import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useAuth } from '../lib/auth';
import { useLocalStorage } from '../lib/hooks';
import { Badge, useTheme } from './ui';
import { useTenant } from '../lib/tenant';
import { initials } from '../lib/format';

type NavItem = { to: string; label: string; icon: IconName; badge?: number; superAdminOnly?: boolean };
type NavGroup = { section: string; items: NavItem[] };

const nav: NavGroup[] = [
  { section: 'Workspace', items: [
    { to: '/', label: 'Dashboard', icon: 'dashboard' },
    { to: '/reports', label: 'Reports', icon: 'reports' },
  ]},
  { section: 'Operations', items: [
    { to: '/trips', label: 'Trip log book', icon: 'trips' },
    { to: '/fleet', label: 'Fleet', icon: 'fleet' },
    { to: '/clients', label: 'Clients', icon: 'clients' },
    { to: '/vendors', label: 'Vendors', icon: 'vendors' },
  ]},
  { section: 'Finance', items: [
    { to: '/ledgers', label: 'Ledgers', icon: 'finance' },
    { to: '/cashflow', label: 'Cash flow', icon: 'receipt' },
    { to: '/staff', label: 'Staff & payroll', icon: 'clients' },
    { to: '/invoices', label: 'FBR e-invoicing', icon: 'file' },
  ]},
  { section: 'Intelligence', items: [
    { to: '/intelligence', label: 'Intelligence', icon: 'activity' },
    { to: '/ask', label: 'Ask PGT', icon: 'sparkles' },
    { to: '/audit', label: 'Audit trail', icon: 'audit' },
  ]},
  { section: 'System', items: [
    { to: '/field', label: 'Field app', icon: 'phone' },
    { to: '/integrations', label: 'Integrations', icon: 'layers', superAdminOnly: true },
    { to: '/settings', label: 'Settings', icon: 'settings' },
    { to: '/tenants', label: 'Tenants', icon: 'layers', superAdminOnly: true },
  ]},
];

function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: (NavItem & { section: string })[] }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(i => `${i.label} ${i.section} ${i.to}`.toLowerCase().includes(needle));
  }, [q, items]);

  useEffect(() => { if (open) { setQ(''); setSel(0); window.setTimeout(() => inputRef.current?.focus(), 20); } }, [open]);
  useEffect(() => { setSel(0); }, [q]);
  if (!open) return null;

  const go = (to: string) => { navigate(to); onClose(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); }
    if (e.key === 'Enter' && results[sel]) go(results[sel].to);
  };

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal palette" role="dialog" aria-label="Command palette" onKeyDown={onKey}>
        <div className="palette-input-wrap">
          <Icon name="search" />
          <input ref={inputRef} className="palette-input" placeholder="Search pages and actions…" value={q} onChange={e => setQ(e.target.value)} />
          <kbd style={{ fontSize: 11, color: 'var(--text-3)' }}>ESC</kbd>
        </div>
        <div className="palette-list">
          {results.length === 0 && <div className="table-empty">No matches for “{q}”</div>}
          {results.map((item, i) => {
            const prev = results[i - 1];
            return (
              <div key={item.to}>
                {(!prev || prev.section !== item.section) && <div className="palette-group">{item.section}</div>}
                <button className={`palette-item${i === sel ? ' selected' : ''}`} onClick={() => go(item.to)} onMouseEnter={() => setSel(i)}>
                  <span className="pi-icon"><Icon name={item.icon} /></span>
                  <span><strong>{item.label}</strong><small>{item.to}</small></span>
                </button>
              </div>
            );
          })}
        </div>
        <div className="palette-foot">↑↓ to navigate · Enter to open · Esc to close</div>
      </div>
    </div>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useLocalStorage('pgt-sidebar-collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const { user, logout } = useAuth();
  const { tenant, tenants, tenantId, switchTo, isSuperAdmin } = useTenant();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onLogout = () => { logout(); navigate('/login'); };
  const visibleNav = nav
    .map(group => ({ ...group, items: group.items.filter(i => !i.superAdminOnly || isSuperAdmin) }))
    .filter(group => group.items.length > 0);
  const paletteItems = visibleNav.flatMap(g => g.items.map(i => ({ ...i, section: g.section })));
  const activeItem = paletteItems.find(i => i.to === location.pathname) || paletteItems[0];
  const activeSection = activeItem?.section || 'Workspace';

  return (
    <div className="shell">
      {mobileOpen && <div className="drawer-backdrop" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${collapsed ? ' collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">P</div>
          <div className="brand-text">
            <div className="brand-name">PGT <span>ERP</span></div>
            <div className="brand-sub" title={tenant?.name}>{tenant?.name || 'Control Tower 3.0'}</div>
          </div>
        </div>
        <nav className="sidebar-nav">
          {visibleNav.map(group => (
            <div key={group.section}>
              <div className="nav-section">{group.section}</div>
              {group.items.map(item => (
                <NavLink key={item.to} to={item.to} end={item.to === '/'}
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                  title={collapsed ? item.label : undefined}>
                  <span className="nav-icon"><Icon name={item.icon} /></span>
                  <span className="nav-label">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="avatar">{initials(user?.name)}</div>
          <div className="sidebar-foot-text">
            <strong>{user?.name || 'User'}</strong>
            <small>{user?.role || 'Member'}</small>
          </div>
          <button className="icon-btn" onClick={onLogout} title="Sign out" style={{ marginLeft: 'auto' }}><Icon name="logout" /></button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn" onClick={() => setMobileOpen(o => !o)} aria-label="Toggle menu"><Icon name="menu" /></button>
          <button className="icon-btn hidden-sm" onClick={() => setCollapsed(c => !c)} aria-label="Collapse sidebar"><Icon name={collapsed ? 'down' : 'up'} /></button>
          <div className="breadcrumb hidden-sm" aria-label="Breadcrumb">
            <span>{activeSection}</span><span className="sep">/</span><span className="current">{activeItem?.label || 'Dashboard'}</span>
          </div>
          <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
            <Icon name="search" /><span>Search trips, clients, ledgers…</span><kbd>⌘ K</kbd>
          </button>
          <div className="topbar-right">
            {isSuperAdmin && tenants.length > 0 ? (
              <select className="select hidden-sm" style={{ width: 168, height: 32 }} value={tenantId || ''} onChange={e => switchTo(e.target.value)} title="Switch tenant">
                {tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            ) : <Badge tone="brand" dot>{tenant?.name || 'Tenant'}</Badge>}
            <span className="pill-status hidden-sm"><span className="dot" />Live</span>
            <button className="icon-btn" onClick={() => navigate('/ask')} title="Ask PGT"><Icon name="sparkles" /></button>
            <button className="icon-btn" onClick={toggle} title={theme === 'light' ? 'Dark mode' : 'Light mode'}>
              <Icon name={theme === 'light' ? 'moon' : 'sun'} />
            </button>
            <div className="avatar" title={user?.email}>{initials(user?.name)}</div>
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={paletteItems} />
    </div>
  );
}

export function ShellSlot({ children }: { children: ReactNode }) { return <>{children}</>; }
