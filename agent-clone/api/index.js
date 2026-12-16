'use strict';

// Clone — API routes. Exported as an Express app so both server.js (local)
// and @vercel/node (deployed) can serve it.
const express = require('express');

const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const OPENAI_BASE = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 8000;
const MAX_TOTAL_CHARS = 24000;
const MAX_BODY_BYTES = 256 * 1024;
const RATE_MAX = Number(process.env.RATE_LIMIT_MAX || 40);
// DEMO_MODE serves a canned stream when no key is available, so the app is
// usable (and previewable) before OPENAI_API_KEY is set. Any supplied key
// takes priority and goes to the real provider.
const DEMO_MODE = process.env.DEMO_MODE === '1';
const RATE_WINDOW_MS = 5 * 60 * 1000;

const SYSTEM_PROMPT = [
  'You are Clone, a capable, friendly AI assistant running as a web app.',
  'Be direct and useful. Lead with the answer, then the detail.',
  'Format with Markdown when it genuinely helps: short paragraphs, tight lists, fenced code blocks with a language tag.',
  'Never invent facts, APIs, file paths or citations. If you are unsure, say so plainly.',
  'You cannot browse the web, run code, or touch the user\'s files unless a tool result says otherwise.',
  'You are an AI, not a person, and you should say so if asked.',
  'If asked which model powers you, say you are Clone, an AI assistant running on a hosted language model — do not guess or name a vendor or version.'
].join(' ');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: MAX_BODY_BYTES }));

// ---- helpers -------------------------------------------------------------

const rateBuckets = new Map();

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) return forwarded.split(',')[0].trim();
  return req.ip || 'unknown';
}

function rateLimited(req) {
  const now = Date.now();
  const ip = clientIp(req);
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(ip, { count: 1, reset: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  if (rateBuckets.size > 5000) rateBuckets.clear(); // cheap memory guard
  return bucket.count > RATE_MAX;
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

function sanitizeModel(value) {
  if (typeof value !== 'string') return DEFAULT_MODEL;
  const model = value.trim();
  if (!/^[A-Za-z0-9._:-]{2,64}$/.test(model)) return DEFAULT_MODEL;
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
  return {
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...clean]
  };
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

  if (status === 401 || status === 403) {
    return {
      status: 401,
      retryable: false,
      body: {
        error: `OpenAI rejected this API key${message ? `: ${message}` : '.'} Open the key page, make sure it is active and copied in full, then update it in Settings.`,
        code: 'bad_key'
      }
    };
  }

  if (status === 429 && /insufficient_quota|exceeded your current quota|billing|no credit/.test(haystack)) {
    return {
      status: 429,
      retryable: false,
      body: {
        error: 'This OpenAI key is out of quota — the account behind it has no credits left. ' +
          'Add credit or a payment method at https://platform.openai.com/account/billing, then tap Retry. ' +
          (message ? `OpenAI said: ${message}` : ''),
        code: 'insufficient_quota'
      }
    };
  }

  if (status === 429) {
    const wait = Number(retryAfterHeader);
    const hint = Number.isFinite(wait) && wait > 0 ? ` Retry in about ${Math.ceil(wait)}s.` : ' Wait a few seconds, then tap Retry.';
    return {
      status: 429,
      retryable: true,
      body: {
        error: `OpenAI is rate limiting this key right now — nothing is wrong with the app.${hint}` +
          (message ? ` (${message})` : ''),
        code: 'openai_rate_limited'
      }
    };
  }

  if (status === 404) {
    return {
      status: 502,
      retryable: false,
      body: {
        error: `That model ID does not exist or is not enabled for this key${message ? ` (${message})` : ''}. Pick a different model in Settings.`,
        code: 'model_not_found'
      }
    };
  }

  return {
    status: 502,
    retryable: status >= 500,
    body: {
      error: `The model provider returned an error (HTTP ${status})${message ? `: ${message}` : '.'}`,
      code: 'upstream_error'
    }
  };
}

function demoAnswer(messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const asked = (lastUser && lastUser.content ? lastUser.content : 'something').replace(/\s+/g, ' ').slice(0, 180);
  return [
    '**Demo mode** is on, so this answer is canned — but the whole app is real: streaming, saving, Markdown, all of it.',
    '',
    `You asked: *"${asked}"*`,
    '',
    'To get genuine answers, do one of these:',
    '- Add `OPENAI_API_KEY` to the server environment (or `.env`) and restart',
    '- Paste your own key in **Settings** — it stays in your browser',
    '',
    '```bash',
    'OPENAI_API_KEY=sk-... npm start',
    '```',
    '',
    'Once a key is present I will answer with the model you pick.'
  ].join('\n');
}

function streamDemo(res, messages, model) {
  const answer = demoAnswer(messages);
  const tokens = answer.match(/\s+\S+|\S+/g) || [];

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let i = 0;
  const timer = setInterval(() => {
    if (res.writableEnded) {
      clearInterval(timer);
      return;
    }
    if (i >= tokens.length) {
      clearInterval(timer);
      res.write(`data: ${JSON.stringify({ type: 'done', model, demo: true })}\n\n`);
      res.end();
      return;
    }
    res.write(`data: ${JSON.stringify({ type: 'delta', text: tokens[i] })}\n\n`);
    i += 1;
  }, 18);

  res.on('close', () => clearInterval(timer));
}

// ---- routes --------------------------------------------------------------

app.get('/api/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    model: DEFAULT_MODEL,
    configured: Boolean((process.env.OPENAI_API_KEY || '').trim()),
    demo: DEMO_MODE,
    maxMessageChars: MAX_MESSAGE_CHARS,
    maxMessages: MAX_MESSAGES
  });
});

