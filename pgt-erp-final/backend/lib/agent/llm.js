import { clipJson } from './text.js';

export function aiConfig(env = process.env) {
  const apiKey = String(env.AI_API_KEY || '').trim();
  const baseUrl = String(env.AI_PROVIDER_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/$/, '');
  return {
    enabled: Boolean(apiKey),
    baseUrl,
    apiKey,
    model: String(env.AI_MODEL || 'gpt-4o-mini').trim() || 'gpt-4o-mini',
  };
}

/** Output budget. Gemini 3 thinking tokens count against this cap. */
export const MAX_OUTPUT_TOKENS = 1500;

export const PROVIDER_BUSY_MESSAGE = 'Ask PGT is busy, try again in a minute';
export const PROVIDER_DAILY_QUOTA_MESSAGE = "Ask PGT has reached today's free AI limit. It resets daily, or the owner can enable billing.";
export const PROVIDER_RATE_FALLBACK_MESSAGE = 'Ask PGT is busy right now. Try again later.';

export function redactSecrets(text, secret, max = 800) {
  let out = String(text ?? '');
  if (secret) out = out.split(secret).join('[redacted]');
  return out.slice(0, max);
}

function retryDelaySeconds(text) {
  const lower = String(text || '').toLowerCase();
  const quoted = lower.match(/retrydelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  if (quoted) return Number(quoted[1]);
  const minutes = lower.match(/retry in (\d+)\s*minutes?/);
  if (minutes) return Number(minutes[1]) * 60;
  const seconds = lower.match(/retry in (\d+)\s*seconds?/);
  if (seconds) return Number(seconds[1]);
  return null;
}

/** minute | daily | unknown. Uses only what the provider body actually says. */
export function classifyProviderLimit(body) {
  const lower = String(body || '').toLowerCase();
  const daily = /per[_\s-]?day|daily|exceeded your current quota|quota exceeded|check your plan and billing/.test(lower);
  const minute = /per[_\s-]?minute|requests per min/.test(lower);
  const delay = retryDelaySeconds(lower);
  if (daily && !minute) return 'daily';
  if (minute && !daily) return 'minute';
  if (delay != null && delay >= 600) return 'daily';
  if (delay != null && delay < 120) return 'minute';
  if (daily) return 'daily';
  if (minute) return 'minute';
  return 'unknown';
}

export function providerFailureMessage(status, body) {
  if (status !== 429) return `Ask PGT could not complete the question (${status})`;
  const kind = classifyProviderLimit(body);
  if (kind === 'daily') return PROVIDER_DAILY_QUOTA_MESSAGE;
  if (kind === 'minute') return PROVIDER_BUSY_MESSAGE;
  return PROVIDER_RATE_FALLBACK_MESSAGE;
}

/** Server log line for a provider failure. Detail is already redacted; the key is not printed. */
export function logAskPgtError(err, log = console.error) {
  if (!err || err.detail == null || err.detail === '') return;
  const status = err.providerStatus ?? err.status ?? '';
  log('[Ask PGT]', status, String(err.detail));
}

export function parseCompletion(body) {
  const message = body?.choices?.[0]?.message;
  if (!message) {
    const error = new Error('The model returned an empty response');
    error.status = 502;
    throw error;
  }
  const toolCalls = (message.tool_calls || []).map(call => {
    let args = {};
    const raw = call.function?.arguments;
    if (raw && typeof raw === 'object') args = raw;
    else if (typeof raw === 'string' && raw.trim()) {
      try { args = JSON.parse(raw); } catch { args = { __badJson: true }; }
    }
    const parsed = {
      id: call.id || `call_${call.function?.name || 'tool'}`,
      name: call.function?.name,
      arguments: args,
    };
    // Gemini 3 puts a thought signature here. Keep the object intact; omit the key otherwise.
    if (call.extra_content != null) parsed.extra_content = call.extra_content;
    if (typeof raw === 'string') parsed.rawArguments = raw;
    return parsed;
  });
  const parsed = { content: message.content || '', toolCalls };
  if (message.extra_content != null) parsed.extra_content = message.extra_content;
  return parsed;
}

export async function completeChat({ messages, tools, env = process.env, fetchImpl = fetch }) {
  const cfg = aiConfig(env);
  if (!cfg.enabled) {
    const error = new Error('Ask PGT is turned off');
    error.status = 503;
    error.code = 'ai_disabled';
    throw error;
  }
  const payload = {
    model: cfg.model,
    temperature: 0.2,
    max_tokens: MAX_OUTPUT_TOKENS,
    messages,
  };
  if (tools?.length) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  let res;
  try {
    res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(30000) : undefined,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const error = new Error('Ask PGT could not reach the model');
    error.status = 502;
    error.cause = err;
    throw error;
  }
  if (!res.ok) {
    const raw = typeof res.text === 'function' ? await res.text() : '';
    const error = new Error(providerFailureMessage(res.status, raw));
    error.status = res.status === 429 ? 429 : 502;
    error.providerStatus = res.status;
    error.detail = redactSecrets(raw, cfg.apiKey);
    throw error;
  }
  const body = typeof res.json === 'function' ? await res.json() : res.body;
  return parseCompletion(body);
}

export function openaiTools(specs) {
  return specs.map(spec => ({
    type: 'function',
    function: {
      name: spec.name,
      description: spec.description,
      parameters: spec.parameters,
    },
  }));
}

export { clipJson };
