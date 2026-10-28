/**
 * Startup configuration checks.
 * Production refuses missing or well-known secrets. Development may fill
 * local defaults so a laptop can boot without a full env file.
 */

export const WEAK_SECRETS = new Set([
  'pgt-erp-jwt-secret-change-in-prod',
  'pgt-erp-refresh-secret-change-in-prod',
  'CHANGE_THIS_TO_A_LONG_RANDOM_STRING',
  'CHANGE_THIS_TO_ANOTHER_LONG_RANDOM_STRING',
  'change-this-to-a-long-random-string',
  'change-this-too',
]);

const LOCAL_DATABASE_URL = 'postgresql://pgt:pgt@localhost:5432/pgt_erp';
const MIN_SECRET_LENGTH = 32;

export function isProduction(env = process.env) {
  return env.NODE_ENV === 'production' || Boolean(env.RAILWAY_ENVIRONMENT);
}

export function applyDevDefaults(env = process.env) {
  if (isProduction(env)) return;
  if (!env.JWT_SECRET) env.JWT_SECRET = 'pgt-erp-jwt-secret-change-in-prod';
  if (!env.JWT_REFRESH_SECRET) env.JWT_REFRESH_SECRET = 'pgt-erp-refresh-secret-change-in-prod';
  if (!env.DATABASE_URL) env.DATABASE_URL = LOCAL_DATABASE_URL;
}

function secretProblem(name, value) {
  if (!value) return `${name} is missing`;
  if (WEAK_SECRETS.has(value)) return `${name} is a built-in default`;
  if (value.length < MIN_SECRET_LENGTH) return `${name} must be at least ${MIN_SECRET_LENGTH} characters`;
  return null;
}

/** Problems that must stop a production process. Empty array means safe to boot. */
export function productionSecretProblems(env = process.env) {
  if (!isProduction(env)) return [];
  const problems = [];
  const access = secretProblem('JWT_SECRET', env.JWT_SECRET);
  const refresh = secretProblem('JWT_REFRESH_SECRET', env.JWT_REFRESH_SECRET);
  if (access) problems.push(access);
  if (refresh) problems.push(refresh);
  if (env.JWT_SECRET && env.JWT_REFRESH_SECRET && env.JWT_SECRET === env.JWT_REFRESH_SECRET) {
    problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different');
  }
  if (!env.DATABASE_URL) problems.push('DATABASE_URL is missing');
  else if (env.DATABASE_URL === LOCAL_DATABASE_URL) problems.push('DATABASE_URL is the local development default');
  return problems;
}

/** Host and database name only. Never log the user or password. */
export function redactDatabaseUrl(raw) {
  if (!raw) return '(not set)';
  try {
    const u = new URL(raw);
    const db = u.pathname.replace(/^\//, '') || '(none)';
    const host = u.host || '(none)';
    return `${u.protocol}//${host}/${db}`;
  } catch {
    return '(invalid DATABASE_URL, value hidden)';
  }
}

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
];

export function allowedOrigins(env = process.env) {
  const set = new Set();
  const add = (value) => {
    const trimmed = String(value || '').trim().replace(/\/$/, '');
    if (trimmed && trimmed !== '*') set.add(trimmed);
  };
  for (const part of String(env.CORS_ORIGIN || '').split(',')) add(part);
  if (env.RAILWAY_PUBLIC_DOMAIN) add(`https://${env.RAILWAY_PUBLIC_DOMAIN}`);
  if (isProduction(env)) add('https://pgt-erp-final-production.up.railway.app');
  else DEV_ORIGINS.forEach(add);
  return set;
}

/**
 * Allow the app's own origin (the host the browser actually called) and any
 * explicit CORS_ORIGIN entries. A wildcard is ignored so production is not open.
 */
export function isOriginAllowed(origin, { env = process.env, host, proto } = {}) {
  if (!origin) return true;
  const normalized = String(origin).replace(/\/$/, '');
  if (allowedOrigins(env).has(normalized)) return true;
  const publicHost = String(host || '').split(',')[0].trim();
  if (!publicHost) return false;
  const scheme = String(proto || 'https').split(',')[0].trim() || 'https';
  return normalized === `${scheme}://${publicHost}`;
}
