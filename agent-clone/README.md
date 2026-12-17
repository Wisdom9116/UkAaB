# Clone — standalone AI assistant app

**Live:** https://agent-clone-eight.vercel.app — deployed on Vercel from this
folder (`agent-clone/`), project `agent-clone`. It runs in demo mode until a key
is added: paste one in **Settings**, or set `OPENAI_API_KEY` in the Vercel project.

A small, dependency-light chat app: **Express + vanilla JS**, streaming answers over
SSE, conversations saved in the browser, OpenAI as the model backend. Same shape as
`ukaab-hub/` (Express app exported from `api/index.js`, deployable to Vercel).

```
agent-clone/
├── server.js              # local/self-hosted entry (static + API)
├── api/index.js           # Express app: GET /api/health, POST /api/chat (SSE)
├── public/                # chat UI (no build step)
├── test/chat.test.js      # node:test suite, stubs OpenAI
└── vercel.json            # @vercel/node for api/, static for public/
```

## Run locally

```bash
cd agent-clone
npm install
cp .env.example .env      # then put your key in .env
npm start                 # http://localhost:3000
npm test                  # streaming/validation tests against a stub, no key needed
```

No key in `.env`? The app still loads and asks for one in **Settings** — the key is
kept in that browser's `localStorage` and sent only to your own server, which forwards
it to OpenAI for that request. With `DEMO_MODE=1` the server instead streams a canned
answer until a key exists, so you can click through the whole UI before signing up.

```bash
DEMO_MODE=1 npm start
```

## Deploy to Vercel

```bash
cd agent-clone
vercel            # preview
vercel --prod     # production
vercel env add OPENAI_API_KEY production
```

Set the Vercel project **Root Directory** to `agent-clone` if you import the whole repo.
Never commit `.env` — the server reads `OPENAI_API_KEY` from the environment.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | — | Server-side key. Without it, users must paste their own. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Default chat-completions model ID. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Point at a proxy/compatible endpoint. |
| `RATE_LIMIT_MAX` | `40` | Requests per IP per 5 minutes. |
| `DEMO_MODE` | off | `1` = stream a canned answer when no provider can answer. |
| `GEMINI_API_KEY` | — | Google Gemini key (free tier). Used when no OpenAI key is supplied. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model ID. |
| `KEYLESS_FALLBACK` | off | `1` enables the public no-key endpoints (rate-capped, mostly unusable). |
| `CUSTOM_PROVIDER_HOSTS` | — | Comma-separated extra hosts allowed for the custom endpoint. |
| `KEYLESS_ENDPOINT` | `https://text.pollinations.ai/openai` | Primary free endpoint (OpenAI-compatible). Empty string disables it. |
| `KEYLESS_BACKUP_ENDPOINT` | `https://ai.hackclub.com/chat/completions` | Second free endpoint. Empty string disables it. |
| `KEYLESS_TEXT_ENDPOINT` | `https://text.pollinations.ai` | Plain-text GET fallback, used when both POST endpoints fail. |
| `KEYLESS_MODEL` | `openai` | Model ID sent to the free endpoints. |
| `KEYLESS_ALT_MODEL` | `mistral` | Second model tried on the primary free endpoint (some models are gated). |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Local server binding. |

## Which model answers?

The app never dead-ends. Each request walks a provider chain and tells the UI who
answered via a small notice above the reply:

1. **OpenAI** — a key pasted in Settings, or `OPENAI_API_KEY` on the server.
   Retries transient 429s; a quota/`bad_key` failure falls through instead of failing.
2. **Gemini** — `x-gemini-key` from Settings, or `GEMINI_API_KEY`. Free tier works
   with no card at <https://aistudio.google.com/apikey>.
3. **Free providers** — Groq, Cerebras, OpenRouter and Mistral are built in
   (Settings → "Other free provider", key stays in the browser). A *custom*
   OpenAI-compatible URL is allowed too, but only over https and only for
   allowlisted hosts (`CUSTOM_PROVIDER_HOSTS` adds more); anything else is
   refused, so this can't be used as an open proxy.
   Providers retire model IDs, so the app asks the provider's `/models` what a
   key can actually use, swaps in a working ID when the default is gone, and
   remembers the choice for that warm instance. `GET /api/models` exposes the
   same list to the Settings picker.
4. **Public no-key endpoints** — off unless `KEYLESS_FALLBACK=1`. Measured in
   Dec 2026: pollinations is capped at 1 reply / 45 s per network, DuckDuckGo
   issues no token, Hack Club's endpoint and Cloudflare's playground are gone.
   Do not rely on these.
5. **Demo** — only with `DEMO_MODE=1`; otherwise the app returns a clear
   "no model connected" error and opens Settings.

So an out-of-credit OpenAI key no longer breaks the app when a Gemini key is set:
you get the Gemini answer plus a note saying why. With nothing connected, the app
says so plainly instead of inventing a reply.

## API

`POST /api/chat` → `text/event-stream`

```json
// request
{ "messages": [{ "role": "user", "content": "Hi" }], "model": "gpt-4o-mini" }

// response frames
data: {"type":"delta","text":"Hel"}
data: {"type":"done","model":"gpt-4o-mini"}
```

Errors come back as JSON before the stream starts:
`{"error":"...","code":"no_key|bad_key|rate_limited|message_too_long|upstream_error|..."}`
with HTTP `400` / `401` / `429` / `502` as appropriate.

The optional `x-openai-key` request header overrides the server key for that request
(the "bring your own key" path). Keys are never logged.

## Guards

- Message count / length / total-conversation caps (`MAX_MESSAGES`, `MAX_MESSAGE_CHARS`, `MAX_TOTAL_CHARS`).
- Per-IP in-memory rate limiting.
- Model IDs validated against `^[A-Za-z0-9._:-]{2,64}$`.
- Assistant markdown is HTML-escaped before a small renderer runs, and links are
  restricted to `http(s)://`.
- Client disconnect aborts the upstream OpenAI request.
