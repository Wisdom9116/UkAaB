'use strict';

// Second probe: alternatives to pollinations (which is capped at 1 reply / 45s
// per network). Prints one PROBE line per case so the result can be read from
// the branch. Always exits 0.

const MESSAGES = [{ role: 'user', content: 'Reply with exactly: PROBE OK' }];
const out = [];
function log(line) {
  console.log(line);
  out.push(line);
}
function oneLine(text, limit = 300) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}
async function readSome(res, ms = 9000) {
  const ct = res.headers.get('content-type') || '';
  if (!res.body || !/event-stream|text\/plain/.test(ct)) return oneLine(await res.text());
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let acc = '';
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const { done, value } = await reader.read();
    if (done) break;
    acc += dec.decode(value, { stream: true });
    if (acc.length > 500) break;
  }
  try { reader.cancel(); } catch { /* ignore */ }
  return oneLine(acc);
}

async function timed(label, fn) {
  const start = Date.now();
  try {
    const detail = await fn();
    log(`PROBE | ${label} | OK | ${Date.now() - start}ms | ${detail}`);
  } catch (err) {
    const code = (err && err.cause && err.cause.code) || (err && err.name) || 'error';
    log(`PROBE | ${label} | FAIL | ${Date.now() - start}ms | ${code} | ${oneLine(err && err.message)}`);
  }
}

(async () => {
  // 1. pollinations: omit the model entirely (the alias resolution was the 400s)
  await timed('pollinations default (no model)', async () => {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: MESSAGES, stream: false }),
      signal: AbortSignal.timeout(25000)
    });
    return `HTTP ${res.status} | ${await readSome(res)}`;
  });

  // 2. DuckDuckGo chat: anonymous token then chat
  let vqd = null;
  await timed('duckduckgo status', async () => {
    const res = await fetch('https://duckduckgo.com/duckchat/v1/status', {
      method: 'GET',
      headers: { 'x-vqd-accept': '1', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000)
    });
    vqd = res.headers.get('x-vqd-4');
    return `HTTP ${res.status} | vqd=${vqd ? 'yes(len ' + vqd.length + ')' : 'missing'} | ${await readSome(res, 2000)}`;
  });

  await timed('duckduckgo chat', async () => {
    if (!vqd) throw new Error('no vqd token');
    const res = await fetch('https://duckduckgo.com/duckchat/v1/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vqd-4': vqd,
        Accept: 'text/event-stream',
        'User-Agent': 'Mozilla/5.0'
      },
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: MESSAGES }),
      signal: AbortSignal.timeout(25000)
    });
    return `HTTP ${res.status} | ct=${res.headers.get('content-type')} | ${await readSome(res)}`;
  });

  // 3. Cloudflare workers-ai playground (keyless, used by their web playground)
  await timed('cloudflare playground llama', async () => {
    const res = await fetch('https://playground.ai.cloudflare.com/api/inference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        model: '@cf/meta/llama-3.1-8b-instruct',
        messages: MESSAGES,
        max_tokens: 64,
        stream: true
      }),
      signal: AbortSignal.timeout(25000)
    });
    return `HTTP ${res.status} | ct=${res.headers.get('content-type')} | ${await readSome(res)}`;
  });

  // 4. pollinations models: which are anonymous-tier
  await timed('pollinations anonymous models', async () => {
    const res = await fetch('https://text.pollinations.ai/models', { signal: AbortSignal.timeout(15000) });
    const body = await res.text();
    let names = [];
    try {
      const list = JSON.parse(body);
      names = list.filter((m) => m.tier === 'anonymous').map((m) => m.name);
    } catch { /* ignore */ }
    return `HTTP ${res.status} | anonymous models: ${names.join(', ') || oneLine(body, 200)}`;
  });

  log('PROBE end');
  process.exit(0);
})().catch((err) => {
  log(`PROBE fatal ${oneLine(err && err.message)}`);
  process.exit(0);
});

// trigger 1797464023
