import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceQrDataUrl } from '../lib/fbrQr.js';
import {
  buildFbrPayload,
  explainValidation,
  fetchFbrReference,
  isFbrConfigured,
  submissionDecision,
  submitToFbr,
  tripToFbrInput,
  validateFbrPayload,
  validationAccepted,
} from '../lib/fbr.js';
import { FBR_URLS, PROVINCES as serverProvinces } from '../lib/fbrCatalog.js';
import { PROVINCES as clientProvinces } from '../../frontend/src/lib/fbrCatalog.js';

const seller = {
  ntnCnic: '1234567',
  businessName: 'PGT International (Private) Limited',
  province: 'Punjab',
  address: 'PGT Building, Sahiwal',
  scenarioId: 'SN019',
  defaultSaleType: 'Services',
};
const client = {
  name: 'Beta Mills',
  ntnCnic: '7654321',
  buyerProvince: 'Sindh',
  address: 'Karachi',
  buyerRegistrationType: 'Registered',
};
const trip = {
  date: '2026-04-21',
  product: 'Cotton Bales',
  route: 'Sahiwal to Karachi',
  builty: 'B-10',
  cFreight: 100000,
  clientHalting: 5000,
  gstPct: '16',
  gstAmount: 16800,
  gstDeduction: 3360,
  isGSTInvoice: true,
};
const service = {
  hsCode: '9812.9000',
  uom: 'Numbers, pieces, units',
  saleType: 'Services',
  rate: '16%',
  sroScheduleNo: '',
  sroItemSerialNo: '',
};

function sandboxPayload(overrides = {}) {
  return buildFbrPayload({
    ...tripToFbrInput({ trip, client, seller, service, environment: 'sandbox' }),
    ...overrides,
  });
}

const validValidate = {
  dated: '2026-04-21 10:00:00',
  validationResponse: {
    statusCode: '00',
    status: 'Valid',
    error: '',
    invoiceStatuses: [{ itemSNo: '1', statusCode: '00', status: 'Valid', errorCode: '', error: '' }],
  },
};

const validPost = {
  invoiceNumber: '7000007DI1747119701593',
  dated: '2026-04-21 10:00:01',
  validationResponse: {
    statusCode: '00',
    status: 'Valid',
    error: '',
    invoiceStatuses: [{
      itemSNo: '1', statusCode: '00', status: 'Valid', invoiceNo: '7000007DI1747119701593-1', error: '',
    }],
  },
};

function scriptedFetch(steps) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const step = steps[calls.length - 1];
    if (!step) throw new Error(`unexpected call ${calls.length} ${url}`);
    if (step.throw) throw step.throw;
    return {
      ok: step.status ? step.status < 400 : true,
      status: step.status || 200,
      text: async () => (typeof step.body === 'string' ? step.body : JSON.stringify(step.body)),
    };
  };
  return { fetchImpl, calls };
}

const sandboxEnv = { FBR_ENV: 'sandbox', FBR_TOKEN: 'sandbox-token-not-real' };

test('QR encodes the FBR invoice number and does not require a network call', async () => {
  const url = await invoiceQrDataUrl('7000007DI1747119701593');
  assert.match(url, /^data:image\/png;base64,/);
  assert.equal(await invoiceQrDataUrl(''), null);
});

test('province names on the client screen match the API list', () => {
  assert.deepEqual(clientProvinces, serverProvinces);
});

test('services payload matches DI API v1.12 field names', () => {
  const payload = sandboxPayload();
  assert.equal(payload.invoiceType, 'Sale Invoice');
  assert.equal(payload.invoiceDate, '2026-04-21');
  assert.equal(payload.sellerNTNCNIC, '1234567');
  assert.equal(payload.sellerBusinessName, seller.businessName);
  assert.equal(payload.sellerProvince, 'Punjab');
  assert.equal(payload.sellerAddress, seller.address);
  assert.equal(payload.buyerNTNCNIC, '7654321');
  assert.equal(payload.buyerBusinessName, 'Beta Mills');
  assert.equal(payload.buyerProvince, 'Sindh');
  assert.equal(payload.buyerAddress, 'Karachi');
  assert.equal(payload.buyerRegistrationType, 'Registered');
  assert.equal(payload.invoiceRefNo, '');
  assert.equal(payload.scenarioId, 'SN019');
  const item = payload.items[0];
  assert.equal(item.hsCode, '9812.9000');
  assert.match(item.productDescription, /Cotton Bales/);
  assert.equal(item.rate, '16%');
  assert.equal(item.uoM, 'Numbers, pieces, units');
  assert.equal(item.quantity, 1);
  assert.equal(item.valueSalesExcludingST, 105000);
  assert.equal(item.salesTaxApplicable, 16800);
  assert.equal(item.salesTaxWithheldAtSource, 3360);
  assert.equal(item.furtherTax, 0);
  assert.equal(item.extraTax, 0);
  assert.equal(item.fedPayable, 0);
  assert.equal(item.discount, 0);
  assert.equal(item.sroScheduleNo, '');
  assert.equal(item.sroItemSerialNo, '');
  assert.equal(item.saleType, 'Services');
  assert.equal(item.totalValues, 105000 + 16800);
  assert.equal(item.fixedNotifiedValueOrRetailPrice, 0);
  assert.equal(validateFbrPayload(payload, 'sandbox').ok, true);
});

