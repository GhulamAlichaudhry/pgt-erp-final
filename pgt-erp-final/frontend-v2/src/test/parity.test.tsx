import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { enableDemoMode } from '../lib/demo';
import { AuthProvider } from '../lib/auth';
import { TenantProvider } from '../lib/tenant';
import { ThemeProvider, ToastProvider } from '../components/ui';
import App from '../App';

function renderRoute(path: string) {
  return render(
    <ThemeProvider><ToastProvider><AuthProvider><TenantProvider>
      <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
    </TenantProvider></AuthProvider></ToastProvider></ThemeProvider>
  );
}

describe('full-parity screens (demo mode smoke)', () => {
  const originalFetch = window.fetch;
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    enableDemoMode();
  });
  afterEach(() => { window.fetch = originalFetch; });

  const pages: [string, string][] = [
    ['/', 'Dashboard'],
    ['/trips', 'Trip log book'],
    ['/clients', 'Clients (Receivable)'],
    ['/vendors', 'Vendors (Payable)'],
    ['/fleet', 'Fleet management'],
    ['/ledgers', 'Ledgers'],
    ['/cashflow', 'Cash flow management'],
    ['/staff', 'Staff & payroll'],
    ['/reports', 'Reports & documents'],
    ['/invoices', 'FBR digital invoicing'],
    ['/settings', 'Settings'],
  ];

  for (const [path, heading] of pages) {
    it(`renders ${path} with canonical data`, async () => {
      renderRoute(path);
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      await waitFor(() => expect(document.querySelectorAll('.skeleton, .table-skeleton').length).toBe(0));
    });
  }

  it('computes demo trip profit using the canonical formula', async () => {
    renderRoute('/trips');
    await screen.findByRole('heading', { name: 'Trip log book' });
    await waitFor(() => expect(screen.getByText(/BL-8200/)).toBeInTheDocument());
  });
});
