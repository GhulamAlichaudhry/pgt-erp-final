import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useAuth } from './lib/auth';
import { LoginPage } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Trips } from './pages/Trips';
import { Ledgers } from './pages/Ledgers';
import { ResourcePage } from './pages/ResourcePage';
import { PartyPage } from './pages/PartyPage';
import { FleetPage } from './pages/FleetPage';
import { CashFlow } from './pages/CashFlow';
import { StaffPage } from './pages/StaffPage';
import { ReportsPage } from './pages/ReportsPage';
import { FbrDesk } from './pages/FbrDesk';
import { AskPgt } from './pages/AskPgt';
import { Intelligence } from './pages/Intelligence';
import { Settings } from './pages/Settings';
import { Tenants } from './pages/Tenants';
import { Field } from './pages/Field';
import { Integrations } from './pages/Integrations';
import { useTenant } from './lib/tenant';

function Protected() {
  const { user } = useAuth();
  return user ? <AppShell /> : <Navigate to="/login" replace />;
}

export default function App() {
  const { tenantId } = useTenant();
  return (
    // Remount pages when the active tenant changes so every view refetches.
    <Routes key={tenantId || 'none'}>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Protected />}>
        <Route index element={<Dashboard />} />
        <Route path="trips" element={<Trips />} />
        <Route path="ledgers" element={<Ledgers />} />
        <Route path="clients" element={<PartyPage kind="clients" />} />
        <Route path="vendors" element={<PartyPage kind="vendors" />} />
        <Route path="fleet" element={<FleetPage />} />
        <Route path="invoices" element={<FbrDesk />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="cashflow" element={<CashFlow />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="finance" element={<Navigate to="/cashflow" replace />} />
        <Route path="ask" element={<AskPgt />} />
        <Route path="intelligence" element={<Intelligence />} />
        <Route path="audit" element={<ResourcePage kind="audit" />} />
        <Route path="settings" element={<Settings />} />
        <Route path="tenants" element={<Tenants />} />
        <Route path="field" element={<Field />} />
        <Route path="integrations" element={<Integrations />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
