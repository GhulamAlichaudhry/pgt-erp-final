import { shouldAutoRetry, submitExistingInvoice } from './fbrInvoice.js';

const INTERVAL_MS = 60 * 1000;

export function startFbrQueue(prisma, env = process.env) {
  let running = false;
  const tick = async () => {
    if (running) return;
    if (!String(env.FBR_TOKEN || '').trim() || !['sandbox', 'production'].includes(String(env.FBR_ENV || '').toLowerCase())) {
      return;
    }
    running = true;
    try {
      const stale = new Date(Date.now() - (3 * 60 * 1000));
      await prisma.taxInvoice.updateMany({
        where: { status: 'submitting', fbrInvoiceNo: null, lastAttemptAt: { lt: stale } },
        data: {
          status: 'uncertain',
          error: 'The previous submission was interrupted. Check IRIS before resubmitting so the invoice is not posted twice.',
        },
      });
      const rows = await prisma.taxInvoice.findMany({
        where: { status: 'queued', fbrInvoiceNo: null },
        orderBy: { id: 'asc' },
        take: 5,
      });
      for (const row of rows) {
        if (!shouldAutoRetry(row)) continue;
        try {
          await submitExistingInvoice(prisma, row, { env });
        } catch (error) {
          console.error('[FBR queue]', error.message);
        }
      }
    } catch (error) {
      console.error('[FBR queue]', error.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}
