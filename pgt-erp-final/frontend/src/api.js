import { ask } from './lib/ask.jsx';
// src/api.js — Centralised API client for PGT ERP
// All requests go through here. Token refresh is automatic.

const BASE = '/v1';
const SESSION_KEY = 'pgt_session';

let _accessToken = null;
let _refreshToken = null;

export const setTokens = (access, refresh) => {
  _accessToken  = access;
  _refreshToken = refresh;
};

export const clearTokens = () => {
  _accessToken  = null;
  _refreshToken = null;
};

export const saveSession = (user, access, refresh) => {
  setTokens(access, refresh);
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user, access_token: access, refresh_token: refresh }));
  } catch { /* private mode */ }
};

export const clearSession = () => {
  clearTokens();
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
};

export const readSession = () => {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved?.access_token || !saved?.user) return null;
    setTokens(saved.access_token, saved.refresh_token);
    return saved.user;
  } catch {
    return null;
  }
};

async function refreshAccessToken() {
  if (!_refreshToken) throw new Error('No refresh token');
  const res = await fetch(`${BASE}/auth/refresh`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ refresh_token: _refreshToken }),
  });
  if (!res.ok) throw new Error('Session expired. Please log in again.');
  const { access_token } = await res.json();
  _accessToken = access_token;
  return access_token;
}

async function request(path, opts = {}, retry = true) {
  const headers = {
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
  };
  if (_accessToken) headers['Authorization'] = `Bearer ${_accessToken}`;

  const res = await fetch(`${BASE}${path}`, { ...opts, headers });

  if (res.status === 401 && retry && _refreshToken) {
    try {
      const access = await refreshAccessToken();
      try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          saved.access_token = access;
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved));
        }
      } catch { /* ignore */ }
      return request(path, opts, false);
    } catch {
      clearTokens();
      window.location.reload(); // Force re-login
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `API error ${res.status}`);
    err.status = res.status;
    err.code = body.code;
    err.warnings = body.warnings;
    err.blockers = body.blockers;
    err.details = body.details;
    throw err;
  }

  // 204 no content
  if (res.status === 204) return null;
  return res.json();
}


// ── SECOND "YES" FOR LOOK-ALIKE NAMES AND TINY AMOUNTS ─────────────
// The server answers 409 with one of these codes when a save looks like a mistake.
// The person sees what looks wrong and chooses; the yes button sends the same save again with the flag.
const CHECKS = {
  SIMILAR_NAME: {
    flag: 'confirmSimilar',
    yes: 'Add as a new name',
    back: 'Pick the existing name',
    no: 'Not added. Pick the name that is already in the list.',
  },
  SMALL_AMOUNT: {
    flag: 'confirmSmall',
    yes: 'The amount is right',
    back: 'Fix the amount',
    no: 'Not saved. Check the amount.',
  },
};
export const withSecondYes = send => async data => {
  try {
    return await send(data);
  } catch (e) {
    const check = e.status === 409 && CHECKS[e.code];
    if (!check) throw e;
    if (!(await ask(e.message, { yes: check.yes, no: check.back }))) {
      const stop = new Error(check.no);
      stop.cancelled = true;
      throw stop;
    }
    return send({ ...data, [check.flag]: true });
  }
};

// ── AUTH ────────────────────────────────────────────────────────
export const login = async (email, password) => {
  const res = await fetch(`${BASE}/auth/login`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Login failed');
  }
  const data = await res.json();
  saveSession(data.user, data.access_token, data.refresh_token);
  return data.user;
};

export const changePassword = (currentPassword, newPassword) =>
  request('/auth/change-password', { method:'PUT', body:JSON.stringify({currentPassword,newPassword}) });

// ── DATA LOADERS (called once on login) ─────────────────────────
export const fetchTrips = (params = {}, signal) => {
  const qs = new URLSearchParams(params).toString();
  return request('/trips' + (qs ? `?${qs}` : ''), { signal });
};

