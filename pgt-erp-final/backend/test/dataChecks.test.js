// Data checks: look-alike names, tiny amounts, fully paid trips, and (with a throwaway
// database) the same rules through the real API, merging, marking Paid and Log Book paging.
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { nameKey, looksAlike, similarNames, similarGroups, isSmallAmount, fullyPaidTrips, missingBuilty } from '../../frontend/src/lib/dataChecks.js';
import { findTripAnomalies } from '../../frontend/src/lib/insights.js';

test('look-alike names: dots, spaces, capitals, titles and one letter', () => {
  assert.equal(nameKey('M/S. Faiz Traders (Pvt) Ltd'), 'faiztraders');
  assert.ok(looksAlike('Mr Faiz', 'Mr. Faiz'));
  assert.ok(looksAlike('Aslam Moon Cheema', 'aslam  moon cheema'));
  assert.ok(looksAlike('Ali Traders', 'Ali Trader'));
  assert.ok(!looksAlike('Ali Traders', 'Ali Traders'), 'the same name is not a look-alike');
  assert.ok(!looksAlike('Ali', 'Alu'), 'short names need an exact match after cleaning');
  assert.ok(!looksAlike('Fauji Foods', 'Asia Agro Silage'));
  assert.deepEqual(similarNames('mr faiz', ['Mr. Faiz', 'Barkat Sons']), ['Mr. Faiz']);
  assert.deepEqual(similarGroups([{ id: 1, name: 'Mr Faiz' }, { id: 2, name: 'Barkat Sons' }, { id: 3, name: 'Mr. Faiz' }]), [{ names: ['Mr Faiz', 'Mr. Faiz'], ids: [1, 3] }]);
});

test('small amounts and missing builty', () => {
  assert.ok(isSmallAmount(1) && isSmallAmount(99));
  assert.ok(!isSmallAmount(100) && !isSmallAmount(0));
  assert.ok(missingBuilty({ status: 'Delivered', builty: ' ' }));
  assert.ok(!missingBuilty({ status: 'Booked', builty: '' }));
  const { warnings } = findTripAnomalies({ status: 'Delivered', builty: '', cFreight: 100, vFreight: 50 });
  assert.ok(warnings.some(w => w.includes('No builty')));
  assert.ok(!findTripAnomalies({ status: 'Booked', builty: '', cFreight: 100, vFreight: 50 }).warnings.some(w => w.includes('No builty')));
});

test('fully paid trips: opening balance first, then oldest trips, stopping at the first part-paid one', () => {
  const client = { id: 7, name: 'Kissan', ob: 1000 };
  const trips = [
    { id: 3, client: 'Kissan', date: '2026-12-03', status: 'Delivered', cFreight: 5000 },
    { id: 1, client: 'Kissan', date: '2026-12-01', status: 'Invoiced', cFreight: 4000 },
    { id: 2, client: 'Kissan', date: '2026-12-01', status: 'Paid', cFreight: 3000 },
    { id: 4, client: 'Kissan', date: '2026-12-04', status: 'Booked', cFreight: 9000 },
    { id: 5, client: 'Other', date: '2026-11-01', status: 'Delivered', cFreight: 1 },
  ];
  const pay = amount => [{ clientId: 7, amount }];
  assert.deepEqual(fullyPaidTrips(client, trips, pay(1000 + 4000 - 1)).map(t => t.id), []);
  assert.deepEqual(fullyPaidTrips(client, trips, pay(1000 + 4000)).map(t => t.id), [1]);
  // Trip 2 is already Paid: it uses money but is not offered again; trip 3 is only part paid.
  assert.deepEqual(fullyPaidTrips(client, trips, pay(1000 + 4000 + 3000 + 4999)).map(t => t.id), [1]);
  assert.deepEqual(fullyPaidTrips(client, trips, pay(13000)).map(t => t.id), [1, 3], 'Booked trips are never offered');
  // A client who paid in advance (negative opening balance) has that credit used too.
  assert.deepEqual(fullyPaidTrips({ ...client, ob: -4000 }, trips, []).map(t => t.id), [1]);
});

const url = process.env.TEST_DATABASE_URL;
const safeThrowaway = !!url && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

