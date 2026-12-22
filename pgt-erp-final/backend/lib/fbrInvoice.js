/**
 * Turns a trip into one FBR submission.
 * Existing tax_invoices rows are reused. Local numbers are never rewritten.
 * A registered invoice is returned as-is and is not sent again.
 */

import { allocateLocalNumber } from './invoiceNumber.js';
import {
  fbrEnvironment,
  isFbrConfigured,
  submissionDecision,
  submitToFbr,
  tripToFbrInput,
  buildFbrPayload,
} from './fbr.js';
import { invoiceQrDataUrl } from './fbrQr.js';
import { writeAudit } from './audit.js';
import { emit } from './ecosystem/webhooks.js';

const AUTO_RETRY_LIMIT = 3;

export async function loadSeller(prisma, env = process.env) {
  const row = await prisma.sellerProfile.findUnique({ where: { id: 1 } });
  return {
    businessName: row?.businessName || env.SELLER_BUSINESS_NAME || '',
    ntnCnic: row?.ntnCnic || env.SELLER_NTN || '',
    province: row?.province || env.SELLER_PROVINCE || '',
    address: row?.address || env.SELLER_ADDRESS || '',
    phone: row?.phone || '',
    email: row?.email || '',
    bankName: row?.bankName || '',
    bankAccount: row?.bankAccount || '',
    bankNumber: row?.bankNumber || '',
    scenarioId: row?.scenarioId || env.FBR_SCENARIO_ID || 'SN019',
    defaultSaleType: row?.defaultSaleType || 'Services',
    saved: Boolean(row),
  };
}

async function loadService(prisma, client) {
  if (client?.serviceCodeId) {
    const mapped = await prisma.serviceCode.findUnique({ where: { id: client.serviceCodeId } });
    if (mapped) return mapped;
  }
  return prisma.serviceCode.findFirst({ where: { isDefault: true }, orderBy: { id: 'asc' } });
}

async function latestForTrip(prisma, tripId) {
  return prisma.taxInvoice.findFirst({
    where: { tripId },
    orderBy: { id: 'desc' },
  });
}

