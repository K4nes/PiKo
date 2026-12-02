# Pi Companion

A private, Cloudflare-hosted agent team. Pi is the lead; specialist agents are created on request, keep their own threads and memory, and hand work to each other.

## Stack

- Cloudflare Workers with Workers Assets
- Hono API
- React 19 + Vite + ui-sdk
- One SQLite-backed `CompanionDO` per install
- OpenAI-compatible model providers (OpenRouter or Custom)

## Local development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and set:

- `AUTH_DEV_BYPASS=1` for local work only.
- `KEY_ENCRYPTION_SECRET` for provider keys at rest.
- `MODEL_BASE_URL`, `MODEL_API_KEY`, `MODEL_ID` for a development model before the Models screen is configured.

Open `http://127.0.0.1:5173`.

Local mode has no password form. `/login` shows the local Access-design fallback; the dev bypass authenticates a local owner so the app is testable without Access. Production never sets `AUTH_DEV_BYPASS` and does not expose `/login`: Cloudflare Access protects the whole hostname.

## Test

```bash
npm run test:e2e
```

The suite starts the app, resets the local Durable Object state before each test, and runs in a real browser. It uses the local Magpie gateway configured in `e2e.config.ts` for agent-driven steps.

## Deploy

1. Authenticate Wrangler:

   ```bash
   npx wrangler login
   ```

2. Set production secrets:

   ```bash
   npx wrangler secret put KEY_ENCRYPTION_SECRET
   ```

3. Set the Access variables for the Worker:

   ```bash
   npx wrangler secret put ACCESS_TEAM_DOMAIN   # team-name.cloudflareaccess.com
   npx wrangler secret put ACCESS_AUD           # Access application audience tag
   # Optional:
   npx wrangler secret put ACCESS_LOGIN_URL
   npx wrangler secret put ACCESS_LOGOUT_URL
   ```

   Do not set `AUTH_DEV_BYPASS` in production.

4. Deploy:

   ```bash
   npm run check
   npm run deploy
   ```

5. Add a custom domain to the Worker. `workers_dev` and preview URLs are disabled so the only public hostname is the one Access protects. Current production: `https://pi.abysshq.my.id`.

6. In Cloudflare Zero Trust → Access → Applications, create a self-hosted application for the whole deployment hostname:
   - Use the Cloudflare identity provider. Access signs the owner in at the edge.
   - Add an **Allow** policy for the owner email only. Do not add a bypass for `/login` or `/assets/*`.
   - Leave the block page on Access's default. A disallowed account sees the Access block and can retry with another account.
   - Keep the app hostname behind Access; do not expose an unprotected route to the Durable Object or API.
   - Do not create service tokens for browsers. A temporary service token for testing must be deleted after use.

7. Verify in a browser:
   - An unauthenticated visit redirects to the Cloudflare Access sign-in, not to the app.
   - An allowed Cloudflare account reaches the lead thread.
   - A disallowed account sees the Access block; it can retry with another account.
   - A direct API request without a valid Access JWT is redirected or rejected at the edge. The Worker also verifies the JWT.

## App data

The `CompanionDO` stores agents, threads, memory, tasks, settings, provider keys, and model catalogs in Durable Object SQLite. Local state lives under `.wrangler/state` and is reset by `npm run dev:e2e`.

## Notes

- Provider keys are encrypted with AES-GCM derived from `KEY_ENCRYPTION_SECRET` and never returned by the API.
- Agent threads are isolated. Handoffs carry only the instruction and context the caller supplies.
- A task may visit an agent at most once. Stop is the human control; there is no numeric handoff cap.
