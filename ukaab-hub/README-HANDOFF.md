# UkAaB Hub — project status

## What it is
A Ghana-focused marketplace that connects **physical-task workers** (cleaning, moving,
construction labour, gardening, delivery, repairs) with **clients**, plus an owner
backend for entering workers/clients who call the helpline.

- Public site (GitHub Pages): <https://wisdom9116.github.io/UkAaB/ukaab-hub/>
- Public site (Vercel, same commit, serverless API): <https://ukaab-hub.vercel.app/>
- Helpline: **+233 20 209 3415**

## Wiring (verified 2026-12-07)
| Piece | Where | State |
| --- | --- | --- |
| Postgres + auth | Supabase project `ukaab-hub` (`vmqeijmlawwoccnovnft`, eu-west-1) | ACTIVE_HEALTHY, migration `init_ukaab_hub_schema` applied |
| API | Supabase edge function `ukaab-api` (`verify_jwt: false`, auth handled in-function) | ACTIVE, `/api/health` → `{ok:true,db:"connected"}` |
| API (Vercel) | `api/index.js` via `@vercel/node`, routed by `vercel.json` | READY, same health response |
| Deploy | Vercel project `ukaab-hub`, root `ukaab-hub`, output `public` | production alias assigned |

The GitHub Pages copy of `index.html` calls the Supabase function directly
(`API_BASE`), so it works without Vercel. The Vercel copy calls its own `/api/*`.

## Security posture
- No hardcoded or demo credentials anywhere in the frontend; owner login is
  `ADMIN_USERNAME` + a scrypt hash in `ADMIN_PASSWORD_HASH` (server-side only).
- Signup is email-confirmed (Supabase `mailer_autoconfirm: false`) and gated by a
  single-use server challenge + honeypot + rate limit.
- Phone numbers are masked until a member or admin is signed in; email is never
  returned by the public endpoints.
- Sessions are HMAC-signed tokens in `sessionStorage`; secrets live only in
  Supabase secrets / Vercel env vars.

## Tests
`cd ukaab-hub && npm install && npm test` → 3/3 (public PII masking, admin
login + phone unlock, honeypot rejection).

## Remaining, and it is on the owner
- **The owner's admin password.** Set it yourself: `ADMIN_PASSWORD_HASH` must be
  `scrypt:<saltHex>:<hashHex>`; generate with
  `node -e "const c=require('crypto');const s=c.randomBytes(16).toString('hex');console.log('scrypt:'+s+':'+c.scryptSync('YOUR-PASSWORD',s,64).toString('hex'))"`
  then paste it into Supabase secrets **and** Vercel env vars.
- Optional: Cloudflare Turnstile keys (`TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY`)
  to replace the arithmetic challenge with an invisible one.
- Optional: custom domain for the Hub (the Vercel alias is free and immediate).
