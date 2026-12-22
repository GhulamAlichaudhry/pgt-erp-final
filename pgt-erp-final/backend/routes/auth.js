// routes/auth.js
import { Router } from 'express';
import bcrypt     from 'bcryptjs';
import jwt        from 'jsonwebtoken';
import { prisma } from '../server.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

const signAccess  = (id, tenantId) => jwt.sign({ userId: id, tenantId }, process.env.JWT_SECRET,         { expiresIn: '8h' });
const signRefresh = (id, tenantId) => jwt.sign({ userId: id, tenantId }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });

// POST /v1/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user || !user.isActive) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });

    return res.json({
      access_token:  signAccess(user.id, user.tenantId),
      refresh_token: signRefresh(user.id, user.tenantId),
      user: {
        id:       user.id,
        name:     user.name,
        email:    user.email,
        role:     user.role,
        tenantId: user.tenantId,
        branch:   user.branch,
        phone:    user.phone,
        initials: user.initials,
      }
    });
  } catch (e) { next(e); }
});

// POST /v1/auth/refresh
router.post('/refresh', async (req, res) => {
  try {
    const payload = jwt.verify(req.body.refresh_token, process.env.JWT_REFRESH_SECRET);
    return res.json({ access_token: signAccess(payload.userId, payload.tenantId) });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

// GET /v1/auth/me
router.get('/me', authenticate, (req, res) => {
  const { passwordHash, ...safe } = req.user;
  return res.json({ data: safe });
});

// PUT /v1/auth/change-password
router.put('/change-password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || newPassword.length < 8)
      return res.status(400).json({ error: 'New password must be at least 8 characters' });

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) return res.status(400).json({ error: 'Current password incorrect' });

    const hash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: hash } });
    return res.json({ message: 'Password changed successfully' });
  } catch (e) { next(e); }
});

export default router;