test('production payload omits scenarioId and sandbox keeps it', () => {
  const production = buildFbrPayload(tripToFbrInput({
    trip, client, seller, service, environment: 'production',
  }));
  assert.equal('scenarioId' in production, false);
  assert.equal(validateFbrPayload(production, 'production').ok, true);
  const sandbox = sandboxPayload();
  assert.equal(sandbox.scenarioId, 'SN019');
});

test('local validation blocks a freight invoice that is not ready and does not call FBR', async () => {
  const payload = sandboxPayload();
  payload.items[0].hsCode = '';
  payload.sellerNTNCNIC = 'B223032';
  const check = validateFbrPayload(payload, 'sandbox');
  assert.equal(check.ok, false);
  assert.match(check.errors.join(' '), /HS code/);
  assert.match(check.errors.join(' '), /Seller NTN/);
  let called = false;
  const result = await submitToFbr(payload, {
    env: sandboxEnv,
    fetchImpl: async () => { called = true; throw new Error('should not be called'); },
  });
  assert.equal(called, false);
  assert.equal(result.status, 'failed');
  assert.equal(result.fbrInvoiceNo, null);
  assert.match(result.error, /HS code/);
});

test('unregistered buyer may omit NTN and an unregistered further-tax default stays zero', () => {
  const payload = buildFbrPayload(tripToFbrInput({
    trip,
    client: { ...client, buyerRegistrationType: 'Unregistered', ntnCnic: '' },
    seller,
    service,
    environment: 'sandbox',
  }));
  assert.equal(payload.buyerNTNCNIC, '');
  assert.equal(payload.buyerRegistrationType, 'Unregistered');
  assert.equal(payload.items[0].furtherTax, 0);
  assert.equal(validateFbrPayload(payload, 'sandbox').ok, true);
});

test('submission stays off and makes no network call until env is configured', async () => {
  assert.equal(isFbrConfigured({}), false);
  assert.equal(isFbrConfigured({ FBR_TOKEN: 'tok' }), false);
  assert.equal(isFbrConfigured({ FBR_ENV: 'sandbox' }), false);
  assert.equal(isFbrConfigured(sandboxEnv), true);
  let called = false;
  const result = await submitToFbr(sandboxPayload(), {
    env: {},
    fetchImpl: async () => { called = true; throw new Error('no'); },
  });
  assert.equal(called, false);
  assert.equal(result.status, 'draft');
  assert.equal(result.fbrInvoiceNo, null);
  assert.match(result.error, /off/i);
});

test('validate-then-post stores the FBR invoice number only when both calls are valid', async () => {
  const { fetchImpl, calls } = scriptedFetch([
    { body: validValidate },
    { body: validPost },
  ]);
  const result = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, FBR_URLS.sandbox.validate);
  assert.equal(calls[1].url, FBR_URLS.sandbox.post);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sandbox-token-not-real');
  assert.equal(JSON.parse(calls[0].options.body).scenarioId, 'SN019');
  assert.equal(result.status, 'registered');
  assert.equal(result.fbrInvoiceNo, '7000007DI1747119701593');
  assert.equal(result.qrPayload, '7000007DI1747119701593');
  assert.equal(result.fbrDated, '2026-04-21 10:00:01');
  assert.equal(result.raw.post.invoiceNumber, '7000007DI1747119701593');
  assert.equal(JSON.stringify(result).includes('sandbox-token-not-real'), false);
});

test('production uses the production URLs and not the sandbox suffix', async () => {
  const { fetchImpl, calls } = scriptedFetch([
    { body: validValidate },
    { body: validPost },
  ]);
  const payload = buildFbrPayload(tripToFbrInput({
    trip, client, seller, service, environment: 'production',
  }));
  const result = await submitToFbr(payload, {
    env: { FBR_ENV: 'production', FBR_TOKEN: 'prod-token' },
    fetchImpl,
  });
  assert.equal(result.status, 'registered');
  assert.equal(calls[0].url, FBR_URLS.production.validate);
  assert.equal(calls[1].url, FBR_URLS.production.post);
  assert.equal(calls[0].url.endsWith('_sb'), false);
});

