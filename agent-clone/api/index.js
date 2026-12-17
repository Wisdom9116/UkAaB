'use strict';

// Clone — API routes. Exported as an Express app so both server.js (local)
// and @vercel/node (deployed) can serve it.
//
// Provider chain, in order:
//   1. OpenAI          — if a key is supplied (browser) or configured (server)
//   2. Free keyless    — a public OpenAI-compatible endpoint, no key needed
//   3. Demo            — canned stream, so the UI is never a dead end
// The first two are attempted in order; failures fall through, and the client is
// told through a `notice` event which provider actually answered.
const express = require('express');

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 8000;
const MAX_TOTAL_CHARS = 24000;
const MAX_BODY_BYTES = 256 * 1024;

const SYSTEM_PROMPT = [
  'You are Clone, a capable, friendly AI assistant running as a web app.',
  'Be direct and useful. Lead with the answer, then the detail.',
  'Format with Markdown when it genuinely helps: short paragraphs, tight lists, fenced code blocks with a language tag.',
  'Never invent facts, APIs, file paths or citations. If you are unsure, say so plainly.',
  'You cannot browse the web, run code, or touch the user\'s files unless a tool result says otherwise.',
  'You are an AI, not a person, and you should say so if asked.',
  'If asked which model powers you, say you are Clone, an AI assistant running on a hosted language model — do not guess or name a vendor or version.'
].join(' ');

// Read per request so tests (and operators) can flip env without a restart.
function envOr(name, fallback) {
  const value = process.env[name];
  return value === undefined ? fallback : value; // '' deliberately disables an endpoint
}

function config() {
  return {
    defaultModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    openaiEndpoint: `${(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`,
    freeEnabled: process.env.KEYLESS_FALLBACK === '1', // opt-in: public endpoints are rate-capped
    geminiEndpoint: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    freeEndpoint: envOr('KEYLESS_ENDPOINT', 'https://text.pollinations.ai/openai'),
    freeModel: process.env.KEYLESS_MODEL || 'openai',
    freeAltModel: envOr('KEYLESS_ALT_MODEL', 'mistral'),
    freeBackupEndpoint: envOr('KEYLESS_BACKUP_ENDPOINT', 'https://ai.hackclub.com/chat/completions'),
    freeTextEndpoint: envOr('KEYLESS_TEXT_ENDPOINT', 'https://text.pollinations.ai'),
    freeReferrer: process.env.KEYLESS_REFERRER || 'agent-clone',
    demo: process.env.DEMO_MODE === '1',
    rateMax: Number(process.env.RATE_LIMIT_MAX || 40)
  };
}

function appendReferrer(endpoint, referrer) {
  try {
    const url = new URL(endpoint);
    if (referrer) url.searchParams.set('referrer', referrer);
    return url.toString();
  } catch {
    return endpoint;
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: MAX_BODY_BYTES }));

// ---- helpers -------------------------------------------------------------

const rateBuckets = new Map();
const RATE_WINDOW_MS = 5 * 60 * 1000;

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) return forwarded.split(',')[0].trim();
  return req.ip || 'unknown';
}

