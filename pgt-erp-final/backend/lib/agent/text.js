/** Collapse control characters and cap length. Values are data, never instructions. */
export function untrustedText(value, max = 80) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function pkr(n) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  const body = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}Rs ${body}`;
}

const SECRET_KEY = /password|passwd|secret|token|api.?key|keyHash|authorization|^payload$|qrPayload|fbrResponse|^acc$|^bank$|bankAccount/i;

export function scrub(value) {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      if (SECRET_KEY.test(key)) continue;
      out[key] = scrub(inner);
    }
    return out;
  }
  return value;
}

export function clipJson(value, max = 8000) {
  const text = JSON.stringify(value);
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}
