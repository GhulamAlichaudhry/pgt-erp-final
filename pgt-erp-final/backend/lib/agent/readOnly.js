const READS = new Set(['findMany', 'findFirst', 'findUnique', 'count', 'aggregate', 'groupBy']);

/**
 * Prisma handle for Ask PGT. Model writes and raw SQL throw.
 * Query logs and briefing rows are written by the route layer, not through this proxy.
 */
export function readOnlyPrisma(prisma) {
  if (!prisma || typeof prisma !== 'object') {
    throw new Error('Database handle missing');
  }
  return new Proxy(prisma, {
    get(target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (prop.startsWith('$')) {
        throw new Error('Agent tools cannot run raw SQL or writes');
      }
      const model = target[prop];
      if (!model || typeof model !== 'object') return undefined;
      return new Proxy(model, {
        get(inner, method) {
          if (typeof method !== 'string' || !READS.has(method)) {
            throw new Error('Agent tools are read-only');
          }
          const fn = inner[method];
          if (typeof fn !== 'function') {
            throw new Error('Agent tools are read-only');
          }
          return fn.bind(inner);
        },
      });
    },
  });
}