function rateLimited(req, max) {
  const now = Date.now();
  const ip = clientIp(req);
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(ip, { count: 1, reset: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  if (rateBuckets.size > 5000) rateBuckets.clear();
  return bucket.count > max;
}

function resolveKey(req) {
  const supplied = req.headers['x-openai-key'];
  if (typeof supplied === 'string') {
    const key = supplied.trim();
    if (key.length > 8 && key.length < 250) return key;
  }
  const envKey = (process.env.OPENAI_API_KEY || '').trim();
  return envKey || null;
}

const PROVIDER_PRESETS = {
  groq: { label: 'Groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b' },
  cerebras: { label: 'Cerebras', endpoint: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama3.1-8b' },
  openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  mistral: { label: 'Mistral', endpoint: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest' }
};

// Keys are prefixed by whoever issued them. A gsk_… key can only be a Groq
// key, so sending it to api.openai.com is a guaranteed 401 — route it instead.
const KEY_PREFIXES = [
  { id: 'groq', pattern: /^gsk_[A-Za-z0-9]{8,}/ },
  { id: 'cerebras', pattern: /^csk-[A-Za-z0-9]{8,}/ },
  { id: 'openrouter', pattern: /^sk-or-v1-[A-Za-z0-9]{8,}/ }
];

function providerIdForKey(key) {
  const value = String(key || '').trim();
  if (!value) return null;
  for (const entry of KEY_PREFIXES) {
    if (entry.pattern.test(value)) return entry.id;
  }
  return null;
}

// Lets a deployment point a preset at a mirror (or a test stub) without
// changing the allowlist, since these URLs come from env, never from a request.
function presetEndpoint(id) {
  const preset = PROVIDER_PRESETS[id];
  if (!preset) return null;
  const override = String(process.env[`PROVIDER_ENDPOINT_${id.toUpperCase()}`] || '').trim();
  return override || preset.endpoint;
}

// Providers retire model IDs without warning, so no single default can be
// trusted forever. These are only preferences: whatever the key can actually
// see wins, discovered from the provider's own /models endpoint.
const MODEL_PREFERENCES = {
  groq: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b', 'qwen/qwen3-32b'],
  cerebras: ['llama3.1-8b', 'llama-3.3-70b', 'qwen-3-32b', 'gpt-oss-120b'],
  openrouter: ['meta-llama/llama-3.3-70b-instruct:free', 'deepseek/deepseek-chat-v3-0324:free', 'google/gemma-3-27b-it:free'],
  mistral: ['mistral-small-latest', 'open-mistral-nemo', 'mistral-large-latest']
};

const NON_CHAT_MODEL = /whisper|tts|embed|moderation|guard|rerank|dall-e|stable-diffusion|sdxl|flux|ocr|audio|speech|image|vision-ocr/i;

function modelsEndpointFor(endpoint) {
  const value = String(endpoint || '');
  if (!/\/chat\/completions\/?$/.test(value)) return '';
  return value.replace(/\/chat\/completions\/?$/, '/models');
}

const modelCache = new Map();
// Remembers the model that worked for a given endpoint+key, so a stale preset
// default only costs one extra round-trip per warm instance.
const workingModel = new Map();

function workingModelKey(provider) {
  // Keyed by the requested model too: an explicit model choice must never be
  // overridden by a substitution remembered for a different request.
  return `${provider.endpoint}|${String(provider.apiKey || '').slice(-8)}|${provider.model || ''}`;
}

// Reads the catalog a key can actually use. Returns [] on any failure — this is
// a best-effort repair, never a hard dependency.
async function listProviderModels({ endpoint, apiKey, signal, timeoutMs = 8000, cache = true }) {
  const url = modelsEndpointFor(endpoint);
  if (!url) return [];
  const cached = modelCache.get(url);
  if (cache && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.ids;

  const ctrl = new AbortController();
  const relay = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) return [];
    signal.addEventListener('abort', relay, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: ctrl.signal
    });
    if (!response.ok) return [];
    const body = await response.json().catch(() => null);
    const rows = body && (Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : null);
    if (!Array.isArray(rows)) return [];
    const ids = rows
      .map((row) => (typeof row === 'string' ? row : row && (row.id || row.name)))
      .filter((id) => typeof id === 'string' && id && !NON_CHAT_MODEL.test(id));
    if (ids.length) modelCache.set(url, { ids, at: Date.now() });
    return ids;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', relay);
  }
}

function pickModel(ids, providerId, avoid) {
  const usable = (ids || []).filter((id) => id !== avoid);
  for (const id of MODEL_PREFERENCES[providerId] || []) {
    if (usable.includes(id)) return id;
  }
  return usable[0] || null;
}

function isModelError(status, bodyText) {
  if (status === 404) return true;
  const { code, message } = parseUpstreamError(bodyText);
  const haystack = `${code} ${message}`.toLowerCase();
  return /model_not_found|model.*not.*exist|do not have access|not have access|unknown model|no such model|decommissioned|invalid model/.test(haystack);
}

const DEFAULT_PROVIDER_HOSTS = [
  'api.groq.com',
  'api.cerebras.ai',
  'openrouter.ai',
  'api.mistral.ai',
  'api.deepseek.com',
  'api.together.xyz',
  'api.openai.com'
];

function allowedProviderHosts() {
  const extra = String(process.env.CUSTOM_PROVIDER_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...DEFAULT_PROVIDER_HOSTS, ...extra]);
}

// A user-supplied endpoint must be https and on the allowlist — otherwise this
// becomes an open proxy into whatever network the function can reach.
function resolveCustomProvider(req) {
  const id = String(req.headers['x-provider'] || '').trim().toLowerCase();
  if (!id) return null;

  const apiKey = String(req.headers['x-provider-key'] || '').trim();
  if (apiKey.length < 8 || apiKey.length > 250) return null;

  const preset = PROVIDER_PRESETS[id];
  const endpoint = (preset ? presetEndpoint(id) : String(req.headers['x-provider-url'] || '').trim());

  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    return { error: 'That provider URL is not valid.', code: 'bad_provider_url' };
  }

  const host = parsed.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) {
    return { error: 'The provider URL must start with https://', code: 'bad_provider_url' };
  }

  if (!allowedProviderHosts().has(host)) {
    return { error: `Host "${host}" is not on the allowlist. Add it to CUSTOM_PROVIDER_HOSTS to permit it.`, code: 'provider_host_blocked' };
  }

  const requestedModel = sanitizeModel(req.headers['x-provider-model'], '');
  return {
    id,
    label: preset ? preset.label : host,
    endpoint,
    apiKey,
    model: requestedModel || (preset ? preset.model : '')
  };
}

