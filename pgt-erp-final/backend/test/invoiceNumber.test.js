import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceSuffix, formatLocalNumber, nextAllocated } from '../lib/invoiceNumber.js';

test('invoice numbers continue past the highest existing suffix', () => {
  assert.equal(invoiceSuffix('PGT-20260115-0007'), 7);
  assert.equal(invoiceSuffix('PGT-20260115-12'), 12);
  assert.equal(invoiceSuffix('draft'), 0);
  assert.equal(nextAllocated(0, 7), 8);
  assert.equal(nextAllocated(40, 7), 41);
  assert.equal(nextAllocated(3, 50), 51);
  const day = new Date('2026-03-04T00:00:00.000Z');
  assert.equal(formatLocalNumber(8, day), 'PGT-20260304-0008');
  assert.equal(formatLocalNumber(10000, day), 'PGT-20260304-10000');
});