test('a validation error is shown and the invoice is not posted', async () => {
  const invalid = {
    dated: '2026-04-21 10:00:00',
    validationResponse: {
      statusCode: '01',
      status: 'Invalid',
      errorCode: '0052',
      error: 'Provide proper HS Code with invoice no. null',
      invoiceStatuses: null,
    },
  };
  const { fetchImpl, calls } = scriptedFetch([{ body: invalid }]);
  const result = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(result.status, 'failed');
  assert.equal(result.fbrInvoiceNo, null);
  assert.match(result.error, /0052/);
  assert.match(result.error, /HS code is not valid/);
  assert.equal(validationAccepted(invalid), false);
});

test('item-level invalid response does not post even when the header code is 00', async () => {
  const invalid = {
    dated: '2026-04-21 10:00:00',
    validationResponse: {
      statusCode: '00',
      status: 'invalid',
      error: '',
      invoiceStatuses: [{ itemSNo: '1', statusCode: '01', status: 'Invalid', errorCode: '0046', error: 'Provide rate.' }],
    },
  };
  const { fetchImpl, calls } = scriptedFetch([{ body: invalid }]);
  const result = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(result.status, 'failed');
  assert.match(explainValidation(invalid), /0046/);
  assert.match(result.error, /Provide rate/);
});

test('a network failure before post queues a retry and does not invent an invoice number', async () => {
  const { fetchImpl, calls } = scriptedFetch([
    { throw: Object.assign(new Error('connect ECONNREFUSED'), { name: 'TypeError' }) },
  ]);
  const first = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(first.status, 'queued');
  assert.equal(first.retryable, true);
  assert.equal(first.fbrInvoiceNo, null);
  assert.match(first.error, /queued/);

  const again = scriptedFetch([
    { body: validValidate },
    { body: validPost },
  ]);
  const second = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl: again.fetchImpl });
  assert.equal(second.status, 'registered');
  assert.equal(second.fbrInvoiceNo, '7000007DI1747119701593');
  assert.equal(again.calls.length, 2);
});

test('a lost post is uncertain so it is not retried blindly', async () => {
  const { fetchImpl, calls } = scriptedFetch([
    { body: validValidate },
    { throw: Object.assign(new Error('socket hang up'), { name: 'TypeError' }) },
  ]);
  const result = await submitToFbr(sandboxPayload(), { env: sandboxEnv, fetchImpl });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, FBR_URLS.sandbox.post);
  assert.equal(result.status, 'uncertain');
  assert.equal(result.retryable, false);
  assert.equal(result.fbrInvoiceNo, null);
  assert.match(result.error, /IRIS/);
});

test('idempotency refuses a second submission once an FBR number exists', () => {
  assert.deepEqual(submissionDecision(null), { action: 'create' });
  assert.equal(submissionDecision({ status: 'draft', fbrInvoiceNo: null }).action, 'claim');
  assert.equal(submissionDecision({ status: 'failed', fbrInvoiceNo: null }).action, 'claim');
  assert.equal(submissionDecision({ status: 'queued', fbrInvoiceNo: null }).action, 'claim');
  assert.equal(submissionDecision({
    status: 'registered',
    fbrInvoiceNo: '7000007DI1747119701593',
  }).action, 'already-registered');
  assert.equal(submissionDecision({
    status: 'submitting',
    fbrInvoiceNo: null,
    lastAttemptAt: new Date().toISOString(),
  }).action, 'in-progress');
  assert.equal(submissionDecision({ status: 'uncertain', fbrInvoiceNo: null }).action, 'needs-confirmation');
  assert.equal(submissionDecision({ status: 'uncertain', fbrInvoiceNo: null }, { forceUncertain: true }).action, 'claim');
});

test('reference lookup sends the bearer token and never a hard-coded one', async () => {
  const { fetchImpl, calls } = scriptedFetch([
    { body: [{ stateProvinceCode: 7, stateProvinceDesc: 'PUNJAB' }] },
  ]);
  const result = await fetchFbrReference('provinces', { env: sandboxEnv, fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(calls[0].url, 'https://gw.fbr.gov.pk/pdi/v1/provinces');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sandbox-token-not-real');

  const lookup = scriptedFetch([
    { body: { statuscode: '00', REGISTRATION_NO: '7654321', REGISTRATION_TYPE: 'Registered' } },
  ]);
  const reg = await fetchFbrReference('regType', {
    env: sandboxEnv,
    fetchImpl: lookup.fetchImpl,
    body: { Registration_No: '7654321' },
  });
  assert.equal(reg.data.REGISTRATION_TYPE, 'Registered');
  assert.equal(lookup.calls[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(lookup.calls[0].options.body), { Registration_No: '7654321' });

  let called = false;
  const off = await fetchFbrReference('provinces', {
    env: {},
    fetchImpl: async () => { called = true; throw new Error('no'); },
  });
  assert.equal(called, false);
  assert.equal(off.ok, false);
});
