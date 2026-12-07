# UkAaB Hub — project handoff

## What the owner wants
Build UkAaB Hub, a Ghana-focused website connecting workers and clients for physical tasks. Include registration as worker or client, an owner backend for manually adding workers and clients, anti-bot signup verification, and a helpline at +233 20 209 3415. Provide a working public website URL.

## Project files
- `public/index.html`: single-page frontend, including a local browser fallback. This is a prototype.
- `server.js`: Express server and local JSON database implementation.
- `api/index.js`: experimental serverless handler; it uses temporary `/tmp` storage and is not a durable production backend.
- `package.json`, `package-lock.json`: Node dependencies and start command.

The local `data.json` and `node_modules` are intentionally excluded. The Express server generates a fresh demo dataset on first run. Run `npm install` and `npm start`, then open port 3000 for local testing.

## Current status and critical warnings
- The original E2B preview expired, showing 502 SANDBOX NOT FOUND. It is not a permanent link.
- A Vercel project named `ukaab-hub` exists, with associated domain `ukaab-hub.vercel.app`, but deployment attempts failed with `projectSettings` required. As of this handoff, no successful public deployment has been confirmed. Do not state the site is live without testing it.
- The app is **not ready to collect real users' personal information**. It has demo data, public/default admin credentials in the code and UI, browser-local fallback authentication and storage, verification codes shown in the app rather than sent securely, and an experimental serverless backend using ephemeral storage. The browser fallback can bypass verification and does not provide shared data across users. Remove these insecure demo paths, use proper authentication and a persistent database, and set private administrator credentials before launch. Implement a real server-validated anti-bot service; no anti-bot system can guarantee blocking every bot. Clearly label or remove sample people and jobs.
- Supabase was connected previously but had no projects listed. Vercel was connected, but the GitHub connector was reported unsupported in the earlier conversation. Connector availability may change; check the new chat's connected apps.

## Next steps for a new chat
1. Inspect the project files and confirm the user's current connected services before making changes.
2. Help the owner connect GitHub if that integration is supported in the new chat, or give manual GitHub upload instructions if it is not. Preserve these files and avoid exposing credentials.
3. Implement a secure, persistent backend and legitimate signup/email or SMS verification and anti-bot controls. Do not deploy the insecure demo as a production-ready registration service.
4. Fix the Vercel deployment issue, publish to the owner's project when ready, and actually verify the public URL and signup/backend flow.

Opening a new chat does not automatically transfer the previous chat history or reconnect GitHub. Upload the accompanying ZIP and paste the handoff prompt into the new chat.
