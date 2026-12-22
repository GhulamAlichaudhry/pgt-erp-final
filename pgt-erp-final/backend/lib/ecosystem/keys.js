// Public API keys — generation, hashing and scope handling.
import crypto from 'crypto';

const PREFIX = 'pgt_live_';

export const API_SCOPES = [
  'read:trips',
  'write:trips',
  'read:clients',
  'read:reports',
  'read:finance',
];

export const DEFAULT_SCOPES = ['read:trips', 'read:clients', 'read:reports'];

export function generateApiKey() {
  const secret = PREFIX + crypto.randomBytes(24).toString('base64url');
  return { secret, keyHash: hashApiKey(secret), keyPrefix: secret.slice(0, 16) };
}

export function hashApiKey(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

export function cleanScopes(input) {
  const raw = Array.isArray(input) ? input : [];
  const valid = raw.filter(s => API_SCOPES.includes(s));
  return [...new Set(valid.length ? valid : DEFAULT_SCOPES)];
}

export function hasScope(key, scope) {
  let scopes = [];
  try { scopes = JSON.parse(key.scopes || '[]'); } catch { scopes = []; }
  return scopes.includes(scope) || scopes.includes('*');
}

export function presentApiKey(row) {
  if (!row) return null;
  let scopes = [];
  try { scopes = JSON.parse(row.scopes || '[]'); } catch { scopes = []; }
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes,
    isActive: row.isActive,
    expiresAt: row.expiresAt || null,
    lastUsedAt: row.lastUsedAt || null,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt || null,
  };
}
