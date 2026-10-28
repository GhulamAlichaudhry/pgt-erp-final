/**
 * FBR Digital Invoicing adapter, PRAL DI API v1.12.
 * No security token is read from source. Submission stays off until
 * FBR_ENV is sandbox or production AND FBR_TOKEN is set.
 * Callers pass fetchImpl in tests so this module never reaches FBR from a test.
 */

import {
  DEFAULT_SALE_TYPE,
  DEFAULT_SCENARIO_ID,
  DEFAULT_UOM,
  FBR_URLS,
  REFERENCE_URLS,
  SALES_ERROR_HINTS,
} from './fbrCatalog.js';

const REGISTERED = 'Registered';
const UNREGISTERED = 'Unregistered';

export function fbrEnvironment(env = process.env) {
  const mode = String(env.FBR_ENV || '').trim().toLowerCase();
  if (mode === 'sandbox' || mode === 'production') return mode;
  return null;
}

export function isFbrConfigured(env = process.env) {
  return Boolean(fbrEnvironment(env) && String(env.FBR_TOKEN || '').trim());
}

export function fbrEndpoints(env = process.env) {
  const mode = fbrEnvironment(env);
  if (!mode) return null;
  return { environment: mode, ...FBR_URLS[mode] };
}

export function publicFbrStatus(env = process.env) {
  const environment = fbrEnvironment(env);
  const tokenConfigured = Boolean(String(env.FBR_TOKEN || '').trim());
  const endpoints = environment ? FBR_URLS[environment] : null;
  return {
    enabled: Boolean(environment && tokenConfigured),
    environment,
    tokenConfigured,
    endpoints,
    specVersion: '1.12',
  };
}

export function normalizeRegNo(value) {
  return String(value || '').replace(/[\s-]/g, '').trim();
}

export function isValidRegNo(value) {
  return /^\d{7}$/.test(value) || /^\d{9}$/.test(value) || /^\d{13}$/.test(value);
}