async function ensureDraft(prisma, trip, userId) {
  const existing = await latestForTrip(prisma, trip.id);
  if (existing) return existing;
  try {
    return await prisma.$transaction(async (tx) => {
      const localNumber = await allocateLocalNumber(tx);
      return tx.taxInvoice.create({
        data: {
          tripId: trip.id,
          clientId: trip.clientId,
          status: 'draft',
          localNumber,
          payload: '{}',
          idempotencyKey: `trip:${trip.id}`,
          createdById: userId || null,
          attemptCount: 0,
        },
      });
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      const raced = await latestForTrip(prisma, trip.id);
      if (raced) return raced;
    }
    throw error;
  }
}

async function claim(prisma, row, { forceUncertain = false } = {}) {
  const decision = submissionDecision(row, { forceUncertain });
  if (decision.action === 'already-registered') return { ok: false, decision, row };
  if (decision.action === 'needs-confirmation') return { ok: false, decision, row };
  if (decision.action === 'in-progress') return { ok: false, decision, row };
  const openStatuses = ['draft', 'failed', 'queued'];
  if (forceUncertain) openStatuses.push('uncertain');
  const stuckBefore = new Date(Date.now() - (3 * 60 * 1000));
  const claimed = await prisma.taxInvoice.updateMany({
    where: {
      id: row.id,
      fbrInvoiceNo: null,
      OR: [
        { status: { in: openStatuses } },
        { status: 'submitting', lastAttemptAt: { lt: stuckBefore } },
      ],
    },
    data: {
      status: 'submitting',
      lastAttemptAt: new Date(),
      attemptCount: { increment: 1 },
      error: null,
    },
  });
  if (claimed.count !== 1) {
    const fresh = await prisma.taxInvoice.findUnique({ where: { id: row.id } });
    return { ok: false, decision: submissionDecision(fresh, { forceUncertain }), row: fresh };
  }
  const fresh = await prisma.taxInvoice.findUnique({ where: { id: row.id } });
  return { ok: true, decision: { action: 'claim' }, row: fresh };
}

function storedResponse(result) {
  if (!result.raw) return null;
  const text = JSON.stringify(result.raw);
  return text.length > 20000 ? text.slice(0, 20000) : text;
}

async function applyResult(prisma, row, payload, result) {
  return prisma.taxInvoice.update({
    where: { id: row.id },
    data: {
      status: result.status,
      payload: JSON.stringify(payload),
      fbrInvoiceNo: result.fbrInvoiceNo,
      qrPayload: result.qrPayload,
      fbrDated: result.fbrDated,
      fbrResponse: storedResponse(result),
      error: result.error,
      submittedAt: result.status === 'registered' ? new Date() : row.submittedAt,
    },
  });
}

export async function submitExistingInvoice(prisma, row, { userId, env, fetchImpl, forceUncertain = false } = {}) {
  if (!row) {
    const error = new Error('Invoice not found');
    error.status = 404;
    throw error;
  }
  if (row.fbrInvoiceNo) return { data: row, alreadyRegistered: true };

  const decision = submissionDecision(row, { forceUncertain });
  if (decision.action === 'needs-confirmation') {
    const error = new Error('FBR may already have this invoice. Check IRIS, then resubmit only if it was not accepted.');
    error.status = 409;
    error.code = 'fbr_uncertain';
    throw error;
  }
  if (decision.action === 'in-progress') {
    const error = new Error('This invoice is already being submitted. Wait a moment before trying again.');
    error.status = 409;
    error.code = 'fbr_in_progress';
    throw error;
  }

  const claimed = await claim(prisma, row, { forceUncertain });
  if (!claimed.ok) {
    if (claimed.row?.fbrInvoiceNo) return { data: claimed.row, alreadyRegistered: true };
    const error = new Error(
      claimed.decision.action === 'needs-confirmation'
        ? 'FBR may already have this invoice. Check IRIS, then resubmit only if it was not accepted.'
        : 'This invoice is already being submitted. Wait a moment before trying again.',
    );
    error.status = 409;
    throw error;
  }

  const trip = await prisma.trip.findUnique({
    where: { id: row.tripId },
    include: { client: true },
  });
  if (!trip) {
    const error = new Error('The trip for this invoice no longer exists. The invoice row was left unchanged apart from the attempt marker.');
    error.status = 404;
    await prisma.taxInvoice.update({
      where: { id: row.id },
      data: { status: 'failed', error: error.message },
    });
    throw error;
  }

  const environment = fbrEnvironment(env);
  const [seller, service] = await Promise.all([
    loadSeller(prisma, env),
    loadService(prisma, trip.client),
  ]);
  const payload = buildFbrPayload(tripToFbrInput({
    trip, client: trip.client, seller, service, environment,
  }));
  const result = await submitToFbr(payload, { env, fetchImpl });
  const saved = await applyResult(prisma, claimed.row, payload, result);
  await writeAudit(prisma, {
    table: 'tax_invoices',
    recordId: saved.id,
    action: result.status === 'registered' ? 'fbr-register' : 'fbr-submit',
    newValues: {
      localNumber: saved.localNumber,
      status: saved.status,
      fbrInvoiceNo: saved.fbrInvoiceNo,
    },
    userId: userId || null,
  });
  emit(prisma, 'invoice.submitted', {
    invoiceId: saved.id, status: saved.status, fbrInvoiceNo: saved.fbrInvoiceNo || null,
  }).catch(() => {});
  return { data: saved, result };
}

export async function submitTripInvoice(prisma, tripId, { userId, env, fetchImpl, forceUncertain = false } = {}) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: { client: true },
  });
  if (!trip) {
    const error = new Error('Trip not found');
    error.status = 404;
    throw error;
  }
  if (!trip.isGSTInvoice) {
    const error = new Error('This trip is not marked as a GST invoice, so it was not sent to FBR.');
    error.status = 400;
    throw error;
  }
  const draft = await ensureDraft(prisma, trip, userId);
  return submitExistingInvoice(prisma, draft, { userId, env, fetchImpl, forceUncertain });
}

export async function presentInvoice(row) {
  if (!row) return row;
  const qrDataUrl = row.fbrInvoiceNo ? await invoiceQrDataUrl(row.fbrInvoiceNo) : null;
  return { ...row, qrDataUrl };
}

export function shouldAutoRetry(row) {
  if (!row || row.fbrInvoiceNo) return false;
  if (row.status !== 'queued') return false;
  return (row.attemptCount || 0) < AUTO_RETRY_LIMIT;
}

export function fbrIsConfigured(env) {
  return isFbrConfigured(env);
}