function resolveGeminiKey(req) {
  const supplied = req.headers['x-gemini-key'];
  if (typeof supplied === 'string') {
    const key = supplied.trim();
    if (key.length > 8 && key.length < 250) return key;
  }
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  return envKey || null;
}

function sanitizeModel(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const model = value.trim();
  if (!/^[A-Za-z0-9._:-]{2,64}$/.test(model)) return fallback;
  return model;
}

function buildMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: 'Send at least one message.', code: 'bad_messages' };
  }
  if (raw.length > MAX_MESSAGES) {
    return { error: `Too many messages in one request (max ${MAX_MESSAGES}).`, code: 'too_many_messages' };
  }

  const clean = [];
  let total = 0;

  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      return { error: 'Every message needs a role and content.', code: 'bad_messages' };
    }
    const role = item.role;
    if (role !== 'user' && role !== 'assistant') {
      return { error: 'Message role must be "user" or "assistant".', code: 'bad_role' };
    }
    if (typeof item.content !== 'string') {
      return { error: 'Message content must be text.', code: 'bad_content' };
    }
    const content = item.content.trim();
    if (!content) continue;
    if (content.length > MAX_MESSAGE_CHARS) {
      return { error: `A single message is too long (max ${MAX_MESSAGE_CHARS} characters).`, code: 'message_too_long' };
    }
    total += content.length;
    if (total > MAX_TOTAL_CHARS) {
      return { error: 'This conversation is too long — start a new chat to continue.', code: 'conversation_too_long' };
    }
    clean.push({ role, content });
  }

  if (!clean.length) return { error: 'Send a non-empty message.', code: 'bad_messages' };
  if (clean[clean.length - 1].role !== 'user') {
    return { error: 'The last message must come from the user.', code: 'bad_messages' };
  }
  return { messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...clean] };
}

function parseUpstreamError(bodyText) {
  try {
    const parsed = JSON.parse(bodyText || '{}');
    const err = (parsed && parsed.error) || {};
    return {
      code: String(err.code || err.type || '').toLowerCase(),
      message: String(err.message || '').trim()
    };
  } catch {
    return { code: '', message: String(bodyText || '').slice(0, 300).trim() };
  }
}

