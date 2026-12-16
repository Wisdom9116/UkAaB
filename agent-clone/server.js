'use strict';

// Local dev / self-hosted entry point. Mirrors the pattern used by ukaab-hub:
// api/index.js holds the routes; this file adds static hosting for public/.
const path = require('path');
const fs = require('fs');
const express = require('express');

// Tiny .env loader (no dependency, same approach as ukaab-hub/server.js)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

const apiApp = require('./api/index');
const app = express();

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  express.static(path.join(__dirname, 'public'), {
    setHeaders(res, filePath) {
      if (/\.(css|js|svg|webmanifest)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
    }
  })
);
app.use(apiApp);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`Clone assistant running on http://${HOST}:${PORT}`);
  if (!process.env.OPENAI_API_KEY) {
    console.log(
      process.env.DEMO_MODE === '1'
        ? 'No OPENAI_API_KEY set — DEMO_MODE is on, so answers are canned until a key is added.'
        : 'No OPENAI_API_KEY set — the UI will ask for a key, or add one to .env'
    );
  }
});