if (!safeThrowaway) {
  test('data checks over HTTP (skipped, no throwaway database)', t => t.skip('Set TEST_DATABASE_URL to a localhost Postgres to run this'));
} else {
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  const { prisma, app } = await import('../server.js');

  const user = async (id, email, role) => {
    const password = `Test-${role.replace(/\s/g, '')}-pass-1`;
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.user.upsert({ where: { email }, update: { role, isActive: true, passwordHash }, create: { id, email, role, passwordHash, name: role, branch: 'SWL', initials: 'TT', isActive: true } });
    return password;
  };

  test('names, small amounts, merging, marking Paid and paging through the API', async t => {
    const server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/v1`;
    const tag = `DC${Date.now()}`;
    t.after(async () => {
      const clients = await prisma.client.findMany({ where: { name: { contains: tag } } });
      const vendors = await prisma.vendor.findMany({ where: { name: { contains: tag } } });
      const cIds = clients.map(c => c.id), vIds = vendors.map(v => v.id);
      await prisma.ledgerEntry.deleteMany({ where: { OR: [{ clientId: { in: cIds } }, { vendorId: { in: vIds } }] } });
      await prisma.payment.deleteMany({ where: { OR: [{ clientId: { in: cIds } }, { vendorId: { in: vIds } }] } });
      await prisma.trip.deleteMany({ where: { OR: [{ clientId: { in: cIds } }, { vendorId: { in: vIds } }] } });
      await prisma.fleet.deleteMany({ where: { reg: { startsWith: tag } } });
      await prisma.expense.deleteMany({ where: { desc: { contains: tag } } });
      await prisma.client.deleteMany({ where: { id: { in: cIds } } });
      await prisma.vendor.deleteMany({ where: { id: { in: vIds } } });
      server.close();
      await prisma.$disconnect();
    });
    const login = async (email, password) => (await (await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, body: JSON.stringify({ email, password }),
    })).json()).access_token;
    const admin = await login('admin.dc@example.com', await user('usr-dc-sa', 'admin.dc@example.com', 'Super Admin'));
    const accounts = await login('accounts.dc@example.com', await user('usr-dc-am', 'accounts.dc@example.com', 'Accounts Manager'));
    const call = async (token, method, path, body) => {
      const res = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, ...(body && { body: JSON.stringify(body) }) });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    };

    // Names
    const a = await call(admin, 'POST', '/clients', { name: `Mr ${tag} Faiz`, ob: 1000 });
    assert.equal(a.status, 201);
    const look = await call(admin, 'POST', '/clients', { name: `Mr. ${tag}  faiz` });
    assert.equal(look.status, 409);
    assert.equal(look.body.code, 'SIMILAR_NAME');
    assert.deepEqual(look.body.details.similar, [`Mr ${tag} Faiz`]);
    const same = await call(admin, 'POST', '/clients', { name: `mr ${tag} faiz` });
    assert.equal(same.status, 409);
    assert.equal(same.body.code, undefined, 'an exact copy is refused, not asked about');
    const b = await call(admin, 'POST', '/clients', { name: `Mr. ${tag}  faiz`, confirmSimilar: true, ob: 500 });
    assert.equal(b.status, 201);
    const edit = await call(admin, 'PUT', `/clients/${a.body.data.id}`, { name: `Mr ${tag} Faiz`, ob: 1000, phone: '0300' });
    assert.equal(edit.status, 200, 'saving without changing the name asks nothing');
    const v = await call(admin, 'POST', '/vendors', { name: `${tag} Broker` });
    assert.equal(v.status, 201);

    // Trips: three on the same date for client b, one older for client a
    const trip = async (client, date, cFreight, i, status = 'Delivered') => {
      const r = await call(admin, 'POST', '/trips', { date, client, broker: `${tag} Broker`, vehicle: `${tag}-${i}`, builty: `${tag}-B${i}`, product: 'Silage', route: 'A-B', cFreight, vFreight: cFreight - 500, status });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.data.id;
    };
    const t1 = await trip(`Mr ${tag} Faiz`, '2026-11-01', 4000, 1);
    const t2 = await trip(`Mr. ${tag}  faiz`, '2026-11-05', 3000, 2);
    const t3 = await trip(`Mr. ${tag}  faiz`, '2026-11-05', 3000, 3);
    const t4 = await trip(`Mr. ${tag}  faiz`, '2026-11-05', 3000, 4);

    // Paging: same-date trips come in one fixed order, and pages never skip or repeat one.
    const seen = [];
    for (let off = 0; off < 4; off++) {
      const r = await call(admin, 'GET', `/trips?q=${tag}&limit=1&offset=${off}`);
      seen.push(r.body.data[0].id);
    }
    assert.deepEqual(seen, [t4, t3, t2, t1]);

    // Small amounts
    const small = await call(accounts, 'POST', '/payments', { partyType: 'client', clientId: a.body.data.id, date: '2026-12-01', amount: 1 });
    assert.equal(small.status, 409);
    assert.equal(small.body.code, 'SMALL_AMOUNT');
    const zeroCash = await call(accounts, 'POST', '/expenses', { date: '2026-12-01', cat: 'Office', desc: `${tag} zero`, amt: 0 });
    assert.equal(zeroCash.status, 400);
    const tinyCash = await call(accounts, 'POST', '/expenses', { date: '2026-12-01', cat: 'Office', desc: `${tag} tiny`, amt: 5 });
    assert.equal(tinyCash.body.code, 'SMALL_AMOUNT');
    assert.equal((await call(accounts, 'POST', '/expenses', { date: '2026-12-01', cat: 'Office', desc: `${tag} tiny`, amt: 5, confirmSmall: true })).status, 201);
    assert.equal((await call(accounts, 'POST', '/payments', { partyType: 'client', clientId: a.body.data.id, date: '2026-12-01', amount: 1, confirmSmall: true })).status, 201);

    const health = await call(accounts, 'GET', '/reports/data-health');
    assert.equal(health.status, 200);
    assert.ok(health.body.data.similarClients.some(g => g.ids.includes(a.body.data.id) && g.ids.includes(b.body.data.id)));
    assert.ok(health.body.data.smallPayments.some(p => p.amount === 1));
    assert.ok(health.body.data.smallExpenses.some(e => e.desc === `${tag} tiny`));

    // Totals before merging
    const totals = async () => {
      const [c, vv] = await Promise.all([call(admin, 'GET', '/clients'), call(admin, 'GET', '/vendors')]);
      return {
        receivable: c.body.data.filter(x => x.name.includes(tag)).reduce((s, x) => s + x.balance, 0),
        payable: vv.body.data.filter(x => x.name.includes(tag)).reduce((s, x) => s + x.balance, 0),
      };
    };
    const before = await totals();
    assert.equal(before.receivable, 1000 + 4000 - 1 + 500 + 9000);

    // Merge: only the Super Admin
    assert.equal((await call(accounts, 'POST', `/clients/${b.body.data.id}/merge`, { intoId: a.body.data.id })).status, 403);
    const merged = await call(admin, 'POST', `/clients/${b.body.data.id}/merge`, { intoId: a.body.data.id });
    assert.equal(merged.status, 200, JSON.stringify(merged.body));
    assert.equal(merged.body.moved.trips, 3);
    assert.deepEqual(await totals(), before, 'merging changes no total');
    const kept = (await call(admin, 'GET', '/clients')).body.data.find(c => c.id === a.body.data.id);
    assert.equal(kept.ob, 1500);
    assert.equal(kept.tripCount, 4);
    assert.ok(!(await call(admin, 'GET', '/clients')).body.data.some(c => c.id === b.body.data.id), 'the merged name leaves the list');
    assert.equal((await call(admin, 'POST', `/clients/${b.body.data.id}/merge`, { intoId: a.body.data.id })).status, 400, 'cannot merge twice');

    // Mark Paid: pay the opening balance, trip 1 and trip 2 in full, trip 3 in part.
    assert.equal((await call(accounts, 'POST', '/payments', { partyType: 'client', clientId: a.body.data.id, date: '2026-12-02', amount: 1500 + 4000 + 3000 + 1000 - 1 })).status, 201);
    const sug = await call(accounts, 'GET', `/trips/paid-suggestions?clientId=${a.body.data.id}`);
    assert.deepEqual(sug.body.data[0].trips.map(t => t.id), [t1, t2]);
    const beforePaid = await totals();
    const mark = await call(accounts, 'POST', '/trips/mark-paid', { tripIds: [t1, t2, t3] });
    assert.equal(mark.status, 200);
    assert.deepEqual([mark.body.marked, mark.body.skipped], [2, 1], 'a trip that is not fully paid is never marked');
    const statuses = Object.fromEntries((await prisma.trip.findMany({ where: { id: { in: [t1, t2, t3, t4] } } })).map(t => [t.id, t.status]));
    assert.deepEqual([statuses[t1], statuses[t2], statuses[t3], statuses[t4]], ['Paid', 'Paid', 'Delivered', 'Delivered']);
    assert.deepEqual(await totals(), beforePaid, 'marking Paid changes no balance');
    assert.equal((await call(accounts, 'GET', `/trips/paid-suggestions?clientId=${a.body.data.id}`)).body.data.length, 0);
  });
}
