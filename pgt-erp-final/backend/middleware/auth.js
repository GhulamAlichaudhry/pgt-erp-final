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

// Role hierarchy: viewer < data_entry < operations < accounts < manager_finance = super_admin
const HIERARCHY = ['Report Viewer', 'Data Entry', 'Operations', 'Accounts Manager', 'Manager Finance', 'Super Admin'];

export const requireRole = (...roles) => (req, res, next) => {
  const userLevel = HIERARCHY.indexOf(req.user.role);
  // Super Admin and Manager Finance always have full access
  if (req.user.role === 'Super Admin' || req.user.role === 'Manager Finance') {
    return next();
  }
  const ok = roles.some(r => HIERARCHY.indexOf(r) <= userLevel);
  if (!ok) {
    return res.status(403).json({ error: 'Insufficient permissions', required: roles });
  }
  next();
};
