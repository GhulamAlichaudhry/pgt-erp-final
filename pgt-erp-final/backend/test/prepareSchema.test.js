import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { TAX_INVOICE_UNIQUE_SQL } from '../prisma/prepare.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('pre-push SQL only adds the idempotency unique index and never asks to accept data loss', () => {
  const text = TAX_INVOICE_UNIQUE_SQL.join('\n');
  assert.match(text, /ADD COLUMN IF NOT EXISTS "idempotencyKey"/);
  assert.match(text, /CREATE UNIQUE INDEX IF NOT EXISTS "tax_invoices_idempotencyKey_key"/);
  assert.equal(/DELETE|UPDATE|DROP|TRUNCATE|accept-data-loss/i.test(text), false);
});

test('Railway start runs the prepare step and does not pass accept-data-loss', () => {
  const railway = JSON.parse(readFileSync(join(root, 'railway.json'), 'utf8'));
  const start = railway.deploy.startCommand;
  assert.match(start, /node prisma\/prepare\.js/);
  assert.match(start, /npx prisma db push/);
  assert.equal(start.includes('accept-data-loss'), false);
  assert.ok(start.indexOf('prepare.js') < start.indexOf('prisma db push'));
});
