// middleware/auth.js
import jwt from 'jsonwebtoken';
import { prisma } from '../server.js';

export const authenticate = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }
  try {
    const token   = header.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user    = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }
    req.user = user;
    next();
  } catch (e) {
    const msg = e.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
    return res.status(401).json({ error: msg });
  }
};

// Role hierarchy: viewer < data_entry < operations < accounts < manager_finance < super_admin
const HIERARCHY = ['Report Viewer', 'Data Entry', 'Operations', 'Accounts Manager', 'Manager Finance', 'Super Admin'];

// Financial reports (P&L, receivables, payables, overview, Excel).
// Report Viewer exists to read reports. Data Entry and Operations do not.
export const FINANCIAL_REPORT_ROLES = [
  'Report Viewer',
  'Accounts Manager',
  'Manager Finance',
  'Super Admin',
];

export const requireRole = (...roles) => (req, res, next) => {
  const userLevel = HIERARCHY.indexOf(req.user.role);
  // Manager Finance keeps the operational access the UI already gives that role
  // (payroll, staff, edits). It does NOT satisfy requireAnyRole('Super Admin'),
  // which guards the full data wipe.
  if (req.user.role === 'Super Admin' || req.user.role === 'Manager Finance') {
    return next();
  }
  const ok = roles.some(r => HIERARCHY.indexOf(r) <= userLevel);
  if (!ok) {
    return res.status(403).json({ error: 'Insufficient permissions', required: roles });
  }
  next();
};

/** Exact role allow-list. No hierarchy and no Manager Finance bypass. */
export const requireAnyRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({ error: 'Insufficient permissions', required: roles });
  }
  next();
};

export function financialReportsOnly(req, res, next) {
  return requireAnyRole(...FINANCIAL_REPORT_ROLES)(req, res, next);
}

export function superAdminOnly(req, res, next) {
  return requireAnyRole('Super Admin')(req, res, next);
}