export const fetchAll = async () => {
  const safe = (p) => p.catch(() => ({ data: [] }));
  const [trips, clients, vendors, vehicles, expenses, staff, payroll, users, payments, customBanks, assets] = await Promise.all([
    safe(request('/trips?limit=50&offset=0')),
    safe(request('/clients')),
    safe(request('/vendors')),
    safe(request('/fleet')),
    safe(request('/expenses')),
    safe(request('/staff')),
    safe(request('/payroll/history')),
    safe(request('/users')),
    safe(request('/payments')),
    safe(request('/payments/banks')),
    safe(request('/assets')),
  ]);

  // Attach payments to clients and vendors
  const clientList  = clients.data || [];
  const vendorList  = vendors.data || [];
  const paymentList = payments.data || [];

  const clientsWithPay = clientList.map(c => ({
    ...c,
    _payments: paymentList.filter(p => p.partyType === 'client' && p.clientId === c.id)
  }));
  const vendorsWithPay = vendorList.map(v => ({
    ...v,
    _payments: paymentList.filter(p => p.partyType === 'vendor' && p.vendorId === v.id)
  }));

  return {
    tripTotal:   trips.total ?? (trips.data || []).length,
    trips:       trips.data    || [],
    clients:     clientsWithPay,
    vendors:     vendorsWithPay,
    vehicles:    vehicles.data || [], // numbers used on trips before, suggested in the trip form
    assets,
    expenses:    expenses.data || [],
    staff:       staff.data    || [],
    payroll:     payroll.data  || [],
    users:       users.data    || [],
    customBanks: customBanks.data || [],
  };
};

// ── TRIPS ────────────────────────────────────────────────────────
export const createTrip    = (data,signal) => request('/trips',    { method:'POST',   body:JSON.stringify(data), signal });
export const fetchTrip     = (id)      => request(`/trips/${id}`);
export const updateTrip    = (id,data) => request(`/trips/${id}`,  { method:'PUT',    body:JSON.stringify(data) });
export const updateTripStatus = (id,status,payment) => request(`/trips/${id}/status`, { method:'PATCH', body:JSON.stringify({status,payment}) });
export const fetchPaidSuggestions = (clientId) => request('/trips/paid-suggestions' + (clientId ? `?clientId=${clientId}` : ''));
export const markTripsPaid = (tripIds) => request('/trips/mark-paid', { method:'POST', body:JSON.stringify({ tripIds }) });
export const fetchDataHealth = () => request('/reports/data-health');
export const deleteTrip    = (id)      => request(`/trips/${id}`,  { method:'DELETE' });

// ── CLIENTS ──────────────────────────────────────────────────────
export const fetchClients  = ()        => request('/clients');
export const fetchVendors  = ()        => request('/vendors');
export const fetchClientPayments = (clientId) => request(`/payments?partyType=client&clientId=${clientId}`);
export const fetchPayments = ()        => request('/payments');
export const fetchParties  = async () => {
  const [clients, vendors, payments] = await Promise.all([
    fetchClients(), fetchVendors(), fetchPayments(),
  ]);
  const paymentList = payments.data || [];
  return {
    clients: (clients.data || []).map(c => ({
      ...c,
      _payments: paymentList.filter(p => p.partyType === 'client' && p.clientId === c.id),
    })),
    vendors: (vendors.data || []).map(v => ({
      ...v,
      _payments: paymentList.filter(p => p.partyType === 'vendor' && p.vendorId === v.id),
    })),
  };
};
export const createClient  = withSecondYes(data => request('/clients', { method:'POST', body:JSON.stringify(data) }));
export const updateClient  = (id,data) => withSecondYes(d => request(`/clients/${id}`, { method:'PUT', body:JSON.stringify(d) }))(data);
export const mergeClient   = (id,intoId) => request(`/clients/${id}/merge`, { method:'POST', body:JSON.stringify({ intoId }) });
export const deleteClient  = (id)      => request(`/clients/${id}`, { method:'DELETE' });
export const fetchLedger   = (id)      => request(`/clients/${id}/ledger`);