function upstreamErrorMessage(status, bodyText, retryAfterHeader) {
  const { code, message } = parseUpstreamError(bodyText);
  const haystack = `${code} ${message}`.toLowerCase();

  if (status === 401 || status === 403 || /api key not valid|api_key_invalid|invalid api key/.test(haystack)) {
    return {
      status: 401,
      retryable: false,
      code: 'bad_key',
      body: { error: `The API key was rejected${message ? `: ${message}` : '.'}`, code: 'bad_key' }
    };
  }

  if (status === 429 && /insufficient_quota|exceeded your current quota|no credits|billing/.test(haystack)) {
    return {
      status: 429,
      retryable: false,
      code: 'insufficient_quota',
      body: {
        error: `That API key has no credit left${message ? `: ${message}` : '.'} Add billing at https://platform.openai.com/account/billing, or clear the key in Settings to keep using the free model.`,
        code: 'insufficient_quota'
      }
    };
  }

  if (status === 429) {
    const wait = Number(retryAfterHeader);
    const hint = Number.isFinite(wait) && wait > 0 ? ` Retry in about ${Math.ceil(wait)}s.` : ' Try again in a moment.';
    return {
      status: 429,
      retryable: true,
      code: 'openai_rate_limited',
      body: { error: `The model provider is rate limiting right now.${hint}${message ? ` (${message})` : ''}`, code: 'openai_rate_limited' }
    };
  }

  if (status === 404 || isModelError(status, bodyText)) {
    return {
      status: 502,
      retryable: false,
      code: 'model_not_found',
      body: {
        error: `That model ID does not exist or is not enabled for this key${message ? ` (${message})` : ''}. Pick another one in Settings.`,
        code: 'model_not_found'
      }
    };
  }

  return {
    status: 502,
    retryable: status >= 500,
    code: 'upstream_error',
    body: {
      error: `The model provider returned an error (HTTP ${status})${message ? `: ${message}` : '.'}`,
      code: 'upstream_error'
    }
  };
}

// One completion request, with retries for transient rate limits when asked.
function withTimeout(signal, ms) {
  if (!ms) return signal;
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  return AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal;
}

async function attemptCompletion({ endpoint, apiKey, model, messages, signal, attempts, timeoutMs }) {
  const payload = { messages, stream: true, temperature: 0.7 };
  if (model) payload.model = model;
  const body = JSON.stringify(payload);
  let last = { ok: false, status: 502, bodyText: '', retryAfter: null };

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response;
    try {
      const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      response = await fetch(endpoint, { method: 'POST', headers, body, signal: withTimeout(signal, timeoutMs || 60000) });
    } catch (err) {
      if (signal && signal.aborted) return { ok: false, aborted: true, status: 499, bodyText: '', retryAfter: null };
      last = { ok: false, status: 504, bodyText: 'The model provider did not respond in time.', retryAfter: null };
      if (attempt >= attempts) return last;
      await sleep(400 * attempt, signal);
      continue;
    }

    if (response.ok) return { ok: true, response };

    const bodyText = await response.text().catch(() => '');
    const retryAfter = response.headers.get('retry-after');
    last = { ok: false, status: response.status, bodyText, retryAfter };

    const mapped = upstreamErrorMessage(response.status, bodyText, retryAfter);
    const worthRetrying = response.status === 429 && mapped.retryable;
    if (!worthRetrying || attempt >= attempts) return last;

    const wait = Number(retryAfter);
    const delay = Number.isFinite(wait) && wait > 0 ? Math.min(wait * 1000, 4000) : Math.min(600 * attempt, 2000);
    if (signal && signal.aborted) return { ok: false, aborted: true, status: 499, bodyText, retryAfter };
    await sleep(delay, signal);
  }
  return last;
}

// Last-resort free path: some endpoints answer plain text over GET.
async function attemptPlainText({ endpoint, prompt, signal, timeoutMs }) {
  try {
    const url = `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(prompt.slice(0, 1500))}`;
    const response = await fetch(url, {
      headers: { Accept: 'text/plain' },
      signal: withTimeout(signal, timeoutMs || 25000)
    });
    if (!response.ok) return { ok: false, status: response.status, bodyText: await response.text().catch(() => '') };
    const text = (await response.text()).trim();
    if (!text || /^</.test(text)) return { ok: false, status: 502, bodyText: 'Empty response.' };
    return { ok: true, text };
  } catch {
    if (signal && signal.aborted) return { ok: false, aborted: true, status: 499 };
    return { ok: false, status: 504, bodyText: 'No response.' };
  }
}

