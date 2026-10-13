/**
 * Allocate next employee ID: EMP001, EMP002, … based on max existing numeric suffix.
 * Survives deletes and gaps (unlike staff.length + 1).
 */
export async function nextEmployeeId(prisma) {
  const rows = await prisma.staff.findMany({ select: { id: true } });
  let max = 0;
  for (const row of rows) {
    const m = /^EMP(\d+)$/i.exec(String(row.id || ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `EMP${String(max + 1).padStart(3, '0')}`;
}