// ── PAYMENTS (new unified endpoint) ─────────────────────────────
export const createPayment = withSecondYes(data => request('/payments', { method:'POST', body:JSON.stringify(data) }));
export const updatePayment = (id,data) => withSecondYes(d => request(`/payments/${id}`, { method:'PUT', body:JSON.stringify(d) }))(data);
export const fetchBanks    = ()        => request('/payments/banks');
export const fetchReceiptClients = () => request('/payments/receipt-clients');
export const fetchOwnReceipts = month => request('/payments/receipts?' + new URLSearchParams({month}));
export const createReceipt = withSecondYes(data => request('/payments/receipts', { method:'POST', body:JSON.stringify(data) }));

// ── VENDORS ──────────────────────────────────────────────────────
export const createVendor  = withSecondYes(data => request('/vendors', { method:'POST', body:JSON.stringify(data) }));
export const updateVendor  = (id,data) => withSecondYes(d => request(`/vendors/${id}`, { method:'PUT', body:JSON.stringify(d) }))(data);
export const mergeVendor   = (id,intoId) => request(`/vendors/${id}/merge`, { method:'POST', body:JSON.stringify({ intoId }) });
export const deleteVendor  = (id)      => request(`/vendors/${id}`, { method:'DELETE' });
export const fetchVendorLedger = (id)  => request(`/vendors/${id}/ledger`);

// ── ASSETS (things PGT owns) ─────────────────────────────────────
export const fetchAssets        = ()         => request('/assets');
export const fetchRemovedAssets = ()         => request('/assets/removed');
export const fetchAssetHistory  = (id)       => request(`/assets/${id}/history`);
export const createAsset        = (data)     => request('/assets',              { method:'POST',   body:JSON.stringify(data) });
export const updateAsset        = (id,data)  => request(`/assets/${id}`,        { method:'PUT',    body:JSON.stringify(data) });
export const addAssetRepair     = (id,data)  => request(`/assets/${id}/repairs`,{ method:'POST',   body:JSON.stringify(data) });
export const deleteAssetRepair  = (id,event) => request(`/assets/${id}/repairs/${event}`, { method:'DELETE' });
export const removeAsset        = (id)       => request(`/assets/${id}`,        { method:'DELETE' });
export const restoreAsset       = (id)       => request(`/assets/${id}/restore`,{ method:'POST' });
export const saveAssetLoan      = (id,data)  => request(`/assets/${id}/loan`,   { method:'PUT',    body:JSON.stringify(data) });
export const addInstallment     = (id,data)  => request(`/assets/${id}/installments`, { method:'POST', body:JSON.stringify(data) });
export const updateInstallment  = (id,iid,data) => request(`/assets/${id}/installments/${iid}`, { method:'PUT', body:JSON.stringify(data) });
export const deleteInstallment  = (id,iid)   => request(`/assets/${id}/installments/${iid}`, { method:'DELETE' });

// ── EXPENSES ─────────────────────────────────────────────────────
export const createExpense = withSecondYes(data => request('/expenses', { method:'POST', body:JSON.stringify(data) }));
export const deleteExpense = (id)      => request(`/expenses/${id}`,{ method:'DELETE' });

// ── STAFF ────────────────────────────────────────────────────────
export const createStaff   = (data)    => request('/staff',         { method:'POST',   body:JSON.stringify(data) });
export const updateStaff   = (id,data) => request(`/staff/${id}`,   { method:'PUT',    body:JSON.stringify(data) });
export const deleteStaff   = (id)      => request(`/staff/${id}`,   { method:'DELETE' });

