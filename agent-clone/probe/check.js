'use strict';

// Temporary network probe. Runs during the Vercel build (install step) so its
// output lands in the build log, which is readable from the outside. Always
// exits 0 so a probe failure can never break a deployment.

const MESSAGES = [{ role: 'user', content: 'Reply with exactly: PROBE OK' }];

const CASES = [
  {
    label: 'GET models list',
    url: 'https://text.pollinations.ai/models',
    init: { method: 'GET', headers: { Accept: 'application/json' } }
  },
  {
    label: 'POST /openai model=openai',
    url: 'https://text.pollinations.ai/openai',
    init: post({ model: 'openai', messages: MESSAGES, stream: false })
  },
  {
    label: 'POST /openai model=openai-fast',
    url: 'https://text.pollinations.ai/openai',
    init: post({ model: 'openai-fast', messages: MESSAGES, stream: false })
  },
  {
    label: 'POST /openai model=mistral',
    url: 'https://text.pollinations.ai/openai',
    init: post({ model: 'mistral', messages: MESSAGES, stream: false })
  },
  {
    label: 'POST /openai model=llama',
    url: 'https://text.pollinations.ai/openai',
    init: post({ model: 'llama', messages: MESSAGES, stream: false })
  },
  {
    label: 'POST /openai stream=true',
    url: 'https://text.pollinations.ai/openai',
    init: post({ model: 'openai', messages: MESSAGES, stream: true })
  },
  {
    label: 'GET plain text',
    url: 'https://text.pollinations.ai/Reply%20with%20exactly%3A%20PROBE%20OK',
    init: { method: 'GET', headers: { Accept: 'text/plain' } }
  },
  {
    label: 'POST hackclub',
    url: 'https://ai.hackclub.com/chat/completions',
    init: post({ messages: MESSAGES })
  }
];

function post(body) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
    body: JSON.stringify(body)
  };
}

function oneLine(text, limit = 240) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

async function runC(c, index) {
  const started = Date.now();
  try {
    const res = await fetch(c.url, { ...c.init, signal: AbortSignal.timeout(20000) });
    let body = '';
    if (res.body && /event-stream/.test(res.headers.get('content-type') || '')) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const { done, value } = await reader.read();
        if (done) break;
        body += decoder.decode(value, { stream: true });
        if (body.length > 600) break;
      }
      try { reader.cancel(); } catch { /* ignore */ }
    } else {
      body = await res.text();
    }
    console.log(`PROBE ${index} | ${c.label} | HTTP ${res.status} | ${Date.now() - started}ms | ct=${res.headers.get('content-type')} | ${oneLine(body)}`);
  } catch (err) {
    const code = (err && (err.cause && err.cause.code || err.name)) || 'error';
    console.log(`PROBE ${index} | ${c.label} | FAILED ${code} | ${Date.now() - started}ms | ${oneLine(err && err.message)}`);
  }
}

(async () => {
  console.log('PROBE start');
  for (let i = 0; i < CASES.length; i += 1) {
    await runC(CASES[i], i);
  }
  console.log('PROBE end');
  process.exit(0);
})().catch((err) => {
  console.log('PROBE fatal', oneLine(err && err.message));
  process.exit(0);
});

// probe trigger 2026-12-16T23:28:51Z

// trigger 1797463803
