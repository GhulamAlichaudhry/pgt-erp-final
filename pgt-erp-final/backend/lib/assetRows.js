// The one place that reads assets: for the Assets page, the dashboard alert and Ask PGT.

/** Adds what a row does not store: the cost of its repairs, and whether the person holding it has left PGT. */
export async function withDetails(db, rows) {
  const [repairs, staff] = await Promise.all([
    rows.length ? db.assetEvent.findMany({ where: { kind: 'repair', assetId: { in: rows.map(r => r.id) } }, select: { assetId: true, amount: true } }) : [],
    db.staff.findMany({ select: { name: true, status: true }, orderBy: { name: 'asc' } }),
  ]);
  const spent = new Map();
  for (const e of repairs) spent.set(e.assetId, (spent.get(e.assetId) || 0) + e.amount);
  const active = new Set(staff.filter(s => s.status === 'Active').map(s => s.name));
  const left = new Set(staff.filter(s => !active.has(s.name)).map(s => s.name));
  return {
    people: [...active],
    data: rows.map(r => ({ ...r, repairs: spent.get(r.id) || 0, holderLeft: !!r.holder && left.has(r.holder) })),
  };
}

export const loadAssets = async db => (await withDetails(db, await db.asset.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }))).data;