// ── PAYROLL ──────────────────────────────────────────────────────
export const processPayroll = (data)   => request('/payroll/process', { method:'POST', body:JSON.stringify(data) });
export const previewPayroll = (month,date) => request(`/payroll/preview?month=${month}${date?`&date=${date}`:''}`);
export const movePayroll    = (id,month) => request(`/payroll/${id}`, { method:'PATCH', body:JSON.stringify({month}) });
export const undoPayroll    = (id)     => request(`/payroll/${id}`, { method:'DELETE' });
export const fetchPayrollLines = (id)  => request(`/payroll/${id}/lines`);
export const fetchPayrollHistory = () => request('/payroll/history');
export const fetchExpenses = ()        => request('/expenses');
export const fetchStaff = ()           => request('/staff');

// ── ADMIN ────────────────────────────────────────────────────────
export const recomputeProfits = ()     => request('/admin/recompute-profits', { method:'POST', body:'{}' });
export const fetchBackups     = ()     => request('/admin/backups');
export async function downloadBackup({ id, filename }) {
  await fetchBackups(); // renews an expired sign-in first
  const res = await fetch(`${BASE}/admin/backups/${id}/download`, { headers: { Authorization: `Bearer ${_accessToken}` } });
  if (!res.ok) throw new Error('The backup could not be downloaded');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const makeBackup       = ()     => request('/admin/backups', { method:'POST' });
export const fetchAudit       = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return request('/admin/audit' + (qs ? `?${qs}` : ''));
};
export const fetchOverview    = (params = {}) => {
  const qs = params instanceof URLSearchParams ? params.toString() : new URLSearchParams(params).toString();
  return request('/reports/overview' + (qs ? `?${qs}` : ''));
};
export const fetchClientStatement = (id) => request(`/clients/${id}/statement`);
export const fetchVendorStatement = (id) => request(`/vendors/${id}/statement`);
export const logReminder = (clientId, body) => request(`/clients/${clientId}/reminders`, { method:'POST', body: JSON.stringify({ body }) });
export const fetchInvoices = () => request('/invoices');
export const registerTripInvoice = (tripId, options = {}) => request(`/invoices/from-trip/${tripId}`, {
  method: 'POST',
  body: JSON.stringify({ confirmNotInIris: options.confirmNotInIris === true }),
});
export const resubmitFbrInvoice = (id, confirmNotInIris = false) => request(`/invoices/${id}/resubmit`, {
  method: 'POST',
  body: JSON.stringify({ confirmNotInIris }),
});
export const fetchFbrStatus = () => request('/fbr/status');
export const fetchFbrSeller = () => request('/fbr/seller');
export const saveFbrSeller = (data) => request('/fbr/seller', { method: 'PUT', body: JSON.stringify(data) });
export const fetchFbrServices = () => request('/fbr/services');
export const createFbrService = (data) => request('/fbr/services', { method: 'POST', body: JSON.stringify(data) });
export const updateFbrService = (id, data) => request(`/fbr/services/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteFbrService = (id) => request(`/fbr/services/${id}`, { method: 'DELETE' });
export const fetchFbrReference = (kind) => request(`/fbr/reference/${kind}`);
export const lookupFbrBuyer = (registrationNo) => request('/fbr/buyer-lookup', { method: 'POST', body: JSON.stringify({ registrationNo }) });
export const fetchTripDocuments = (tripId) => request(`/trips/${tripId}/documents`);
export const uploadTripDocument = (tripId, file) => request(`/trips/${tripId}/documents`, { method:'POST', body: JSON.stringify(file) });
export const fetchTripDocument = (docId) => request(`/trips/documents/${docId}`);

// ── USERS ────────────────────────────────────────────────────────
export const createUser    = (data)    => request('/users',         { method:'POST',   body:JSON.stringify(data) });
export const updateUser    = (id,data) => request(`/users/${id}`,   { method:'PUT',    body:JSON.stringify(data) });
export const deleteUser    = (id)      => request(`/users/${id}`,   { method:'DELETE' });

// ── RECYCLE BIN ──────────────────────────────────────────────────
export const fetchRecycleBin  = ()    => request('/trips/recycle');
export const restoreTrip      = (id)  => request(`/trips/recycle/${id}/restore`, { method:'POST' });
export const wipeDeletedTrip  = (id)  => request(`/trips/recycle/${id}`, { method:'DELETE' });

// ── STAFF ADVANCES (individual records) ─────────────────────────
export const fetchAdvances    = (staffId) => request(`/staff/advances?staffId=${staffId}`);
export const fetchAllAdvances = ()        => request('/staff/advances');
export const createAdvance    = (data)    => request('/staff/advances', { method:'POST', body:JSON.stringify(data) });
export const deleteAdvance    = (id)      => request(`/staff/advances/${id}`, { method:'DELETE' });

// ── CUSTOM OPTIONS (vtype / product / destination) ───────────────
export const fetchOptions     = (cat)  => request(`/staff/options?category=${cat}`);
export const createOption     = (data) => request('/staff/options', { method:'POST', body:JSON.stringify(data) });
export const deleteOption     = (id)   => request(`/staff/options/${id}`, { method:'DELETE' });

// ── ASK PGT (read-only) ──────────────────────────────────────
export const agentStatus = () => request('/agent/status');
export const askAgent = (message, history = [], options = {}) => request('/agent/chat', {
  method: 'POST',
  body: JSON.stringify({ message, history, ...options }),
});
export const quickReport = (body) => request('/agent/quick', { method: 'POST', body: JSON.stringify(body) });
export const fetchBriefingLatest = () => request('/agent/briefing/latest');
export const fetchBriefingHistory = () => request('/agent/briefing/history');
export const generateBriefing = () => request('/agent/briefing/generate', { method: 'POST', body: '{}' });
export const fetchAgentAlerts = () => request('/agent/alerts');
export const fetchAlertRules = () => request('/agent/alert-rules');
export const saveAlertRules = (rules) => request('/agent/alert-rules', { method: 'PUT', body: JSON.stringify({ rules }) });
export const fetchAgentKeys = () => request('/agent/api-keys');
export const createAgentKey = (name) => request('/agent/api-keys', { method: 'POST', body: JSON.stringify({ name }) });
export const revokeAgentKey = (id) => request(`/agent/api-keys/${id}/revoke`, { method: 'POST', body: '{}' });


// Funded administrative expenses and Accounts approval.
export const fetchAdminFunds = custodianId => request('/admin-funds'+(custodianId?'?'+new URLSearchParams({custodianId}):''));
export const createAdminFundEntry = data => request('/admin-funds/entries',{method:'POST',body:JSON.stringify(data)});
export const decideAdminFundEntry = (id,data) => request('/admin-funds/entries/'+encodeURIComponent(id)+'/decision',{method:'POST',body:JSON.stringify(data)});
export const reverseAdminFundExpense = (id,data) => request('/admin-funds/entries/'+encodeURIComponent(id)+'/reverse',{method:'POST',body:JSON.stringify(data)});

export const fetchAdminHistory = custodianId => request('/admin-funds/history'+(custodianId?'?'+new URLSearchParams({custodianId}):''));
export const requestAdminHistoryCorrection = data => request('/admin-funds/history/corrections',{method:'POST',body:JSON.stringify(data)});
export const decideAdminHistoryCorrection = (id,data) => request('/admin-funds/history/corrections/'+encodeURIComponent(id)+'/decision',{method:'POST',body:JSON.stringify(data)});

export const fetchVendorFunds = custodianId => request('/vendor-funds'+(custodianId?'?'+new URLSearchParams({custodianId}):''));
export const fetchTripVendorFunds = (tripId,custodianId) => request('/vendor-funds/trips/'+encodeURIComponent(tripId)+(custodianId?'?'+new URLSearchParams({custodianId}):''));
export const createVendorFundEntry = data => request('/vendor-funds/entries',{method:'POST',body:JSON.stringify(data)});
export const decideVendorFundEntry = (id,data) => request('/vendor-funds/entries/'+encodeURIComponent(id)+'/decision',{method:'POST',body:JSON.stringify(data)});
