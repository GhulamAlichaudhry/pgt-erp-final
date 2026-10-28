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

export function redactSecrets(text, secret) {
  let out = String(text ?? '');
  if (secret) out = out.split(secret).join('[redacted]');
  return out.slice(0, 300);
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
    const error = new Error(
      res.status === 429
        ? PROVIDER_BUSY_MESSAGE
        : `Ask PGT could not complete the question (${res.status})`,
    );
    error.status = res.status === 429 ? 429 : 502;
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
