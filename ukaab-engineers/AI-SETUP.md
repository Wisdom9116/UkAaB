# Website assistant setup

The assistant requires a server-side OpenAI API key in the Vercel project environment variable `OPENAI_API_KEY` (optional `OPENAI_MODEL`). Never put the key in browser code or commit it. When no key is configured, visitors see a clear unavailable message and can still contact a worker via WhatsApp. Questions sent to the assistant will be sent to the AI provider when configured; visitors are advised not to share sensitive details.

Before enabling, arrange billing/usage limits with the provider and add a proper shared rate limiter and abuse protection. The endpoint is public and currently does not enforce a server-side rate limit, so enabling the key as-is may incur unbounded usage costs. The assistant only knows the business information in `api/chat.js`; update it when business details change. WhatsApp links open a separate chat; they do not send conversation history automatically.
