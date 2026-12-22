import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setActiveTenant, type Row } from './api';
import { useAuth } from './auth';

type TenantValue = {
  tenant: Row | null;
  tenants: Row[];
  tenantId: string | null;
  loading: boolean;
  isSuperAdmin: boolean;
  switchTo: (id: string) => void;
  refresh: () => void;
};

const TenantContext = createContext<TenantValue>({
  tenant: null, tenants: [], tenantId: null, loading: true, isSuperAdmin: false,
  switchTo: () => {}, refresh: () => {},
});
export const useTenant = () => useContext(TenantContext);

export function TenantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [tenant, setTenant] = useState<Row | null>(null);
  const [tenants, setTenants] = useState<Row[]>([]);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const isSuperAdmin = user?.role === 'Super Admin';

  useEffect(() => {
    if (!user) {
      setTenant(null); setTenants([]); setTenantId(null); setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const saved = localStorage.getItem('pgt-active-tenant');
    const initial = isSuperAdmin && saved ? saved : (user.tenantId || 'default');
    setActiveTenant(initial);
    setTenantId(initial);

    Promise.all([
      api.currentTenant(),
      isSuperAdmin ? api.tenants() : Promise.resolve([]),
    ]).then(([current, all]) => {
      if (!alive) return;
      setTenant(current);
      setTenants(all);
    }).catch(() => {
      if (alive) setTenant({ id: initial, name: 'Current tenant', slug: '', plan: 'standard' });
    }).finally(() => { if (alive) setLoading(false); });

    return () => { alive = false; };
  }, [user?.id, isSuperAdmin, nonce]);

  const switchTo = useCallback((id: string) => {
    setActiveTenant(id);
    localStorage.setItem('pgt-active-tenant', id);
    setTenantId(id);
    setNonce(n => n + 1);
  }, []);

  const refresh = useCallback(() => setNonce(n => n + 1), []);
  const value = useMemo(() => ({ tenant, tenants, tenantId, loading, isSuperAdmin, switchTo, refresh }),
    [tenant, tenants, tenantId, loading, isSuperAdmin, switchTo, refresh]);

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}
