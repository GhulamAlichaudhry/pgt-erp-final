/**
 * Collision-safe local invoice numbers.
 * Existing tax_invoices rows are never updated. The next number is
 * max(counter, highest existing numeric suffix) + 1, taken under a row lock.
 */

export function invoiceSuffix(localNumber) {
  const match = String(localNumber || '').match(/(\d+)$/);
  if (!match) return 0;
  const n = parseInt(match[1], 10);
  return Number.isSafeInteger(n) ? n : 0;
}

export function formatLocalNumber(n, date = new Date()) {
  const iso = date instanceof Date ? date.toISOString() : String(date);
  const day = iso.slice(0, 10).replace(/-/g, '');
  return `PGT-${day}-${String(n).padStart(4, '0')}`;
}

/** Pure form of the SQL allocator, used by tests and as the documented rule. */
export function nextAllocated(counterValue, existingMax) {
  const counter = Number(counterValue) || 0;
  const max = Number(existingMax) || 0;
  return Math.max(counter, max) + 1;
}

export async function allocateLocalNumber(db, now = new Date()) {
  await db.$executeRaw`
    INSERT INTO invoice_counters (id, next_value)
    VALUES (1, 0)
    ON CONFLICT (id) DO NOTHING
  `;
  const rows = await db.$queryRaw`
    UPDATE invoice_counters AS c
    SET next_value = GREATEST(
      c.next_value,
      COALESCE((
        SELECT MAX(
          CASE
            WHEN "localNumber" ~ '[0-9]+$'
            THEN CAST(substring("localNumber" from '[0-9]+$') AS INTEGER)
            ELSE 0
          END
        )
        FROM tax_invoices
      ), 0)
    ) + 1
    WHERE c.id = 1
    RETURNING next_value
  `;
  const allocated = Number(rows?.[0]?.next_value);
  if (!Number.isSafeInteger(allocated) || allocated < 1) {
    throw new Error('Invoice number allocator returned an invalid value');
  }
  return formatLocalNumber(allocated, now);
}
