import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TENANT_ID, SYSTEM_TENANT_ID,
  getTenantId, runWithTenant, runAsSystem, scopeArgs,
} from '../lib/tenant.js';

test('request context is scoped to one tenant', () => {
  assert.equal(getTenantId(), null);
  runWithTenant('acme', () => {
    assert.equal(getTenantId(), 'acme');
  });
  assert.equal(getTenantId(), null);
});

test('system context bypasses tenant filtering', () => {
  runAsSystem(() => {
    assert.equal(getTenantId(), SYSTEM_TENANT_ID);
    assert.deepEqual(scopeArgs('Trip', 'findMany', { where: { status: 'Booked' } }, getTenantId()), { where: { status: 'Booked' } });
  });
});

test('reads and writes are filtered by tenant', () => {
  const tenant = DEFAULT_TENANT_ID;
  assert.deepEqual(
    scopeArgs('Trip', 'findMany', { where: { status: 'Booked' }, take: 5 }, tenant),
    { where: { status: 'Booked', tenantId: tenant }, take: 5 },
  );
  assert.deepEqual(
    scopeArgs('Trip', 'findUnique', { where: { id: 7 } }, tenant),
    { where: { id: 7, tenantId: tenant } },
  );
  assert.deepEqual(
    scopeArgs('Trip', 'create', { data: { product: 'Wheat' } }, tenant),
    { data: { product: 'Wheat', tenantId: tenant } },
  );
  assert.deepEqual(
    scopeArgs('Trip', 'updateMany', { where: { status: 'Booked' }, data: { status: 'Delivered' } }, tenant),
    { where: { status: 'Booked', tenantId: tenant }, data: { status: 'Delivered' } },
  );
});

test('upsert scopes both lookup and creation', () => {
  const result = scopeArgs('Client', 'upsert', {
    where: { id: 3 }, create: { name: 'Acme' }, update: { name: 'Acme Ltd' },
  }, 'acme');
  assert.equal(result.where.tenantId, 'acme');
  assert.equal(result.create.tenantId, 'acme');
  assert.equal(result.update.tenantId, undefined);
});

test('createMany scopes every row', () => {
  const result = scopeArgs('Expense', 'createMany', { data: [{ amt: 1 }, { amt: 2 }] }, 'acme');
  assert.deepEqual(result.data.map(r => r.tenantId), ['acme', 'acme']);
});

test('system configuration models are not scoped', () => {
  const args = { where: { kind: 'low-margin' } };
  assert.equal(scopeArgs('AlertRule', 'findMany', args, 'acme'), args);
  assert.equal(scopeArgs('SellerProfile', 'findMany', args, 'acme'), args);
});

test('missing context leaves args untouched (legacy/job path)', () => {
  const args = { where: { id: 1 } };
  assert.equal(scopeArgs('Trip', 'findFirst', args, null), args);
});