export function normalizeHsCode(value) {
  const raw = String(value || '').trim();
  if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}.${raw.slice(4)}`;
  return raw;
}

export function normalizeDate(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(text);
  if (!text || Number.isNaN(parsed.getTime())) return text;
  return parsed.toISOString().slice(0, 10);
}

function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function normalizeRate(gstPct, serviceRate) {
  const fromTrip = String(gstPct ?? '').trim();
  if (fromTrip) {
    if (fromTrip.includes('%') || /[a-z]/i.test(fromTrip)) return fromTrip;
    return `${fromTrip}%`;
  }
  const fromService = String(serviceRate || '').trim();
  return fromService || '';
}

function normalizeItem(item) {
  const exclusive = money(item.valueSalesExcludingST ?? item.exclusive);
  const salesTax = money(item.salesTaxApplicable ?? item.gst);
  const further = money(item.furtherTax ?? 0);
  const extra = money(item.extraTax ?? 0);
  const fed = money(item.fedPayable ?? 0);
  const discount = money(item.discount ?? 0);
  const total = item.totalValues == null
    ? money(exclusive + salesTax + further + extra + fed - discount)
    : money(item.totalValues);
  return {
    hsCode: normalizeHsCode(item.hsCode),
    productDescription: String(item.productDescription || item.description || '').trim(),
    rate: String(item.rate || '').trim(),
    uoM: String(item.uoM || item.uom || '').trim(),
    quantity: item.quantity == null ? 1 : money(item.quantity),
    totalValues: total,
    valueSalesExcludingST: exclusive,
    fixedNotifiedValueOrRetailPrice: money(item.fixedNotifiedValueOrRetailPrice ?? 0),
    salesTaxApplicable: salesTax,
    salesTaxWithheldAtSource: money(item.salesTaxWithheldAtSource ?? item.withheld ?? 0),
    extraTax: extra,
    furtherTax: further,
    sroScheduleNo: String(item.sroScheduleNo ?? ''),
    fedPayable: fed,
    discount,
    saleType: String(item.saleType || '').trim(),
    sroItemSerialNo: String(item.sroItemSerialNo ?? ''),
  };
}

/**
 * Build the v1.12 request body. scenarioId is included only for sandbox.
 * invoiceRefNo is blank unless this is a debit note.
 */
export function buildFbrPayload(input = {}) {
  const environment = input.environment || null;
  const invoiceType = input.invoiceType || 'Sale Invoice';
  const payload = {
    invoiceType,
    invoiceDate: normalizeDate(input.invoiceDate),
    sellerNTNCNIC: normalizeRegNo(input.sellerNTNCNIC),
    sellerBusinessName: String(input.sellerBusinessName || '').trim(),
    sellerProvince: String(input.sellerProvince || '').trim(),
    sellerAddress: String(input.sellerAddress || '').trim(),
    buyerNTNCNIC: normalizeRegNo(input.buyerNTNCNIC),
    buyerBusinessName: String(input.buyerBusinessName || '').trim(),
    buyerProvince: String(input.buyerProvince || '').trim(),
    buyerAddress: String(input.buyerAddress || '').trim(),
    buyerRegistrationType: String(input.buyerRegistrationType || '').trim(),
    invoiceRefNo: invoiceType === 'Debit Note' ? String(input.invoiceRefNo || '').trim() : '',
    items: (input.items || []).map(normalizeItem),
  };
  if (environment === 'sandbox') {
    payload.scenarioId = String(input.scenarioId || DEFAULT_SCENARIO_ID).trim();
  }
  return payload;
}

export function tripToFbrInput({ trip, client, seller, service, environment }) {
  const exclusive = (Number(trip?.cFreight) || 0) + (Number(trip?.clientHalting) || 0);
  const salesTax = Number(trip?.gstAmount) || 0;
  const withheld = Number(trip?.gstDeduction) || 0;
  const description = [
    trip?.product || 'Freight',
    trip?.route || '',
    trip?.builty ? `Builty ${trip.builty}` : '',
  ].filter(Boolean).join(' · ');
  return {
    environment,
    invoiceType: 'Sale Invoice',
    invoiceDate: trip?.date || '',
    sellerNTNCNIC: seller?.ntnCnic || '',
    sellerBusinessName: seller?.businessName || '',
    sellerProvince: seller?.province || '',
    sellerAddress: seller?.address || '',
    buyerNTNCNIC: client?.ntnCnic || '',
    buyerBusinessName: client?.name || '',
    buyerProvince: client?.buyerProvince || '',
    buyerAddress: client?.address || '',
    buyerRegistrationType: client?.buyerRegistrationType || '',
    scenarioId: seller?.scenarioId || DEFAULT_SCENARIO_ID,
    items: [{
      hsCode: service?.hsCode || '',
      productDescription: description,
      rate: normalizeRate(trip?.gstPct, service?.rate),
      uoM: service?.uom || DEFAULT_UOM,
      quantity: 1,
      valueSalesExcludingST: exclusive,
      salesTaxApplicable: salesTax,
      salesTaxWithheldAtSource: withheld,
      extraTax: 0,
      furtherTax: 0,
      fedPayable: 0,
      discount: 0,
      fixedNotifiedValueOrRetailPrice: 0,
      saleType: service?.saleType || seller?.defaultSaleType || DEFAULT_SALE_TYPE,
      sroScheduleNo: service?.sroScheduleNo || '',
      sroItemSerialNo: service?.sroItemSerialNo || '',
    }],
  };
}

export function validateFbrPayload(payload, environment) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { ok: false, errors: ['Invoice payload is empty.'] };
  }
  if (payload.invoiceType !== 'Sale Invoice' && payload.invoiceType !== 'Debit Note') {
    errors.push('Invoice type must be "Sale Invoice" or "Debit Note" (v1.12 sample uses "Sale Invoice").');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.invoiceDate || '')) {
    errors.push('Invoice date must be YYYY-MM-DD.');
  }
  if (!isValidRegNo(payload.sellerNTNCNIC || '')) {
    errors.push(`Seller NTN/CNIC must be 7 or 9 digits (NTN) or 13 digits (CNIC). "${payload.sellerNTNCNIC || ''}" cannot be sent. The letterhead value is not used.`);
  }
  if (!payload.sellerBusinessName) errors.push('Seller business name is required. Set it in FBR settings.');
  if (!payload.sellerProvince) errors.push('Seller province is required. Set it in FBR settings.');
  if (!payload.sellerAddress) errors.push('Seller address is required. Set it in FBR settings.');
  if (payload.buyerRegistrationType !== REGISTERED && payload.buyerRegistrationType !== UNREGISTERED) {
    errors.push('Buyer registration type must be Registered or Unregistered. Set it on the client.');
  }
  if (payload.buyerRegistrationType === REGISTERED && !isValidRegNo(payload.buyerNTNCNIC || '')) {
    errors.push('A registered buyer needs a 7, 9, or 13 digit NTN/CNIC on the client.');
  }
  if (payload.buyerRegistrationType === UNREGISTERED && payload.buyerNTNCNIC && !isValidRegNo(payload.buyerNTNCNIC)) {
    errors.push('Buyer NTN/CNIC, when provided for an unregistered buyer, must be 7, 9, or 13 digits.');
  }
  if (!payload.buyerBusinessName) errors.push('Buyer business name is required.');
  if (!payload.buyerProvince) errors.push('Buyer province is required. Set the FBR province on the client. A city such as Karachi is not a province.');
  if (!payload.buyerAddress) errors.push('Buyer address is required. Set it on the client.');
  if (payload.invoiceType === 'Debit Note' && !payload.invoiceRefNo) {
    errors.push('A debit note needs invoiceRefNo, the original FBR invoice number.');
  }
  if (environment === 'sandbox') {
    if (!/^SN\d{3}$/.test(payload.scenarioId || '')) {
      errors.push('Sandbox requires a scenario id such as SN019 (services).');
    }
  } else if (payload.scenarioId) {
    errors.push('Production requests must not include scenarioId.');
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    errors.push('At least one line item is required.');
  }
  (payload.items || []).forEach((item, index) => {
    const at = `Item ${index + 1}`;
    if (!/^\d{4}\.\d{4}$/.test(item.hsCode || '')) {
      errors.push(`${at}: HS code must look like 9812.0000. Map the service before submitting. Do not use the sample code 0101.2100 for freight.`);
    }
    if (!item.productDescription) errors.push(`${at}: product description is required.`);
    if (!item.rate) errors.push(`${at}: rate is required, for example 16%.`);
    if (!item.uoM) errors.push(`${at}: unit of measure is required.`);
    if (!(Number(item.quantity) > 0)) errors.push(`${at}: quantity must be greater than zero.`);
    if (!item.saleType) errors.push(`${at}: sale type is required. Freight defaults to Services once a service mapping exists.`);
  });
  return { ok: errors.length === 0, errors };
}

function hint(code, message) {
  const text = String(message || '').trim();
  const key = String(code || '').trim();
  const extra = SALES_ERROR_HINTS[key];
  if (key && extra && text) return `${key}: ${text} ${extra}`;
  if (key && extra) return `${key}: ${extra}`;
  if (key && text) return `${key}: ${text}`;
  return text;
}

export function explainValidation(body) {
  const vr = body?.validationResponse;
  if (!vr) {
    return body?.error || body?.message || 'FBR returned no validationResponse.';
  }
  const parts = [];
  if (vr.error || vr.errorCode) parts.push(hint(vr.errorCode, vr.error));
  const items = Array.isArray(vr.invoiceStatuses) ? vr.invoiceStatuses : [];
  for (const item of items) {
    const badStatus = String(item.statusCode) === '01' || String(item.status || '').toLowerCase() === 'invalid';
    if (badStatus || item.error || item.errorCode) {
      const line = hint(item.errorCode, item.error);
      if (line) parts.push(`Item ${item.itemSNo || '?'}: ${line}`);
    }
  }
  return parts.filter(Boolean).join(' ') || 'FBR rejected the invoice.';
}

export function validationAccepted(body) {
  const vr = body?.validationResponse;
  if (!vr) return false;
  if (String(vr.statusCode) !== '00') return false;
  if (String(vr.status || '').toLowerCase() !== 'valid') return false;
  const items = vr.invoiceStatuses;
  if (Array.isArray(items)) {
    for (const item of items) {
      if (String(item.statusCode) !== '00') return false;
      if (String(item.status || '').toLowerCase() !== 'valid') return false;
    }
  }
  return true;
}

function retryableStatus(status) {
  return status === 408 || status === 429 || status >= 500;
}

async function readBody(res) {
  const text = await res.text();
  if (!text) return { json: null, text: '' };
  try {
    return { json: JSON.parse(text), text };
  } catch {
    return { json: null, text };
  }
}

async function callFbr(url, payload, { fetchImpl, token, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const parsed = await readBody(res);
    return { status: res.status, ok: res.ok, ...parsed };
  } finally {
    clearTimeout(timer);
  }
}

function networkMessage(error) {
  if (error?.name === 'AbortError') return 'FBR did not respond before the timeout.';
  return error?.message || 'Network error calling FBR.';
}

/**
 * Validate, and only then post. A lost post is "uncertain" and is not queued,
 * because FBR may already have issued a number. A failure before post is queued.
 */
export async function submitToFbr(payload, { fetchImpl = fetch, env = process.env, timeoutMs } = {}) {
  const blank = {
    fbrInvoiceNo: null,
    qrPayload: null,
    fbrDated: null,
    raw: null,
    retryable: false,
  };
  if (!isFbrConfigured(env)) {
    return {
      ...blank,
      status: 'draft',
      error: 'FBR submission is off. Set FBR_ENV to sandbox or production and set FBR_TOKEN. Nothing was sent.',
    };
  }
  const environment = fbrEnvironment(env);
  const local = validateFbrPayload(payload, environment);
  if (!local.ok) {
    return { ...blank, status: 'failed', error: local.errors.join(' ') };
  }
  const urls = fbrEndpoints(env);
  const token = String(env.FBR_TOKEN).trim();
  const limit = Number(timeoutMs || env.FBR_TIMEOUT_MS || 20000);
  let validateCall;
  try {
    validateCall = await callFbr(urls.validate, payload, { fetchImpl, token, timeoutMs: limit });
  } catch (error) {
    return {
      ...blank,
      status: 'queued',
      retryable: true,
      error: `FBR validate could not be reached. The invoice was not posted and is queued. ${networkMessage(error)}`,
    };
  }
  if (!validateCall.json) {
    return {
      ...blank,
      status: 'queued',
      retryable: true,
      raw: { validate: { status: validateCall.status, body: validateCall.text?.slice(0, 2000) || null } },
      error: `FBR validate returned a non-JSON response (HTTP ${validateCall.status}). Nothing was posted. The invoice is queued.`,
    };
  }
  if (!validateCall.ok || retryableStatus(validateCall.status)) {
    const retryable = retryableStatus(validateCall.status);
    return {
      ...blank,
      status: retryable ? 'queued' : 'failed',
      retryable,
      raw: { validate: validateCall.json },
      error: retryable
        ? `FBR validate returned HTTP ${validateCall.status}. Nothing was posted. The invoice is queued.`
        : `FBR validate returned HTTP ${validateCall.status}. ${explainValidation(validateCall.json)}`,
    };
  }
  if (!validationAccepted(validateCall.json)) {
    return {
      ...blank,
      status: 'failed',
      raw: { validate: validateCall.json },
      error: explainValidation(validateCall.json),
    };
  }

  let postCall;
  try {
    postCall = await callFbr(urls.post, payload, { fetchImpl, token, timeoutMs: limit });
  } catch (error) {
    return {
      ...blank,
      status: 'uncertain',
      raw: { validate: validateCall.json },
      error: `FBR may have accepted the post, but no response came back. Check IRIS before resubmitting or this invoice could be posted twice. ${networkMessage(error)}`,
    };
  }
  const raw = { validate: validateCall.json, post: postCall.json || postCall.text?.slice(0, 2000) || null };
  if (!postCall.json) {
    return {
      ...blank,
      status: 'uncertain',
      raw,
      error: `FBR post returned a non-JSON response (HTTP ${postCall.status}). Check IRIS before resubmitting.`,
    };
  }
  if (!postCall.ok || retryableStatus(postCall.status)) {
    return {
      ...blank,
      status: 'uncertain',
      raw,
      error: `FBR post returned HTTP ${postCall.status} after validation succeeded. Check IRIS before resubmitting. ${explainValidation(postCall.json)}`,
    };
  }
  const invoiceNumber = postCall.json.invoiceNumber || postCall.json.InvoiceNumber || null;
  if (!validationAccepted(postCall.json) || !invoiceNumber) {
    return {
      ...blank,
      status: 'failed',
      raw,
      fbrDated: postCall.json.dated || null,
      error: invoiceNumber
        ? `FBR returned ${invoiceNumber} but validation was not Valid, so it was not stored as the invoice number. ${explainValidation(postCall.json)}`
        : explainValidation(postCall.json),
    };
  }
  return {
    status: 'registered',
    fbrInvoiceNo: String(invoiceNumber),
    qrPayload: String(invoiceNumber),
    fbrDated: postCall.json.dated || null,
    error: null,
    retryable: false,
    raw,
  };
}

const JSON_BODY_REFERENCES = new Set(['statl', 'regType']);

export async function fetchFbrReference(kind, { fetchImpl = fetch, env = process.env, body, timeoutMs = 20000 } = {}) {
  if (!isFbrConfigured(env)) {
    return { ok: false, status: 0, error: 'FBR is not configured.', data: null };
  }
  const url = REFERENCE_URLS[kind];
  if (!url) return { ok: false, status: 0, error: `Unknown FBR reference "${kind}".`, data: null };
  const token = String(env.FBR_TOKEN).trim();
  const withBody = JSON_BODY_REFERENCES.has(kind);
  // v1.12 labels STATL and Get_Reg_Type as GET but the sample is a JSON body.
  // The body is sent with POST because proxies drop a GET body. Confirm in sandbox if a 405 comes back.
  const res = await fetchImpl(url, {
    method: withBody ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(withBody ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(withBody ? { body: JSON.stringify(body || {}) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 2000) }; }
  if (!res.ok) {
    return { ok: false, status: res.status, error: `FBR reference ${kind} returned HTTP ${res.status}.`, data };
  }
  return { ok: true, status: res.status, error: null, data };
}

/** Pure guard used before a row is claimed for submission. */
export function submissionDecision(existing, { forceUncertain = false, now = Date.now(), stuckMs = 3 * 60 * 1000 } = {}) {
  if (!existing) return { action: 'create' };
  if (existing.fbrInvoiceNo) return { action: 'already-registered' };
  if (existing.status === 'uncertain' && !forceUncertain) return { action: 'needs-confirmation' };
  if (existing.status === 'submitting') {
    const at = existing.lastAttemptAt ? new Date(existing.lastAttemptAt).getTime() : 0;
    if (now - at < stuckMs) return { action: 'in-progress' };
  }
  return { action: 'claim' };
}
