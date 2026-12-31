// The one place that reads assets: for the Assets page, the dashboard alert and Ask PGT.

const PAYMENT = { id: true, assetId: true, forMonth: true, paidOn: true, amount: true, bank: true, extra: true, kind: true, recordOnly: true, note: true, byName: true };

/**
 * Adds what a row does not store: the cost of its repairs, whether the person holding it has left PGT,
 * and its bank loan with the installments paid so far.
 */
export async function withDetails(db, rows) {
  const ids = rows.map(r => r.id);
  const [repairs, staff, loans, paid] = await Promise.all([
    ids.length ? db.assetEvent.findMany({ where: { kind: 'repair', assetId: { in: ids } }, select: { assetId: true, amount: true } }) : [],
    db.staff.findMany({ select: { name: true, status: true }, orderBy: { name: 'asc' } }),
    ids.length ? db.vehicleLoan.findMany({ where: { assetId: { in: ids } } }) : [],
    ids.length ? db.assetInstallment.findMany({ where: { assetId: { in: ids } }, select: PAYMENT, orderBy: [{ forMonth: 'desc' }, { paidOn: 'desc' }, { id: 'desc' }] }) : [],
  ]);
  const spent = new Map();
  for (const e of repairs) spent.set(e.assetId, (spent.get(e.assetId) || 0) + e.amount);
  const loanOf = new Map(loans.map(l => [l.assetId, l]));
  const paidOf = new Map();
  for (const i of paid) paidOf.set(i.assetId, [...(paidOf.get(i.assetId) || []), i]);
  const active = new Set(staff.filter(s => s.status === 'Active').map(s => s.name));
  const left = new Set(staff.filter(s => !active.has(s.name)).map(s => s.name));
  return {
    people: [...active],
    data: rows.map(r => {
      const installments = paidOf.get(r.id) || [];
      return {
        ...r, repairs: spent.get(r.id) || 0, holderLeft: !!r.holder && left.has(r.holder),
        loan: loanOf.get(r.id) || null, installments, installmentsPaid: installments.reduce((s, i) => s + i.amount, 0),
      };
    }),
  };
}

export const loadAssets = async db => (await withDetails(db, await db.asset.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }))).data;
