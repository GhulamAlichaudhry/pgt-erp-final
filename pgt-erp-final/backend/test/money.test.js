import test from 'node:test';
import assert from 'node:assert/strict';
import * as backBal from '../lib/balances.js';
import * as frontBal from '../../frontend/src/lib/balances.js';
import { computeGstInvoice as gstBack } from '../lib/tax.js';
import { computeGstInvoice as gstFront } from '../../frontend/src/lib/tax.js';
import { buildClientLedger } from '../../frontend/src/lib/statement.js';
import { findTripAnomalies } from '../lib/insights.js';
import { buildFbrPayload, submitToFbr } from '../lib/fbr.js';
import { pageParams } from '../lib/page.js';

test('frontend and backend profit and balances match', () => {
  const input = { cFr: 100000, wsc: 2000, ch: 1500, vFr: 80000, mu: 3000, vh: 500, vwsc: 1000 };
  assert.equal(backBal.computeTripProfit(input), frontBal.computeTripProfit(input));
  assert.equal(backBal.computeTripProfit(input), 25000);

  const client = { id: 1, name: 'Alpha', ob: 5000 };
  const trips = [
    { client: 'Alpha', status: 'Delivered', cFreight: 10000, clientHalting: 0, weightStationCharges: 0, isGSTInvoice: false },
    { client: 'Alpha', status: 'Booked', cFreight: 99999, clientHalting: 0, weightStationCharges: 0 },
  ];
  const payments = [{ clientId: 1, amount: 4000 }];
  assert.equal(backBal.computeClientBalance(client, trips, payments), frontBal.computeClientBalance(client, trips, payments));
  assert.equal(backBal.computeClientBalance(client, trips, payments), 11000);

  const vendor = { id: 2, name: 'Broker', ob: 0 };
  const vTrips = [{
    broker: 'Broker', status: 'Invoiced', vFreight: 8000, vendorHalting: 200,
    vendorWeightStation: 100, munshiyana: 500,
  }];
  const vPay = [{ vendorId: 2, amount: 1000 }];
  assert.equal(backBal.computeVendorBalance(vendor, vTrips, vPay), frontBal.computeVendorBalance(vendor, vTrips, vPay));
  assert.equal(backBal.tripVendorOwed(vTrips[0]), 7800);
});

test('GST net receivable matches on both sides', () => {
  const args = { cFreight: 100000, clientHalting: 5000, gstPct: 16, gstDeduct20: true, isGSTInvoice: true };
  const a = gstBack(args);
  const b = gstFront(args);
  assert.deepEqual(a, b);
  assert.equal(a.gstAmount, 16800);
  assert.equal(a.totalInvoice, 121800);
  assert.equal(a.incomeTax, Math.round(121800 * 0.06));
  assert.equal(a.gstDeduction, 3360);
  assert.equal(a.invoiceTotal, 121800 - a.incomeTax - 3360);
  assert.deepEqual(gstBack({ cFreight: 0, isGSTInvoice: true }), { gstAmount: 0, gstDeduction: 0, incomeTax: 0, invoiceTotal: 0, totalInvoice: 0 });
});

test('client statement debits billed trips and credits payments', () => {
  const entries = buildClientLedger(
    { id: 3, name: 'Beta', ob: 1000 },
    [{ id: 9, client: 'Beta', status: 'Paid', date: '2026-01-02', cFreight: 5000, clientHalting: 0, weightStationCharges: 0, vehicle: 'LES-1', product: 'Yarn', route: 'KHI', builty: 'B1' }],
    [{ id: 4, clientId: 3, date: '2026-01-03', amount: 2000, method: 'Cash', ref: '' }],
  );
  assert.equal(entries[0].vno, 'OB');
  assert.equal(entries.at(-1).balance, 4000);
});

test('duplicate trip on the same day is a blocker', () => {
  const result = findTripAnomalies(
    { date: '2026-02-01', clientName: 'Beta', vehicleReg: 'LES-1', cFreight: 10000, vFreight: 12000, profit: -2000 },
    [{ id: 1, date: '2026-02-01', client: { name: 'Beta' }, vehicle: { reg: 'LES-1' }, cFreight: 10000 }],
  );
  assert.equal(result.blockers.length, 1);
  assert.ok(result.warnings.some(w => w.includes('exceeds')));
});

test('FBR payload stays a local draft until validate and post both succeed', async () => {
  const payload = buildFbrPayload({
    environment: 'sandbox',
    invoiceDate: '2026-02-01',
    sellerNTNCNIC: '1234567',
    sellerBusinessName: 'PGT International (Private) Limited',
    sellerProvince: 'Punjab',
    sellerAddress: 'Sahiwal',
    buyerNTNCNIC: '7654321',
    buyerBusinessName: 'Beta',
    buyerProvince: 'Sindh',
    buyerAddress: 'Karachi',
    buyerRegistrationType: 'Registered',
    scenarioId: 'SN019',
    items: [{
      description: 'Yarn KHI',
      hsCode: '9812.9000',
      rate: '16%',
      uoM: 'Numbers, pieces, units',
      exclusive: 100000,
      gst: 16000,
      saleType: 'Services',
    }],
  });
  assert.equal(payload.sellerNTNCNIC, '1234567');
  assert.equal(payload.items[0].salesTaxApplicable, 16000);
  assert.equal(payload.scenarioId, 'SN019');

  const draft = await submitToFbr(payload, { env: {} });
  assert.equal(draft.status, 'draft');
  assert.equal(draft.fbrInvoiceNo, null);

  const valid = {
    validationResponse: {
      statusCode: '00', status: 'Valid', error: '',
      invoiceStatuses: [{ itemSNo: '1', statusCode: '00', status: 'Valid', error: '' }],
    },
  };
  const registered = await submitToFbr(payload, {
    env: { FBR_ENV: 'sandbox', FBR_TOKEN: 'tok' },
    fetchImpl: async (url) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(String(url).includes('postinvoice')
        ? { ...valid, invoiceNumber: '7000007DI1747119701593', dated: '2026-02-01 12:00:00' }
        : valid),
    }),
  });
  assert.equal(registered.status, 'registered');
  assert.equal(registered.fbrInvoiceNo, '7000007DI1747119701593');

  const failed = await submitToFbr(payload, {
    env: { FBR_ENV: 'sandbox', FBR_TOKEN: 'tok' },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        validationResponse: { statusCode: '01', status: 'Invalid', errorCode: '0046', error: 'Provide rate.', invoiceStatuses: null },
      }),
    }),
  });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.fbrInvoiceNo, null);
});

test('page params default to the full list', () => {
  assert.equal(pageParams({}).all, true);
  assert.deepEqual(pageParams({ limit: '40', offset: '80' }), { all: false, limit: 40, offset: 80 });
  assert.equal(pageParams({ limit: '9999' }).limit, 200);
});
