import crypto from 'crypto';

export const API_KEY_ROLE = 'Report Viewer';
const PREFIX = 'pgt_';

export function generateApiKey() {
  const secret = PREFIX + crypto.randomBytes(24).toString('base64url');
  return { secret, keyHash: hashApiKey(secret), keyPrefix: secret.slice(0, 12) };
}

export function hashApiKey(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

export function presentApiKey(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    role: API_KEY_ROLE,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt || null,
    lastUsedAt: row.lastUsedAt || null,
  };
}

export async function resolveApiKey(prisma, token) {
  const secret = String(token || '').trim();
  if (!secret.startsWith(PREFIX) || secret.length < 20) return null;
  const row = await prisma.agentApiKey.findUnique({ where: { keyHash: hashApiKey(secret) } });
  if (!row || row.revokedAt) return null;
  return { id: row.id, name: row.name, role: API_KEY_ROLE, keyPrefix: row.keyPrefix, tenantId: row.tenantId || 'default' };
}

export function cleanKeyName(name) {
  const text = String(name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60);
  if (text.length < 2) return null;
  return text;
}
