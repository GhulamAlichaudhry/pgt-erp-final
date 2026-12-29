import { FINANCIAL_REPORT_ROLES } from '../../middleware/auth.js';

// Same order as middleware/auth.js. Report Viewer is the external API key role.
const HIERARCHY = ['Report Viewer', 'Data Entry', 'Operations', 'Accounts Manager', 'Manager Finance', 'Super Admin'];

export { FINANCIAL_REPORT_ROLES };

/**
 * Gate names mirror existing route checks:
 * - authenticated: any of the six roles (GET /trips, GET /assets)
 * - financial: financialReportsOnly (P&L, receivables, payables, invoices)
 * - accounts: requireRole('Accounts Manager') (GET /staff, GET /payroll/history)
 */
export function roleSatisfies(role, gate) {
  if (!role || !HIERARCHY.includes(role)) return false;
  if (gate === 'authenticated') return true;
  if (gate === 'financial') return FINANCIAL_REPORT_ROLES.includes(role);
  if (gate === 'accounts') {
    if (role === 'Super Admin' || role === 'Manager Finance') return true;
    return HIERARCHY.indexOf('Accounts Manager') <= HIERARCHY.indexOf(role);
  }
  if (gate === 'super_admin') return role === 'Super Admin';
  return false;
}
