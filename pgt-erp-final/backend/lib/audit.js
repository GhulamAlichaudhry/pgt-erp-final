/** Best-effort audit log — never throws to the caller. */
export async function writeAudit(prisma, {
  table, recordId, action, oldValues, newValues, userId, ip,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        table,
        recordId: String(recordId ?? ''),
        action,
        oldValues: oldValues != null ? JSON.stringify(oldValues) : null,
        newValues: newValues != null ? JSON.stringify(newValues) : null,
        userId: userId || null,
        ip: ip || null,
      },
    });
  } catch (e) {
    console.error('[audit]', e.message);
  }
}