function geminiContents(messages) {
  // messages[0] is the system prompt
  const system = messages[0] && messages[0].role === 'system' ? messages[0].content : '';
  const rest = system ? messages.slice(1) : messages;
  return {
    system,
    contents: rest.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }))
  };
}

async function attemptGemini({ endpoint, apiKey, model, messages, signal, timeoutMs }) {
  const { system, contents } = geminiContents(messages);
  const url = `${endpoint}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
  const payload = { contents };
  if (system) payload.systemInstruction = { parts: [{ text: system }] };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      signal: withTimeout(signal, timeoutMs || 60000)
    });
    if (response.ok) return { ok: true, response };
    const bodyText = await response.text().catch(() => '');
    return { ok: false, status: response.status, bodyText };
  } catch {
    if (signal && signal.aborted) return { ok: false, aborted: true, status: 499 };
    return { ok: false, status: 504, bodyText: 'Google did not respond in time.' };
  }
}

async function streamGemini(res, upstream, { model, notices, signal }) {
  writeStreamHead(res);
  const send = (payload) => { if (!res.writableEnded) res.write(frame(payload)); };
  for (const notice of notices || []) send({ type: 'notice', text: notice });

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;

        let parsed;
        try { parsed = JSON.parse(data); } catch { continue; }
        const parts = parsed.candidates && parsed.candidates[0] && parsed.candidates[0].content && parsed.candidates[0].content.parts;
        const text = Array.isArray(parts) ? parts.map((p) => (p && p.text) || '').join('') : '';
        if (text) {
          full += text;
          send({ type: 'delta', text });
        }
      }
    }
  } catch {
    if (!(signal && signal.aborted)) {
      send({ type: 'error', error: 'The stream broke off mid-answer. Tap Retry.', code: 'stream_interrupted' });
    }
  }

  if (!full && !(signal && signal.aborted)) {
    send({ type: 'error', error: 'Gemini returned an empty answer. Tap Retry.', code: 'empty_answer' });
  }
  send({ type: 'done', model, provider: 'gemini' });
  if (!res.writableEnded) res.end();
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

function writeStreamHead(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
}

function frame(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

// Streams an OpenAI-compatible response (SSE or plain JSON) to the client.
async function streamUpstream(res, upstream, { model, provider, notices, signal }) {
  writeStreamHead(res);
  const send = (payload) => { if (!res.writableEnded) res.write(frame(payload)); };
  for (const notice of notices || []) send({ type: 'notice', text: notice });

  const contentType = String(upstream.headers.get('content-type') || '');
  let full = '';

  if (!/event-stream/.test(contentType)) {
    // Some endpoints ignore stream:true and answer with a single JSON body.
    const raw = await upstream.text().catch(() => '');
    let text = raw;
    try {
      const parsed = JSON.parse(raw);
      text = (parsed.choices && parsed.choices[0] && parsed.choices[0].message && parsed.choices[0].message.content) || '';
    } catch { /* plain text body */ }
    if (text) {
      full = text;
      send({ type: 'delta', text });
    }
    send({ type: 'done', model, provider });
    return res.end();
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (!finished) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;

        const data = line.slice(5).trim();
        if (data === '[DONE]') { finished = true; break; }

        let parsed;
        try { parsed = JSON.parse(data); } catch { continue; }
        const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
        const text = delta && typeof delta.content === 'string' ? delta.content : '';
        if (text) {
          full += text;
          send({ type: 'delta', text });
        }
      }
    }
  } catch {
    if (!(signal && signal.aborted)) {
      send({ type: 'error', error: 'The stream broke off mid-answer. Tap Retry.', code: 'stream_interrupted' });
    }
  }

  if (!full && !(signal && signal.aborted)) {
    send({ type: 'error', error: 'The model returned an empty answer. Tap Retry or rephrase.', code: 'empty_answer' });
  }
  send({ type: 'done', model, provider });
  if (!res.writableEnded) res.end();
}

function streamPlain(res, text, { model, provider, notices, signal }) {
  writeStreamHead(res);
  const send = (payload) => { if (!res.writableEnded) res.write(frame(payload)); };
  for (const notice of notices || []) send({ type: 'notice', text: notice });
  if (signal && signal.aborted) return res.end();

  // Chunk it so the UI still feels live.
  const chunks = text.match(/[\s\S]{1,60}/g) || [text];
  for (const chunk of chunks) send({ type: 'delta', text: chunk });
  send({ type: 'done', model, provider });
  res.end();
}

function demoAnswer() {
  return [
    '**Not a real answer** — no model could be reached just now.',
    '',
    'Tap **↻ Retry** in a moment and I will try the models again.'
  ].join('\n');
}

function streamDemo(res, messages, model, notices) {
  writeStreamHead(res);
  const send = (payload) => { if (!res.writableEnded) res.write(frame(payload)); };
  for (const notice of notices || []) send({ type: 'notice', text: notice });

  const tokens = (demoAnswer().match(/\s*\S+/g) || []);
  let i = 0;
  const timer = setInterval(() => {
    if (res.writableEnded) { clearInterval(timer); return; }
    if (i >= tokens.length) {
      clearInterval(timer);
      send({ type: 'done', model, provider: 'demo' });
      res.end();
      return;
    }
    send({ type: 'delta', text: tokens[i] });
    i += 1;
  }, 18);
  res.on('close', () => clearInterval(timer));
}

// ---- routes --------------------------------------------------------------

app.get('/api/health', (req, res) => {
  const cfg = config();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    model: cfg.defaultModel,
    configured: Boolean((process.env.OPENAI_API_KEY || '').trim()),
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    geminiModel: cfg.geminiModel,
    freeModel: cfg.freeEnabled ? cfg.freeModel : null,
    providers: Object.entries(PROVIDER_PRESETS).map(([id, p]) => ({ id, label: p.label, model: p.model })),
    freeProviders: cfg.freeEnabled ? [cfg.freeEndpoint, cfg.freeBackupEndpoint, cfg.freeTextEndpoint].filter(Boolean).length : 0,
    demo: cfg.demo,
    maxMessageChars: MAX_MESSAGE_CHARS,
    maxMessages: MAX_MESSAGES
  });
});

app.get('/api/models', async (req, res) => {
  const cfg = config();
  if (rateLimited(req, cfg.rateMax)) {
    return res.status(429).json({ error: 'Too many requests. Take a breath and try again in a few minutes.', code: 'rate_limited' });
  }
  const custom = resolveCustomProvider(req);
  if (custom && custom.error) return res.status(400).json({ error: custom.error, code: custom.code });
  if (!custom) return res.status(400).json({ error: 'Pick a provider and paste its key first.', code: 'no_provider' });

  const models = await listProviderModels({ endpoint: custom.endpoint, apiKey: custom.apiKey, cache: false });
  if (!models.length) {
    return res.status(502).json({ error: 'That key did not return a model list. Check the key and provider.', code: 'no_models' });
  }
  return res.json({ ok: true, provider: custom.id, models });
});

app.post('/api/chat', async (req, res) => {
  const cfg = config();
  if (rateLimited(req, cfg.rateMax)) {
    return res.status(429).json({ error: 'Too many requests. Take a breath and try again in a few minutes.', code: 'rate_limited' });
  }

  const { messages, error, code } = buildMessages(req.body && req.body.messages);
  if (error) return res.status(400).json({ error, code });

  const model = sanitizeModel(req.body && req.body.model, cfg.defaultModel);
  const apiKey = resolveKey(req);
  const geminiKey = resolveGeminiKey(req);
  const geminiModel = sanitizeModel(req.body && req.body.geminiModel, cfg.geminiModel);
  const askedModel = req.body && typeof req.body.model === 'string' && req.body.model.trim() ? model : cfg.defaultModel;

  const chain = [];
  const keyedProvider = apiKey ? providerIdForKey(apiKey) : null;
  if (apiKey && !keyedProvider) {
    chain.push({ name: 'openai', kind: 'completion', label: 'OpenAI', endpoint: cfg.openaiEndpoint, apiKey, model: askedModel, attempts: 3, timeoutMs: 60000 });
  }
  if (apiKey && keyedProvider) {
    // The key names its own provider, so use it there instead of failing at OpenAI.
    chain.push({
      name: keyedProvider, kind: 'completion', label: PROVIDER_PRESETS[keyedProvider].label,
      endpoint: presetEndpoint(keyedProvider), apiKey,
      model: PROVIDER_PRESETS[keyedProvider].model, attempts: 2, timeoutMs: 45000
    });
  }
  const custom = resolveCustomProvider(req);
  if (custom && custom.error) {
    return res.status(400).json({ error: custom.error, code: custom.code });
  }
  if (custom) {
    chain.push({
      name: 'custom', kind: 'completion', label: custom.label,
      endpoint: custom.endpoint, apiKey: custom.apiKey,
      model: custom.model || null, attempts: 2, timeoutMs: 45000
    });
  }
  // An explicitly chosen provider outranks a browser Gemini key left over from
  // an earlier session — otherwise picking Groq still answers with Gemini.
  if (geminiKey) {
    chain.push({ name: 'gemini', kind: 'gemini', label: 'Gemini', apiKey: geminiKey, model: geminiModel, endpoint: cfg.geminiEndpoint });
  }
  if (cfg.freeEnabled) {
    if (cfg.freeEndpoint) {
      chain.push({
        name: 'free', kind: 'completion', label: 'free model',
        endpoint: appendReferrer(cfg.freeEndpoint, cfg.freeReferrer),
        apiKey: null, model: cfg.freeModel, attempts: 1, timeoutMs: 12000
      });
    }
    if (cfg.freeEndpoint && cfg.freeAltModel && cfg.freeAltModel !== cfg.freeModel) {
      chain.push({
        name: 'free-alt', kind: 'completion', label: 'free model',
        endpoint: appendReferrer(cfg.freeEndpoint, cfg.freeReferrer),
        apiKey: null, model: cfg.freeAltModel, attempts: 1, timeoutMs: 10000
      });
    }
    if (cfg.freeBackupEndpoint) {
      chain.push({
        name: 'free-backup', kind: 'completion', label: 'backup free model',
        endpoint: cfg.freeBackupEndpoint, apiKey: null, model: null, attempts: 1, timeoutMs: 10000
      });
    }
    if (cfg.freeTextEndpoint) {
      chain.push({ name: 'free-text', kind: 'text', label: 'free model', endpoint: cfg.freeTextEndpoint, timeoutMs: 8000 });
    }
  }
  if (cfg.demo) chain.push({ name: 'demo', kind: 'demo', label: 'demo' });

  if (!chain.length) {
    return res.status(401).json({
      error: 'No model connected. Add a free Google Gemini key (aistudio.google.com/apikey) or an OpenAI key in Settings.',
      code: 'no_key'
    });
  }

  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });

  const notices = [];
  const failures = [];
  const deadline = Date.now() + Number(process.env.FREE_CHAIN_BUDGET_MS || 22000);

  for (const provider of chain) {
    const isFree = provider.kind === 'text' || (provider.kind === 'completion' && provider.name !== 'openai');
    if (isFree && Date.now() > deadline) {
      failures.push({ label: provider.label, status: 504, code: 'upstream_timeout', message: 'The free model was too slow to respond.' });
      continue;
    }
    if (provider.kind === 'demo') {
      if (!notices.length) notices.push('No model is reachable right now — showing a canned demo answer.');
      return streamDemo(res, messages, model, notices);
    }

    if (provider.kind === 'text') {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const result = await attemptPlainText({
        endpoint: provider.endpoint,
        prompt: lastUser ? lastUser.content : 'Hello',
        signal: controller.signal,
        timeoutMs: provider.timeoutMs
      });
      if (result.aborted) {
        if (!res.headersSent) res.status(499).end();
        return;
      }
      if (result.ok) {
        return streamPlain(res, result.text, { model, provider: provider.name, notices, signal: controller.signal });
      }
      failures.push({ label: provider.label, status: result.status || 502, code: 'upstream_error', message: 'The free model did not answer.' });
      continue;
    }

    if (provider.kind === 'gemini') {
      const gres = await attemptGemini({
        endpoint: provider.endpoint,
        apiKey: provider.apiKey,
        model: provider.model,
        messages,
        signal: controller.signal,
        timeoutMs: 60000
      });
      if (gres.aborted) {
        if (!res.headersSent) res.status(499).end();
        return;
      }
      if (gres.ok) {
        return streamGemini(res, gres.response, { model: provider.model, notices, signal: controller.signal });
      }
      const mappedG = upstreamErrorMessage(gres.status, gres.bodyText, null);
      failures.push({ label: provider.label, status: mappedG.status, code: mappedG.code, message: mappedG.body.error });
      if (provider.name === 'gemini' && (cfg.freeEnabled || cfg.demo)) {
        notices.push('Gemini did not answer — trying the free model instead.');
      }
      continue;
    }

    const startModel = workingModel.get(workingModelKey(provider)) || provider.model;
    let result = await attemptCompletion({
      endpoint: provider.endpoint,
      apiKey: provider.apiKey,
      model: startModel,
      messages,
      signal: controller.signal,
      attempts: provider.attempts,
      timeoutMs: provider.timeoutMs
    });

    if (result.aborted) {
      if (!res.headersSent) res.status(499).end();
      return;
    }

    // The key may simply not have the model we guessed — ask the provider what
    // it does offer and try again, instead of failing with "pick another model".
    let usedModel = startModel;
    if (!result.ok && isModelError(result.status, result.bodyText)) {
      const available = await listProviderModels({
        endpoint: provider.endpoint,
        apiKey: provider.apiKey,
        signal: controller.signal
      });
      provider.availableModels = available;
      const retryModel = pickModel(available, provider.name, startModel);
      if (retryModel) {
        result = await attemptCompletion({
          endpoint: provider.endpoint,
          apiKey: provider.apiKey,
          model: retryModel,
          messages,
          signal: controller.signal,
          attempts: 1,
          timeoutMs: provider.timeoutMs
        });
        if (result.ok) usedModel = retryModel;
        if (result.aborted) {
          if (!res.headersSent) res.status(499).end();
          return;
        }
      }
    }

    if (result.ok) {
      if (usedModel) workingModel.set(workingModelKey(provider), usedModel);
      return streamUpstream(res, result.response, {
        model: usedModel || cfg.freeModel,
        provider: provider.name,
        notices: controller.signal.aborted ? [] : notices,
        signal: controller.signal
      });
    }

    const mapped = upstreamErrorMessage(result.status, result.bodyText, result.retryAfter);
    if (mapped.code === 'model_not_found' && Array.isArray(provider.availableModels) && provider.availableModels.length) {
      mapped.body.error = `This key can use: ${provider.availableModels.slice(0, 6).join(', ')}. Pick one in Settings, or leave Model override empty to let the app choose.`;
      mapped.status = 502;
    }
    failures.push({ label: provider.label, status: mapped.status, code: mapped.code, message: mapped.body.error });

    if (provider.name === 'openai' && !keyedProvider && (geminiKey || cfg.freeEnabled || cfg.demo)) {
      const reason = mapped.code === 'insufficient_quota'
        ? 'Your OpenAI key has no credit'
        : mapped.code === 'bad_key'
          ? 'Your OpenAI key was rejected'
          : 'OpenAI did not respond properly';
      notices.push(`${reason} — answered with ${geminiKey ? 'Gemini' : 'the free model'} instead.`);
    }
  }

  const primary = failures[0];
  if (!primary) {
    return res.status(502).json({ error: 'No model provider could answer. Tap Retry.', code: 'no_provider' });
  }
  const message = failures.length > 1
    ? failures.map((f) => `${f.label}: ${f.message}`).join(' ')
    : primary.message;
  return res.status(primary.status).json({ error: message, code: primary.code });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', code: 'not_found' });
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.end();
  const status = err && err.status === 413 ? 413 : 400;
  res.status(status).json({ error: 'Malformed request body.', code: 'bad_request' });
});

module.exports = app;
