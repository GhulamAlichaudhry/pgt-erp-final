/** List paging. Omitting limit keeps the full result so older callers stay correct. */
export function pageParams(query = {}) {
  const all = query.all === '1' || query.all === 'true';
  if (all || query.limit == null || query.limit === '') {
    return { all: true, limit: null, offset: 0 };
  }
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  const offset = Math.max(0, parseInt(query.offset, 10) || 0);
  return { all: false, limit, offset };
}
