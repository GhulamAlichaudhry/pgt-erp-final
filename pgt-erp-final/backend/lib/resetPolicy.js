/**
 * Full data wipe is Super Admin only, needs both confirmation phrases the
 * UI already collects, and stays off in production unless explicitly armed.
 * Existing rows are never touched when the decision is not ok.
 */
import { isProduction } from './runtimeConfig.js';

export const RESET_PHRASE = 'RESET PGT ERP';
export const RESET_FINAL_PHRASE = 'YES DELETE ALL DATA';

export function resetAllDecision({ role, body = {}, env = process.env } = {}) {
  if (role !== 'Super Admin') {
    return { ok: false, status: 403, error: 'Only Super Admin can wipe operational data' };
  }
  if (isProduction(env) && env.ALLOW_DATA_RESET !== 'true') {
    return {
      ok: false,
      status: 403,
      error: 'Full reset is disabled on the live server. Leave ALLOW_DATA_RESET unset.',
    };
  }
  if (body.confirm !== RESET_PHRASE || body.finalConfirm !== RESET_FINAL_PHRASE) {
    return { ok: false, status: 400, error: 'Both confirmation phrases are required' };
  }
  return { ok: true };
}