app.post('/api/chat', async (req, res) => {
  if (rateLimited(req)) {
    return res.status(429).json({ error: 'Too many requests. Take a breath and try again in a few minutes.', code: 'rate_limited' });
  }

  const { messages, error, code } = buildMessages(req.body && req.body.messages);
  if (error) return res.status(400).json({ error, code });

  const model = sanitizeModel(req.body && req.body.model);
  const apiKey = resolveKey(req);
  if (!apiKey) {
    if (DEMO_MODE) return streamDemo(res, messages, model);
    return res.status(401).json({
      error: 'No API key configured. Add OPENAI_API_KEY on the server, or paste a key in Settings.',
      code: 'no_key'
    });
  }

  const controller = new AbortController();
  // Abort the upstream request only if the client goes away mid-stream.
  // (req 'close' fires as soon as the request body is read — too early here.)
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  const requestBody = JSON.stringify({ model, messages, stream: true, temperature: 0.7 });
  const MAX_ATTEMPTS = 3;
  let upstream;
  let upstreamBody = '';

  try {
    for (let attempt = 1; ; attempt += 1) {
      upstream = await fetch(`${OPENAI_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: requestBody,
        signal: controller.signal
      });

      if (upstream.ok || attempt >= MAX_ATTEMPTS) break;

      // Read the error once, so we can tell "out of quota" (final) from a
      // transient rate limit (worth one more try) before streaming starts.
      upstreamBody = await upstream.text().catch(() => '');
      const info = upstreamErrorMessage(upstream.status, upstreamBody, upstream.headers.get('retry-after'));
      if (upstream.status !== 429 || !info.retryable) break;

      const retryAfter = Number(upstream.headers.get('retry-after'));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 4000)
        : Math.min(600 * attempt, 2000);
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (controller.signal.aborted) break;
    }
  } catch (err) {
    if (controller.signal.aborted) {
      if (!res.headersSent) res.status(499).end();
      return;
    }
    return res.status(502).json({ error: 'Could not reach the model provider. Check your network and try again.', code: 'upstream_unreachable' });
  }

  if (!upstream.ok) {
    if (!upstreamBody) upstreamBody = await upstream.text().catch(() => '');
    const mapped = upstreamErrorMessage(upstream.status, upstreamBody, upstream.headers.get('retry-after'));
    if (controller.signal.aborted) {
      if (!res.headersSent) res.status(499).end();
      return;
    }
    return res.status(mapped.status).json(mapped.body);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const send = (payload) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  let done = false;

  try {
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;

        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          done = true;
          break;
        }

        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          continue;
        }

        const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
        const text = delta && typeof delta.content === 'string' ? delta.content : '';
        if (text) {
          full += text;
          send({ type: 'delta', text });
        }
      }
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      send({ type: 'error', error: 'The stream broke off mid-answer. Try again.', code: 'stream_interrupted' });
    }
  } finally {
    if (!full && !controller.signal.aborted) {
      send({ type: 'error', error: 'The model returned an empty answer. Try rephrasing.', code: 'empty_answer' });
    }
    send({ type: 'done', model });
    if (!res.writableEnded) res.end();
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', code: 'not_found' });
});

// JSON parse / body-size failures land here.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.end();
  const status = err && err.status === 413 ? 413 : 400;
  res.status(status).json({ error: 'Malformed request body.', code: 'bad_request' });
});

module.exports = app;
