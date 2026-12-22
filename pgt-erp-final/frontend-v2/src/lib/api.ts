/** Typed API client. Talks to the existing Express backend at /v1. */
const BASE = '/v1';
const SESSION_KEY = 'pgt_session'; // shared with v1 so switching apps keeps the session

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId?: string;
  branch?: string | null;
  isActive?: boolean;
}

export interface Session {
  user: User;
  access_token: string;
  refresh_token?: string;
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let activeTenantId: string | null = null;

/** Super Admins can act inside another tenant; every request carries the header. */
export function setActiveTenant(id: string | null) {
  activeTenantId = id;
}

function applyTokens(access: string, refresh?: string) {
  accessToken = access;
  refreshToken = refresh ?? null;
}

export function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s?.access_token || !s?.user) return null;
    applyTokens(s.access_token, s.refresh_token);
    activeTenantId = s.user?.tenantId ?? null;
    return s;
  } catch {
    return null;
  }
}

export function saveSession(user: User, access: string, refresh?: string) {
  applyTokens(access, refresh);
  const s: Session = { user, access_token: access, refresh_token: refresh };
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export function clearSession() {
  accessToken = null;
  refreshToken = null;
  activeTenantId = null;
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

async function refresh(): Promise<string> {
  if (!refreshToken) throw new Error('Session expired');
  const res = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!res.ok) throw new Error('Session expired');
  const body = await res.json();
  const token = body.access_token as string;
  applyTokens(token, refreshToken ?? undefined);
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Session;
      s.access_token = token;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    }
  } catch { /* ignore */ }
  return token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, opts: RequestInit = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as Record<string, string> || {}) };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (activeTenantId) headers['X-Tenant-Id'] = activeTenantId;

  const res = await fetch(`${BASE}${path}`, { ...opts, headers });

  if (res.status === 401 && retry && refreshToken) {
    try {
      await refresh();
      return request<T>(path, opts, false);
    } catch {
      clearSession();
      window.location.assign('/login');
      throw new ApiError('Session expired', 401);
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new ApiError(body.error || `Request failed (${res.status})`, res.status);
  }
  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export type Row = Record<string, any>;
export const unwrap = <T>(res: { data: T }): T => res.data;

export const api = {
  // auth
  login: async (email: string, password: string) => {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body.error || 'Login failed', res.status);
    saveSession(body.user, body.access_token, body.refresh_token);
    setActiveTenant((body.user as User).tenantId ?? null);
    return body.user as User;
  },
  me: () => request<{ data: User }>('/auth/me').then(unwrap),

  // overview / reports
  overview: (params: Record<string, string | number | undefined> = {}) =>
    request<{ data: any }>(`/reports/overview${qs(params)}`).then(unwrap),
  dashboard: () => request<{ data: any }>('/reports/dashboard').then(unwrap),
  receivables: () => request<{ data: Row[]; total: number }>('/reports/receivables'),
  payables: () => request<{ data: Row[]; total: number }>('/reports/payables'),
  pnl: (month?: string) => request<{ data: any }>(`/reports/pnl${qs({ month })}`).then(unwrap),

  // trips
  trips: (params: Record<string, string | number | boolean | undefined> = {}) =>
    request<{ data: Row[]; total: number }>(`/trips${qs(params)}`),
  trip: (id: string) => request<{ data: Row }>(`/trips/${id}`).then(unwrap),
  createTrip: (body: Row) => request<Row>('/trips', json('POST', body)),
  updateTrip: (id: string, body: Row) => request<Row>(`/trips/${id}`, json('PUT', body)),
  tripStatus: (id: string, status: string) => request<Row>(`/trips/${id}/status`, json('PATCH', { status })),
  deleteTrip: (id: string) => request<null>(`/trips/${id}`, { method: 'DELETE' }),
  tripDocuments: (id: string) => request<{ data: Row[] }>(`/trips/${id}/documents`).then(unwrap),

  // parties
  clients: () => request<{ data: Row[] }>('/clients').then(r => r.data),
  vendors: () => request<{ data: Row[] }>('/vendors').then(r => r.data),
  client: (id: string) => request<{ data: Row }>(`/clients/${id}`).then(unwrap),
  vendor: (id: string) => request<{ data: Row }>(`/vendors/${id}`).then(unwrap),
  clientLedger: (id: string) => request<{ data: Row[] }>(`/clients/${id}/ledger`).then(unwrap),
  vendorLedger: (id: string) => request<{ data: Row[] }>(`/vendors/${id}/ledger`).then(unwrap),
  clientStatement: (id: string) => request<{ data: any }>(`/clients/${id}/statement`).then(unwrap),
  vendorStatement: (id: string) => request<{ data: any }>(`/vendors/${id}/statement`).then(unwrap),
  saveClient: (body: Row, id?: string) => request<Row>(id ? `/clients/${id}` : '/clients', json(id ? 'PUT' : 'POST', body)),
  saveVendor: (body: Row, id?: string) => request<Row>(id ? `/vendors/${id}` : '/vendors', json(id ? 'PUT' : 'POST', body)),
  deleteClient: (id: string) => request<null>(`/clients/${id}`, { method: 'DELETE' }),
  deleteVendor: (id: string) => request<null>(`/vendors/${id}`, { method: 'DELETE' }),

  // fleet & finance
  fleet: () => request<{ data: Row[] }>('/fleet').then(r => r.data),
  saveVehicle: (body: Row, id?: string) => request<Row>(id ? `/fleet/${id}` : '/fleet', json(id ? 'PUT' : 'POST', body)),
  deleteVehicle: (id: string) => request<null>(`/fleet/${id}`, { method: 'DELETE' }),
  expenses: () => request<{ data: Row[] }>('/expenses').then(r => r.data),
  createExpense: (body: Row) => request<Row>('/expenses', json('POST', body)),
  deleteExpense: (id: string) => request<null>(`/expenses/${id}`, { method: 'DELETE' }),
  staff: () => request<{ data: Row[] }>('/staff').then(r => r.data),
  payroll: () => request<{ data: Row[] }>('/payroll/history').then(r => r.data),
  users: () => request<{ data: Row[] }>('/users').then(r => r.data),
  payments: () => request<{ data: Row[] }>('/payments').then(r => r.data),
  banks: () => request<{ data: Row[] }>('/payments/banks').then(r => r.data),
  createPayment: (body: Row) => request<Row>('/payments', json('POST', body)),

  // invoices / FBR / agent / audit
  invoices: () => request<{ data: Row[] }>('/invoices').then(r => r.data),
  fbrStatus: () => request<{ data: any }>('/fbr/status').then(unwrap),
  agentStatus: () => request<{ enabled: boolean; model: string | null }>('/agent/status'),
  agentAlerts: () => request<{ data: Row[] }>('/agent/alerts').then(unwrap),
  agentChat: (message: string) => request<{ data: any }>('/agent/chat', json('POST', { message })).then(unwrap),

  // intelligence (Phase 3)
  intelligenceSummary: () => request<{ data: any }>('/intelligence/summary').then(unwrap),
  intelligenceForecast: () => request<{ data: any }>('/intelligence/forecast').then(unwrap),
  intelligenceAnomalies: () => request<{ data: any[]; summary: any }>('/intelligence/anomalies'),
  intelligenceCapabilities: () => request<{ data: any }>('/intelligence/capabilities').then(unwrap),
  intelligenceAsk: (question: string) => request<{ data: any }>('/intelligence/ask', json('POST', { question })).then(unwrap),
  audit: (params: Record<string, string | number | undefined> = {}) =>
    request<{ data: Row[]; total?: number }>(`/admin/audit${qs(params)}`),

  // tenancy
  currentTenant: () => request<{ data: Row }>('/tenant').then(unwrap),
  tenants: () => request<{ data: Row[] }>('/admin/tenants').then(r => r.data),
  createTenant: (body: Row) => request<Row>('/admin/tenants', json('POST', body)),
  updateTenant: (id: string, body: Row) => request<Row>(`/admin/tenants/${id}`, json('PUT', body)),
  assignUser: (id: string, email: string) => request<Row>(`/admin/tenants/${id}/users`, json('POST', { email })),

  // ecosystem (Phase 4)
  integrationEvents: () => request<{ data: Row[] }>('/integrations/events').then(r => r.data),
  connectors: () => request<{ data: Row[]; scopes: string[] }>('/integrations/connectors'),
  apiKeys: () => request<{ data: Row[] }>('/integrations/api-keys').then(r => r.data),
  createApiKey: (body: Row) => request<{ data: Row; secret: string }>('/integrations/api-keys', json('POST', body)),
  revokeApiKey: (id: string) => request<Row>(`/integrations/api-keys/${id}`, { method: 'DELETE' }),
  webhooks: () => request<{ data: Row[] }>('/integrations/webhooks').then(r => r.data),
  createWebhook: (body: Row) => request<{ data: Row; secret: string }>('/integrations/webhooks', json('POST', body)),
  updateWebhook: (id: string, body: Row) => request<Row>(`/integrations/webhooks/${id}`, json('PUT', body)),
  deleteWebhook: (id: string) => request<null>(`/integrations/webhooks/${id}`, { method: 'DELETE' }),
  webhookDeliveries: (id: string) => request<{ data: Row[] }>(`/integrations/webhooks/${id}/deliveries`).then(r => r.data),
  testWebhook: (id: string) => request<{ data: Row }>(`/integrations/webhooks/${id}/test`, json('POST', {})),

  // full parity endpoints
  recycleTrips: () => request<{ data: Row[] }>('/trips/recycle').then(r => r.data),
  restoreTrip: (id: string) => request<Row>(`/trips/recycle/${id}/restore`, json('POST', {})),
  wipeDeletedTrip: (id: string) => request<null>(`/trips/recycle/${id}`, { method: 'DELETE' }),
  tripDocumentsList: (id: string) => request<{ data: Row[] }>(`/trips/${id}/documents`).then(r => r.data),
  saveStaff: (body: Row, id?: string) => request<Row>(id ? `/staff/${id}` : '/staff', json(id ? 'PUT' : 'POST', body)),
  deleteStaff: (id: string) => request<null>(`/staff/${id}`, { method: 'DELETE' }),
  staffAdvances: () => request<{ data: Row[] }>('/staff/advances').then(r => r.data),
  createStaffAdvance: (body: Row) => request<Row>('/staff/advances', json('POST', body)),
  deleteStaffAdvance: (id: string) => request<null>(`/staff/advances/${id}`, { method: 'DELETE' }),
  processPayroll: (body: Row) => request<Row>('/payroll/process', json('POST', body)),
  payrollLines: (id: string) => request<{ data: Row[] }>(`/payroll/${id}/lines`).then(r => r.data),
  saveUser: (body: Row, id?: string) => request<Row>(id ? `/users/${id}` : '/users', json(id ? 'PUT' : 'POST', body)),
  deleteUser: (id: string) => request<null>(`/users/${id}`, { method: 'DELETE' }),
  changePassword: (body: Row) => request<Row>('/auth/change-password', json('PUT', body)),
  recomputeProfits: () => request<Row>('/admin/recompute-profits', json('POST', {})),
  resetAll: () => request<Row>('/admin/reset-all', json('POST', {})),
  options: (kind?: string) => request<{ data: Row[] }>(`/staff/options${qs({ kind })}`).then(r => r.data),
  createOption: (body: Row) => request<Row>('/staff/options', json('POST', body)),
  deleteOption: (id: string) => request<null>(`/staff/options/${id}`, { method: 'DELETE' }),
  fbrSeller: () => request<{ data: Row }>('/fbr/seller').then(r => r.data),
  saveFbrSeller: (body: Row) => request<Row>('/fbr/seller', json('PUT', body)),
  fbrServices: () => request<{ data: Row[] }>('/fbr/services').then(r => r.data),
  saveFbrService: (body: Row, id?: string) => request<Row>(id ? `/fbr/services/${id}` : '/fbr/services', json(id ? 'PUT' : 'POST', body)),
  deleteFbrService: (id: string) => request<null>(`/fbr/services/${id}`, { method: 'DELETE' }),
  fbrBuyerLookup: (registrationNo: string) => request<{ data: Row }>('/fbr/buyer-lookup', json('POST', { registrationNo })).then(r => r.data),
  fbrReference: (kind: string) => request<{ data: Row[] }>(`/fbr/reference/${kind}`).then(r => r.data),
  createInvoiceFromTrip: (tripId: string) => request<Row>(`/invoices/from-trip/${tripId}`, json('POST', {})),
  resubmitInvoice: (id: string) => request<Row>(`/invoices/${id}/resubmit`, json('POST', {})),
  fleetAlerts: () => request<{ data: Row[] }>('/fleet/alerts/insurance').then(r => r.data),
  clientReminder: (id: string, body: Row) => request<Row>(`/clients/${id}/reminders`, json('POST', body)),
  alertRules: () => request<{ data: Row }>('/agent/alert-rules').then(r => r.data),
  saveAlertRules: (body: Row) => request<Row>('/agent/alert-rules', json('PUT', body)),
  briefingLatest: () => request<{ data: Row }>('/agent/briefing/latest').then(r => r.data),
};
export const excelUrl = (params: Record<string, string | number | undefined> = {}) => `/v1/reports/excel${qs(params)}`;
export const API_BASE = BASE;

/** Download the full Excel workbook with the same Authorization/tenant headers as API calls. */
export async function downloadExcel(params: Record<string, string | number | boolean | undefined> = {}) {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (activeTenantId) headers['X-Tenant-Id'] = activeTenantId;
  const res = await fetch(`${BASE}/reports/excel${qs(params)}`, { headers });
  if (!res.ok) throw new ApiError(`Excel export failed (${res.status})`, res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PGT_ERP_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
